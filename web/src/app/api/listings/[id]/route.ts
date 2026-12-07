import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { serializeListing } from "@/lib/types";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const patchListingSchema = z.object({
  title: z.string().trim().min(1).optional(),
  price: z.coerce.number().int().nonnegative().optional(),
  year: z.coerce.number().int().min(1950).max(2035).nullable().optional(),
  km: z.coerce.number().int().nonnegative().nullable().optional(),
  location: z.string().trim().nullable().optional(),
  brand: z.string().trim().nullable().optional(),
  model: z.string().trim().nullable().optional(),
  boyaDegisen: z.string().nullable().optional(),
  paintedCount: z.coerce.number().int().nonnegative().nullable().optional(),
  replacedCount: z.coerce.number().int().nonnegative().nullable().optional(),
  tramer: z.string().nullable().optional(),
  tramerAmount: z.coerce.number().int().nonnegative().nullable().optional(),
  yakit: z.string().nullable().optional(),
  vites: z.string().nullable().optional(),
  motor: z.string().nullable().optional(),
  aciklama: z.string().nullable().optional(),
});

export async function GET(_req: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const row = await prisma.listing.findUnique({
      where: { id },
      include: {
        priceHistory: {
          orderBy: { recordedAt: "desc" },
        },
      },
    });

    if (!row) {
      return NextResponse.json(
        { ok: false, error: "İlan bulunamadı." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ok: true,
      listing: serializeListing(row),
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "İlan getirilirken hata oluştu.",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = patchListingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const existing = await prisma.listing.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { ok: false, error: "İlan bulunamadı." },
        { status: 404 }
      );
    }

    const data = parsed.data;
    const now = new Date();

    const updated = await prisma.$transaction(async (tx) => {
      if (data.price !== undefined && data.price !== existing.price) {
        await tx.priceHistory.create({
          data: {
            listingId: id,
            price: data.price,
            previousPrice: existing.price,
            priceDelta: data.price - existing.price,
            recordedAt: now,
          },
        });
      }

      return tx.listing.update({
        where: { id },
        data: {
          ...data,
          lastSeenAt: now,
        },
        include: {
          priceHistory: {
            orderBy: { recordedAt: "desc" },
          },
        },
      });
    });

    return NextResponse.json({
      ok: true,
      listing: serializeListing(updated),
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "İlan güncellenirken hata oluştu.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(_req: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const existing = await prisma.listing.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { ok: false, error: "İlan bulunamadı." },
        { status: 404 }
      );
    }

    await prisma.listing.delete({ where: { id } });

    return NextResponse.json({
      ok: true,
      deletedId: id,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "İlan silinirken hata oluştu.",
      },
      { status: 500 }
    );
  }
}
