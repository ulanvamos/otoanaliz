import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { dispatchDetailScan, dispatchListScan } from "@/lib/worker-client";

export const dynamic = "force-dynamic";

const createJobSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("LIST_SCAN"),
    searchUrl: z.string().trim().url("Geçerli bir arama sayfası URL'si girin."),
    maxPages: z.coerce.number().int().min(1).max(20).default(3),
  }),
  z.object({
    type: z.literal("DETAIL_SCAN"),
    listingIds: z
      .array(z.string().trim().min(1))
      .min(1, "En az 1 ilan seçilmelidir.")
      .max(30, "Tek seferde en fazla 30 ilan taranabilir."),
  }),
]);

export async function GET() {
  try {
    const jobs = await prisma.scanJob.findMany({
      orderBy: { createdAt: "desc" },
      take: 20,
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

    const activeJob =
      jobs.find((j) =>
        ["QUEUED", "RUNNING", "PAUSED_CAPTCHA"].includes(j.status)
      ) ?? null;

    return NextResponse.json({
      ok: true,
      activeJob,
      jobs,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Tarama işleri alınamadı.",
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = createJobSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const callbackBaseUrl =
      process.env.NEXT_PUBLIC_APP_URL ?? req.nextUrl.origin;

    if (parsed.data.type === "LIST_SCAN") {
      const { searchUrl, maxPages } = parsed.data;

      const job = await prisma.scanJob.create({
        data: {
          type: "LIST_SCAN",
          status: "QUEUED",
          searchUrl,
          maxPages,
          totalPages: maxPages,
          statusMessage: "Worker servisine tarama isteği gönderiliyor...",
        },
      });

      try {
        const workerRes = await dispatchListScan({
          jobId: job.id,
          searchUrl,
          maxPages,
          callbackBaseUrl,
        });

        const updatedJob = await prisma.scanJob.update({
          where: { id: job.id },
          data: {
            workerJobId: workerRes.workerJobId ?? null,
            status: "RUNNING",
            startedAt: new Date(),
            statusMessage:
              workerRes.message ?? `Sayfa 1/${maxPages} için tarayıcı başlatılıyor...`,
          },
        });

        return NextResponse.json({ ok: true, job: updatedJob }, { status: 201 });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Worker servisine bağlanılamadı.";
        const failedJob = await prisma.scanJob.update({
          where: { id: job.id },
          data: {
            status: "FAILED",
            completedAt: new Date(),
            statusMessage: "Arka plan tarayıcı servisi (worker) çevrimdışı.",
            errorMessage: message,
          },
        });

        return NextResponse.json(
          {
            ok: false,
            workerReachable: false,
            error:
              "Arka plan Camoufox worker servisine ulaşılamadı. Lütfen /worker servisini çalıştırın.",
            job: failedJob,
          },
          { status: 503 }
        );
      }
    }

    // DETAIL_SCAN
    const uniqueIds = Array.from(new Set(parsed.data.listingIds));
    const listings = await prisma.listing.findMany({
      where: { id: { in: uniqueIds } },
      select: { id: true, url: true, detailStatus: true },
    });

    if (listings.length === 0) {
      return NextResponse.json(
        { ok: false, error: "Seçilen ilanların hiçbiri veritabanında bulunamadı." },
        { status: 404 }
      );
    }

    const previousStatuses = new Map(
      listings.map((l) => [l.id, l.detailStatus])
    );

    const job = await prisma.$transaction(async (tx) => {
      const createdJob = await tx.scanJob.create({
        data: {
          type: "DETAIL_SCAN",
          status: "QUEUED",
          totalItems: listings.length,
          statusMessage: `${listings.length} ilan detay kuyruğuna alınıyor...`,
          items: {
            create: listings.map((l) => ({
              listingId: l.id,
              status: "QUEUED",
            })),
          },
        },
        include: { items: true },
      });

      await tx.listing.updateMany({
        where: { id: { in: listings.map((l) => l.id) } },
        data: { detailStatus: "QUEUED" },
      });

      return createdJob;
    });

    try {
      const workerRes = await dispatchDetailScan({
        jobId: job.id,
        items: listings.map((l) => ({ listingId: l.id, url: l.url })),
        callbackBaseUrl,
      });

      const updatedJob = await prisma.scanJob.update({
        where: { id: job.id },
        data: {
          workerJobId: workerRes.workerJobId ?? null,
          status: "RUNNING",
          startedAt: new Date(),
          statusMessage:
            workerRes.message ??
            `${listings.length} ilanın detay sayfası taranmaya başlandı.`,
        },
        include: { items: true },
      });

      return NextResponse.json({ ok: true, job: updatedJob }, { status: 201 });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Worker servisine bağlanılamadı.";

      await prisma.$transaction(async (tx) => {
        for (const l of listings) {
          await tx.listing.update({
            where: { id: l.id },
            data: { detailStatus: previousStatuses.get(l.id) ?? "PENDING" },
          });
        }
        await tx.scanJobItem.updateMany({
          where: { jobId: job.id },
          data: { status: "FAILED", errorMessage: message },
        });
      });

      const failedJob = await prisma.scanJob.update({
        where: { id: job.id },
        data: {
          status: "FAILED",
          completedAt: new Date(),
          statusMessage: "Arka plan tarayıcı servisi (worker) çevrimdışı.",
          errorMessage: message,
        },
        include: { items: true },
      });

      return NextResponse.json(
        {
          ok: false,
          workerReachable: false,
          error:
            "Arka plan Camoufox worker servisine ulaşılamadı. Lütfen /worker servisini çalıştırın.",
          job: failedJob,
        },
        { status: 503 }
      );
    }
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Tarama işi oluşturulamadı.",
      },
      { status: 500 }
    );
  }
}
