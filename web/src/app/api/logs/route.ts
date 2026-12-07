import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const WORKER_BASE_URL = (process.env.WORKER_URL ?? "http://127.0.0.1:8001").replace(
  /\/+$/,
  ""
);

export async function GET(req: NextRequest) {
  const limitRaw = Number.parseInt(req.nextUrl.searchParams.get("limit") ?? "150", 10);
  const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(limitRaw, 400)) : 150;

  let workerReachable = false;
  let workerLogs: Array<{
    id: number;
    timestamp: string;
    level: string;
    logger: string;
    message: string;
  }> = [];

  try {
    const res = await fetch(`${WORKER_BASE_URL}/logs?limit=${limit}`, {
      method: "GET",
      signal: AbortSignal.timeout(2500),
      cache: "no-store",
    });
    if (res.ok) {
      const data = (await res.json()) as {
        ok?: boolean;
        logs?: typeof workerLogs;
      };
      workerReachable = true;
      workerLogs = data.logs ?? [];
    }
  } catch {
    workerReachable = false;
  }

  const recentJobs = await prisma.scanJob.findMany({
    orderBy: { createdAt: "desc" },
    take: 15,
    select: {
      id: true,
      type: true,
      status: true,
      searchUrl: true,
      currentPage: true,
      totalPages: true,
      processedItems: true,
      totalItems: true,
      newListingsCount: true,
      priceChangesCount: true,
      statusMessage: true,
      errorMessage: true,
      createdAt: true,
      completedAt: true,
    },
  });

  return NextResponse.json({
    ok: true,
    workerReachable,
    workerLogs,
    recentJobs,
  });
}

export async function DELETE() {
  try {
    const res = await fetch(`${WORKER_BASE_URL}/logs`, {
      method: "DELETE",
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, error: `Worker /logs silme hatası (${res.status})` },
        { status: 502 }
      );
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Worker logları temizlenemedi.",
      },
      { status: 503 }
    );
  }
}
