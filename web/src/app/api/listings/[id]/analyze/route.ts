import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { analyzeListingWithGemini, GeminiConfigError } from "@/lib/gemini";
import { prisma } from "@/lib/prisma";
import { serializeListing } from "@/lib/types";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const analyzeSingleSchema = z
  .object({
    force: z.boolean().optional().default(true),
    mode: z.enum(["quick", "detailed"]).optional().default("quick"),
  })
  .optional();

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const rawBody = await req.json().catch(() => ({}));
    const parsed = analyzeSingleSchema.safeParse(rawBody);
    const force = parsed.success ? (parsed.data?.force ?? true) : true;
    const mode = parsed.success ? (parsed.data?.mode ?? "quick") : "quick";

    const existing = await prisma.listing.findUnique({
      where: { id },
      include: { priceHistory: { orderBy: { recordedAt: "desc" } } },
    });

    if (!existing) {
      return NextResponse.json(
        { ok: false, error: "Analiz edilecek ilan bulunamadı." },
        { status: 404 }
      );
    }

    if (existing.aiStatus === "COMPLETED" && existing.aiAnalysis && !force) {
      return NextResponse.json({
        ok: true,
        listing: serializeListing(existing),
        cached: true,
      });
    }

    await prisma.listing.update({
      where: { id },
      data: { aiStatus: "PENDING" },
    });

    try {
      const result = await analyzeListingWithGemini(serializeListing(existing), mode);
      const updated = await prisma.listing.update({
        where: { id },
        data: {
          aiStatus: "COMPLETED",
          aiAnalysis: JSON.stringify(result),
          aiRiskScore: result.riskScore,
          aiAnalyzedAt: new Date(),
        },
        include: { priceHistory: { orderBy: { recordedAt: "desc" } } },
      });

      return NextResponse.json({
        ok: true,
        listing: serializeListing(updated),
      });
    } catch (err) {
      await prisma.listing.update({
        where: { id },
        data: { aiStatus: "FAILED" },
      });

      if (err instanceof GeminiConfigError) {
        return NextResponse.json(
          { ok: false, code: "MISSING_API_KEY", error: err.message },
          { status: 400 }
        );
      }

      return NextResponse.json(
        {
          ok: false,
          error: err instanceof Error ? err.message : "Gemini analizi başarısız oldu.",
        },
        { status: 500 }
      );
    }
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Analiz isteği işlenemedi.",
      },
      { status: 500 }
    );
  }
}
