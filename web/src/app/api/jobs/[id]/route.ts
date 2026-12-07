import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const TERMINAL_STATUSES = new Set(["COMPLETED", "FAILED", "CANCELLED"]);

const patchJobSchema = z.object({
  status: z
    .enum([
      "QUEUED",
      "RUNNING",
      "PAUSED_CAPTCHA",
      "COMPLETED",
      "FAILED",
      "CANCELLED",
    ])
    .optional(),
  currentPage: z.coerce.number().int().nonnegative().optional(),
  totalPages: z.coerce.number().int().nonnegative().optional(),
  processedItems: z.coerce.number().int().nonnegative().optional(),
  totalItems: z.coerce.number().int().nonnegative().optional(),
  statusMessage: z.string().nullable().optional(),
  errorMessage: z.string().nullable().optional(),
  itemUpdate: z
    .object({
      listingId: z.string().min(1),
      status: z.enum(["QUEUED", "RUNNING", "COMPLETED", "FAILED"]),
      errorMessage: z.string().nullable().optional(),
    })
    .optional(),
});

export async function GET(_req: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const job = await prisma.scanJob.findUnique({
      where: { id },
      include: {
        items: {
          include: {
            listing: {
              select: {
                id: true,
                title: true,
                url: true,
                detailStatus: true,
              },
            },
          },
        },
      },
    });

    if (!job) {
      return NextResponse.json(
        { ok: false, error: "Tarama işi bulunamadı." },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, job });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Tarama işi alınamadı.",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = patchJobSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const existing = await prisma.scanJob.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { ok: false, error: "Tarama işi bulunamadı." },
        { status: 404 }
      );
    }

    const data = parsed.data;
    const now = new Date();

    const updatedJob = await prisma.$transaction(async (tx) => {
      if (data.itemUpdate) {
        const { listingId, status, errorMessage } = data.itemUpdate;
        await tx.scanJobItem.updateMany({
          where: { jobId: id, listingId },
          data: {
            status,
            errorMessage: errorMessage ?? null,
          },
        });

        if (status === "FAILED") {
          await tx.listing.updateMany({
            where: { id: listingId },
            data: { detailStatus: "FAILED" },
          });
        }
      }

      return tx.scanJob.update({
        where: { id },
        data: {
          ...(data.status !== undefined ? { status: data.status } : {}),
          ...(data.currentPage !== undefined
            ? { currentPage: data.currentPage }
            : {}),
          ...(data.totalPages !== undefined
            ? { totalPages: data.totalPages }
            : {}),
          ...(data.processedItems !== undefined
            ? { processedItems: data.processedItems }
            : {}),
          ...(data.totalItems !== undefined
            ? { totalItems: data.totalItems }
            : {}),
          ...(data.statusMessage !== undefined
            ? { statusMessage: data.statusMessage }
            : {}),
          ...(data.errorMessage !== undefined
            ? { errorMessage: data.errorMessage }
            : {}),
          ...(data.status === "RUNNING" && !existing.startedAt
            ? { startedAt: now }
            : {}),
          ...(data.status && TERMINAL_STATUSES.has(data.status)
            ? { completedAt: now }
            : {}),
        },
        include: {
          items: {
            select: {
              id: true,
              listingId: true,
              status: true,
              errorMessage: true,
            },
          },
        },
      });
    });

    return NextResponse.json({ ok: true, job: updatedJob });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Tarama işi güncellenemedi.",
      },
      { status: 500 }
    );
  }
}
