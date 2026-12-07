import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkWorkerHealth } from "@/lib/worker-client";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [listingCount, activeJobCount, worker] = await Promise.all([
      prisma.listing.count(),
      prisma.scanJob.count({
        where: { status: { in: ["QUEUED", "RUNNING", "PAUSED_CAPTCHA"] } },
      }),
      checkWorkerHealth(),
    ]);

    return NextResponse.json({
      ok: true,
      db: "connected",
      listingCount,
      activeJobCount,
      worker,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        db: "error",
        error: err instanceof Error ? err.message : "Bilinmeyen veritabanı hatası",
      },
      { status: 500 }
    );
  }
}
