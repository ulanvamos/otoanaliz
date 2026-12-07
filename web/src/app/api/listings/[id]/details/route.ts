import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { normalizeListingUrl, serializeListing } from "@/lib/types";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const detailsBodySchema = z.object({
  url: z.string().trim().url().optional(),
  jobId: z.string().trim().optional().nullable(),
  boya_degisen: z.union([z.string(), z.record(z.unknown())]).optional().nullable(),
  paintedCount: z.coerce.number().int().nonnegative().optional().nullable(),
  replacedCount: z.coerce.number().int().nonnegative().optional().nullable(),
  tramer: z.string().trim().optional().nullable(),
  tramerAmount: z.coerce.number().int().nonnegative().optional().nullable(),
  yakit: z.string().trim().optional().nullable(),
  vites: z.string().trim().optional().nullable(),
  motor: z.string().trim().optional().nullable(),
  aciklama: z.string().optional().nullable(),
  price: z.coerce.number().int().nonnegative().optional().nullable(),
  km: z.coerce.number().int().nonnegative().optional().nullable(),
  year: z.coerce.number().int().min(1950).max(2035).optional().nullable(),
  brand: z.string().trim().optional().nullable(),
  model: z.string().trim().optional().nullable(),
  rawDetails: z.union([z.string(), z.record(z.unknown())]).optional().nullable(),
});

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = detailsBodySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const data = parsed.data;

    let existing = null;
    if (id === "by-url") {
      if (!data.url) {
        return NextResponse.json(
          { ok: false, error: "by-url kullanımı için body içinde 'url' alanı gereklidir." },
          { status: 400 }
        );
      }
      existing = await prisma.listing.findUnique({
        where: { url: normalizeListingUrl(data.url) },
      });
    } else {
      existing = await prisma.listing.findUnique({ where: { id } });
    }

    if (!existing) {
      return NextResponse.json(
        { ok: false, error: "Detayı güncellenecek ilan bulunamadı." },
        { status: 404 }
      );
    }

    const now = new Date();
    const boyaDegisenSerialized =
      data.boya_degisen === undefined
        ? existing.boyaDegisen
        : data.boya_degisen === null
          ? null
          : typeof data.boya_degisen === "string"
            ? data.boya_degisen
            : JSON.stringify(data.boya_degisen);

    const rawDetailsSerialized =
      data.rawDetails === undefined
        ? existing.rawDetails
        : data.rawDetails === null
          ? null
          : typeof data.rawDetails === "string"
            ? data.rawDetails
            : JSON.stringify(data.rawDetails);

    const updated = await prisma.$transaction(async (tx) => {
      if (typeof data.price === "number" && data.price !== existing.price) {
        await tx.priceHistory.create({
          data: {
            listingId: existing.id,
            price: data.price,
            previousPrice: existing.price,
            priceDelta: data.price - existing.price,
            recordedAt: now,
          },
        });
      }

      const patchedListing = await tx.listing.update({
        where: { id: existing.id },
        data: {
          detailStatus: "FETCHED",
          detailFetchedAt: now,
          boyaDegisen: boyaDegisenSerialized,
          paintedCount:
            data.paintedCount !== undefined ? data.paintedCount : existing.paintedCount,
          replacedCount:
            data.replacedCount !== undefined ? data.replacedCount : existing.replacedCount,
          tramer: data.tramer !== undefined ? data.tramer : existing.tramer,
          tramerAmount:
            data.tramerAmount !== undefined ? data.tramerAmount : existing.tramerAmount,
          yakit: data.yakit !== undefined ? data.yakit : existing.yakit,
          vites: data.vites !== undefined ? data.vites : existing.vites,
          motor: data.motor !== undefined ? data.motor : existing.motor,
          aciklama: data.aciklama !== undefined ? data.aciklama : existing.aciklama,
          rawDetails: rawDetailsSerialized,
          ...(typeof data.price === "number" ? { price: data.price } : {}),
          ...(typeof data.km === "number" ? { km: data.km } : {}),
          ...(typeof data.year === "number" ? { year: data.year } : {}),
          ...(data.brand ? { brand: data.brand } : {}),
          ...(data.model ? { model: data.model } : {}),
          lastSeenAt: now,
        },
        include: {
          priceHistory: {
            orderBy: { recordedAt: "desc" },
          },
        },
      });

      if (data.jobId) {
        const jobItem = await tx.scanJobItem.findUnique({
          where: {
            jobId_listingId: {
              jobId: data.jobId,
              listingId: existing.id,
            },
          },
        });

        if (jobItem && jobItem.status !== "COMPLETED") {
          await tx.scanJobItem.update({
            where: { id: jobItem.id },
            data: { status: "COMPLETED", errorMessage: null },
          });

          await tx.scanJob.update({
            where: { id: data.jobId },
            data: {
              processedItems: { increment: 1 },
              ...(typeof data.price === "number" && data.price !== existing.price
                ? { priceChangesCount: { increment: 1 } }
                : {}),
            },
          });
        }
      }

      return patchedListing;
    });

    return NextResponse.json({
      ok: true,
      listing: serializeListing(updated),
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Detay verisi kaydedilirken hata oluştu.",
      },
      { status: 500 }
    );
  }
}
