import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { serializeListing } from "@/lib/types";

export const dynamic = "force-dynamic";

const ALLOWED_SORT_FIELDS = new Set([
  "lastSeenAt",
  "price",
  "km",
  "year",
  "aiRiskScore",
  "firstSeenAt",
]);

const deleteSchema = z.object({
  ids: z.array(z.string().min(1)).min(1, "En az bir ilan ID'si gerekli."),
});

function parseOptionalInt(value: string | null): number | undefined {
  if (!value) return undefined;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const search = sp.get("search")?.trim();
    const detailStatus = sp.get("detailStatus")?.trim();
    const aiStatus = sp.get("aiStatus")?.trim();

    const minPrice = parseOptionalInt(sp.get("minPrice"));
    const maxPrice = parseOptionalInt(sp.get("maxPrice"));
    const minYear = parseOptionalInt(sp.get("minYear"));
    const maxYear = parseOptionalInt(sp.get("maxYear"));
    const maxKm = parseOptionalInt(sp.get("maxKm"));

    const sortByRaw = sp.get("sortBy") ?? "lastSeenAt";
    const sortBy = ALLOWED_SORT_FIELDS.has(sortByRaw) ? sortByRaw : "lastSeenAt";
    const sortOrder = sp.get("sortOrder") === "asc" ? "asc" : "desc";

    const where: Prisma.ListingWhereInput = {};

    if (search) {
      where.OR = [
        { title: { contains: search } },
        { location: { contains: search } },
        { brand: { contains: search } },
        { model: { contains: search } },
      ];
    }

    if (detailStatus) {
      where.detailStatus = detailStatus;
    }

    if (aiStatus) {
      where.aiStatus = aiStatus;
    }

    if (minPrice !== undefined || maxPrice !== undefined) {
      where.price = {
        ...(minPrice !== undefined ? { gte: minPrice } : {}),
        ...(maxPrice !== undefined ? { lte: maxPrice } : {}),
      };
    }

    if (minYear !== undefined || maxYear !== undefined) {
      where.year = {
        ...(minYear !== undefined ? { gte: minYear } : {}),
        ...(maxYear !== undefined ? { lte: maxYear } : {}),
      };
    }

    if (maxKm !== undefined) {
      where.km = { lte: maxKm };
    }

    const orderBy: Prisma.ListingOrderByWithRelationInput = {
      [sortBy]: sortOrder,
    };

    const rows = await prisma.listing.findMany({
      where,
      orderBy,
      include: {
        priceHistory: {
          orderBy: { recordedAt: "desc" },
        },
      },
    });

    const listings = rows.map(serializeListing);

    return NextResponse.json({
      ok: true,
      total: listings.length,
      listings,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "İlanlar listelenirken hata oluştu.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = deleteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const result = await prisma.listing.deleteMany({
      where: { id: { in: parsed.data.ids } },
    });

    return NextResponse.json({
      ok: true,
      deletedCount: result.count,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "İlanlar silinirken hata oluştu.",
      },
      { status: 500 }
    );
  }
}
