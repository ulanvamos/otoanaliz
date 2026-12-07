import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { analyzeListingWithGemini, GeminiConfigError } from "@/lib/gemini";
import { prisma } from "@/lib/prisma";
import { serializeListing, type ListingDTO } from "@/lib/types";

export const dynamic = "force-dynamic";

const analyzeBatchSchema = z.object({
  listingIds: z
    .array(z.string().trim().min(1))
    .min(1, "En az 1 ilan seçilmelidir.")
    .max(10, "Tek seferde en fazla 10 ilan analiz edilebilir."),
  force: z.boolean().optional().default(false),
  mode: z.enum(["quick", "detailed"]).optional().default("quick"),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = analyzeBatchSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.flatten() },
        { status: 400 }
      );
    }

    if (!(process.env.GEMINI_API_KEY ?? "").trim()) {
      return NextResponse.json(
        {
          ok: false,
          code: "MISSING_API_KEY",
          error:
            "GEMINI_API_KEY tanımlı değil. Lütfen web/.env dosyasına Gemini API anahtarınızı ekleyin.",
        },
        { status: 400 }
      );
    }

    const { listingIds, force, mode } = parsed.data;
    const uniqueIds = Array.from(new Set(listingIds));
    const rows = await prisma.listing.findMany({
      where: { id: { in: uniqueIds } },
      include: { priceHistory: { orderBy: { recordedAt: "desc" } } },
    });

    if (rows.length === 0) {
      return NextResponse.json(
        { ok: false, error: "Seçilen ilanlar veritabanında bulunamadı." },
        { status: 404 }
      );
    }

    let analyzedCount = 0;
    let skippedCount = 0;
    let failedCount = 0;
    const updatedListings: ListingDTO[] = new Array(rows.length);
    const failures: Array<{ listingId: string; error: string }> = [];

    const ANALYZE_CONCURRENCY = 4;
    let nextIndex = 0;
    let configError: GeminiConfigError | null = null;

    async function worker() {
      while (true) {
        if (configError) return;
        const currentIndex = nextIndex;
        nextIndex += 1;
        if (currentIndex >= rows.length) return;

        const row = rows[currentIndex];
        if (row.aiStatus === "COMPLETED" && row.aiAnalysis && !force) {
          skippedCount += 1;
          updatedListings[currentIndex] = serializeListing(row);
          continue;
        }

        await prisma.listing.update({
          where: { id: row.id },
          data: { aiStatus: "PENDING" },
        });

        const dto = serializeListing(row);
        try {
          const result = await analyzeListingWithGemini(dto, mode);
          const saved = await prisma.listing.update({
            where: { id: row.id },
            data: {
              aiStatus: "COMPLETED",
              aiAnalysis: JSON.stringify(result),
              aiRiskScore: result.riskScore,
              aiAnalyzedAt: new Date(),
            },
            include: { priceHistory: { orderBy: { recordedAt: "desc" } } },
          });
          analyzedCount += 1;
          updatedListings[currentIndex] = serializeListing(saved);
        } catch (err) {
          if (err instanceof GeminiConfigError) {
            configError = err;
            return;
          }

          const msg = err instanceof Error ? err.message : "AI analizi başarısız oldu.";
          const failedRow = await prisma.listing.update({
            where: { id: row.id },
            data: { aiStatus: "FAILED" },
            include: { priceHistory: { orderBy: { recordedAt: "desc" } } },
          });
          failedCount += 1;
          failures.push({ listingId: row.id, error: msg });
          updatedListings[currentIndex] = serializeListing(failedRow);
        }
      }
    }

    const poolSize = Math.min(ANALYZE_CONCURRENCY, rows.length);
    await Promise.all(Array.from({ length: poolSize }, () => worker()));

    if (configError) {
      return NextResponse.json(
        { ok: false, code: "MISSING_API_KEY", error: (configError as GeminiConfigError).message },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      analyzedCount,
      skippedCount,
      failedCount,
      listings: updatedListings.filter(Boolean),
      failures,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Toplu analiz sırasında hata oluştu.",
      },
      { status: 500 }
    );
  }
}
