import { OtoAnalizDashboard } from "@/components/OtoAnalizDashboard";
import type { ScanJobSummary } from "@/components/ScanControlBar";
import { prisma } from "@/lib/prisma";
import { serializeListing } from "@/lib/types";
import { checkWorkerHealth } from "@/lib/worker-client";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [rows, activeJobRow, worker] = await Promise.all([
    prisma.listing.findMany({
      orderBy: { lastSeenAt: "desc" },
      include: {
        priceHistory: {
          orderBy: { recordedAt: "desc" },
        },
      },
    }),
    prisma.scanJob.findFirst({
      where: {
        status: { in: ["QUEUED", "RUNNING", "PAUSED_CAPTCHA"] },
      },
      orderBy: { createdAt: "desc" },
    }),
    checkWorkerHealth(),
  ]);

  const initialListings = rows.map(serializeListing);
  const initialActiveJob: ScanJobSummary | null = activeJobRow
    ? {
        id: activeJobRow.id,
        type: activeJobRow.type,
        status: activeJobRow.status,
        searchUrl: activeJobRow.searchUrl,
        maxPages: activeJobRow.maxPages,
        currentPage: activeJobRow.currentPage,
        totalPages: activeJobRow.totalPages,
        processedItems: activeJobRow.processedItems,
        totalItems: activeJobRow.totalItems,
        newListingsCount: activeJobRow.newListingsCount,
        priceChangesCount: activeJobRow.priceChangesCount,
        statusMessage: activeJobRow.statusMessage,
        errorMessage: activeJobRow.errorMessage,
        createdAt: activeJobRow.createdAt.toISOString(),
      }
    : null;

  return (
    <OtoAnalizDashboard
      initialListings={initialListings}
      initialActiveJob={initialActiveJob}
      initialWorkerReachable={worker.reachable}
    />
  );
}
