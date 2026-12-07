import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { extractSourceSite, normalizeListingUrl } from "@/lib/types";

export const dynamic = "force-dynamic";

const ingestItemSchema = z.object({
  externalId: z.string().trim().min(1).optional().nullable(),
  url: z.string().trim().url("Geçerli bir ilan URL'si gerekli."),
  title: z.string().trim().min(1, "İlan başlığı gerekli."),
  price: z.coerce.number().int().nonnegative(),
  currency: z.string().trim().min(1).default("TRY"),
  year: z.coerce.number().int().min(1950).max(2035).optional().nullable(),
  km: z.coerce.number().int().nonnegative().optional().nullable(),
  location: z.string().trim().optional().nullable(),
  thumbnailUrl: z.string().trim().optional().nullable(),
  brand: z.string().trim().optional().nullable(),
  model: z.string().trim().optional().nullable(),
});

const ingestBodySchema = z.object({
  jobId: z.string().trim().optional().nullable(),
  sourceSite: z.string().trim().optional().nullable(),
  page: z.coerce.number().int().positive().optional(),
  totalPages: z.coerce.number().int().positive().optional(),
  listings: z.array(ingestItemSchema).min(1, "En az bir ilan gönderilmelidir."),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = ingestBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { jobId, sourceSite, page, totalPages, listings } = parsed.data;

    let created = 0;
    let updated = 0;
    let priceChanges = 0;
    const listingIds: string[] = [];

    await prisma.$transaction(async (tx) => {
      const now = new Date();

      for (const item of listings) {
        const normalizedUrl = normalizeListingUrl(item.url);
        const site = sourceSite || extractSourceSite(normalizedUrl);

        const existing = await tx.listing.findFirst({
          where: {
            OR: [
              { url: normalizedUrl },
              ...(item.externalId ? [{ externalId: item.externalId }] : []),
            ],
          },
        });

        if (!existing) {
          const inserted = await tx.listing.create({
            data: {
              externalId: item.externalId ?? null,
              url: normalizedUrl,
              sourceSite: site,
              title: item.title,
              price: item.price,
              currency: item.currency,
              year: item.year ?? null,
              km: item.km ?? null,
              location: item.location ?? null,
              thumbnailUrl: item.thumbnailUrl ?? null,
              brand: item.brand ?? null,
              model: item.model ?? null,
              firstSeenAt: now,
              lastSeenAt: now,
            },
          });

          await tx.priceHistory.create({
            data: {
              listingId: inserted.id,
              price: item.price,
              previousPrice: null,
              priceDelta: null,
              recordedAt: now,
            },
          });

          created += 1;
          listingIds.push(inserted.id);
        } else {
          const priceChanged = existing.price !== item.price;

          const patched = await tx.listing.update({
            where: { id: existing.id },
            data: {
              externalId: item.externalId ?? existing.externalId,
              url: normalizedUrl,
              sourceSite: site,
              title: item.title,
              price: item.price,
              currency: item.currency,
              year: item.year ?? existing.year,
              km: item.km ?? existing.km,
              location: item.location ?? existing.location,
              thumbnailUrl: item.thumbnailUrl ?? existing.thumbnailUrl,
              brand: item.brand ?? existing.brand,
              model: item.model ?? existing.model,
              lastSeenAt: now,
            },
          });

          if (priceChanged) {
            await tx.priceHistory.create({
              data: {
                listingId: patched.id,
                price: item.price,
                previousPrice: existing.price,
                priceDelta: item.price - existing.price,
                recordedAt: now,
              },
            });
            priceChanges += 1;
          }

          updated += 1;
          listingIds.push(patched.id);
        }
      }

      if (jobId) {
        const job = await tx.scanJob.findUnique({ where: { id: jobId } });
        if (job) {
          await tx.scanJob.update({
            where: { id: jobId },
            data: {
              processedItems: { increment: listings.length },
              newListingsCount: { increment: created },
              priceChangesCount: { increment: priceChanges },
              ...(page !== undefined ? { currentPage: page } : {}),
              ...(totalPages !== undefined ? { totalPages } : {}),
              ...(page !== undefined
                ? {
                    statusMessage: `Sayfa ${page}/${totalPages ?? (job.totalPages || job.maxPages)} tarandı (${listings.length} ilan).`,
                  }
                : {}),
            },
          });
        }
      }
    });

    return NextResponse.json({
      ok: true,
      received: listings.length,
      created,
      updated,
      priceChanges,
      listingIds,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "İlan aktarımı sırasında hata oluştu.",
      },
      { status: 500 }
    );
  }
}
