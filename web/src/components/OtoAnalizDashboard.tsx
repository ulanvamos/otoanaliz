"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";
import {
  calculateOpportunityScore,
  computeScoreBounds,
  DEFAULT_OPPORTUNITY_WEIGHTS,
  type OpportunityWeights,
} from "@/lib/scoring";
import type { ListingDTO } from "@/lib/types";
import { ComparisonMatrix } from "./ComparisonMatrix";
import { ListingDetailDrawer } from "./ListingDetailDrawer";
import { ListingsTable } from "./ListingsTable";
import { LogConsole } from "./LogConsole";
import { OpportunitySliders } from "./OpportunitySliders";
import {
  ScanControlBar,
  TopNavbar,
  type ScanJobSummary,
  type WorkspaceTab,
} from "./ScanControlBar";

interface OtoAnalizDashboardProps {
  initialListings: ListingDTO[];
  initialActiveJob: ScanJobSummary | null;
  initialWorkerReachable: boolean;
}

interface NoticeBanner {
  type: "info" | "success" | "error";
  text: string;
}

export function OtoAnalizDashboard({
  initialListings,
  initialActiveJob,
  initialWorkerReachable,
}: OtoAnalizDashboardProps) {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("listings");
  const [listings, setListings] = useState<ListingDTO[]>(initialListings);
  const [activeJob, setActiveJob] = useState<ScanJobSummary | null>(initialActiveJob);
  const [lastJob, setLastJob] = useState<ScanJobSummary | null>(null);
  const [workerReachable, setWorkerReachable] = useState(initialWorkerReachable);

  const [weights, setWeights] = useState<OpportunityWeights>(DEFAULT_OPPORTUNITY_WEIGHTS);
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    initialListings.slice(0, 2).map((l) => l.id)
  );
  const [drawerListingId, setDrawerListingId] = useState<string | null>(null);

  const [isSubmittingScan, setIsSubmittingScan] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [notice, setNotice] = useState<NoticeBanner | null>(null);

  // Liste taraması bitince otomatik Aşama 2 detay taraması başlatılacak iş kimliği ve adedi
  const autoFetchDetailsForListJobRef = useRef<{ jobId: string; limit: number } | null>(null);
  const lastTrackedJobIdRef = useRef<string | null>(initialActiveJob?.id ?? null);

  const bounds = useMemo(() => computeScoreBounds(listings), [listings]);

  const scoredListings = useMemo(
    () =>
      listings.map((listing) => ({
        listing,
        score: calculateOpportunityScore(listing, bounds, weights),
      })),
    [listings, bounds, weights]
  );

  const scoreById = useMemo(
    () => new Map(scoredListings.map((s) => [s.listing.id, s.score])),
    [scoredListings]
  );

  const selectedScoredItems = useMemo(() => {
    const idSet = new Set(selectedIds);
    return scoredListings.filter((item) => idSet.has(item.listing.id));
  }, [scoredListings, selectedIds]);

  const drawerListing = useMemo(
    () => listings.find((l) => l.id === drawerListingId) ?? null,
    [listings, drawerListingId]
  );

  const refreshData = useCallback(async (includeHealth = false) => {
    try {
      const [listingsRes, jobsRes, healthRes] = await Promise.all([
        fetch("/api/listings", { cache: "no-store" }),
        fetch("/api/jobs", { cache: "no-store" }),
        includeHealth ? fetch("/api/health", { cache: "no-store" }) : Promise.resolve(null),
      ]);

      let latestListingsSnapshot: ListingDTO[] | null = null;
      if (listingsRes.ok) {
        const lData = (await listingsRes.json()) as { listings?: ListingDTO[] };
        if (lData.listings) {
          latestListingsSnapshot = lData.listings;
          setListings(lData.listings);
        }
      }

      if (jobsRes.ok) {
        const jData = (await jobsRes.json()) as {
          activeJob?: ScanJobSummary | null;
          jobs?: ScanJobSummary[];
        };
        const nextActive = jData.activeJob ?? null;
        const latestJob = jData.jobs?.[0] ?? null;
        setActiveJob(nextActive);
        setLastJob(latestJob);

        if (nextActive) {
          lastTrackedJobIdRef.current = nextActive.id;
        } else if (
          lastTrackedJobIdRef.current &&
          latestJob?.id === lastTrackedJobIdRef.current
        ) {
          lastTrackedJobIdRef.current = null;
          if (latestJob.status === "FAILED") {
            autoFetchDetailsForListJobRef.current = null;
            setNotice({
              type: "error",
              text: `${latestJob.statusMessage || "Tarama başarısız oldu."} ${
                latestJob.errorMessage ? `(${latestJob.errorMessage})` : ""
              }`.trim(),
            });
          } else if (latestJob.status === "COMPLETED") {
            const autoListJob = autoFetchDetailsForListJobRef.current;
            if (autoListJob && autoListJob.jobId === latestJob.id && latestJob.type === "LIST_SCAN") {
              autoFetchDetailsForListJobRef.current = null;
              const pendingIds = (latestListingsSnapshot ?? [])
                .filter((l) => l.detailStatus === "PENDING")
                .slice(0, autoListJob.limit)
                .map((l) => l.id);

              if (pendingIds.length > 0) {
                const detailRes = await fetch("/api/jobs", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ type: "DETAIL_SCAN", listingIds: pendingIds }),
                });
                const detailData = (await detailRes.json()) as {
                  ok?: boolean;
                  job?: ScanJobSummary;
                  error?: string;
                };
                if (detailRes.ok && detailData.ok && detailData.job) {
                  setActiveJob(detailData.job);
                  lastTrackedJobIdRef.current = detailData.job.id;
                  setNotice({
                    type: "info",
                    text: `Liste taraması tamamlandı; ${pendingIds.length} ilan için detay taraması başlatıldı.`,
                  });
                } else {
                  setNotice({
                    type: "error",
                    text:
                      detailData.error || "Detay taraması otomatik başlatılamadı.",
                  });
                }
              } else {
                setNotice({
                  type: "success",
                  text: latestJob.statusMessage || "Liste taraması tamamlandı.",
                });
              }
            } else {
              setNotice({
                type: "success",
                text: latestJob.statusMessage || "Tarama başarıyla tamamlandı.",
              });
            }
          } else {
            autoFetchDetailsForListJobRef.current = null;
          }
        }
      }

      if (healthRes && healthRes.ok) {
        const hData = (await healthRes.json()) as {
          worker?: { reachable?: boolean };
        };
        if (typeof hData.worker?.reachable === "boolean") {
          setWorkerReachable(hData.worker.reachable);
        }
      }
    } catch {
      // Geçici yoklama hatalarını sessiz geç
    }
  }, []);

  async function runBatchAnalysis(
    listingIds: string[],
    force = false,
    mode: "quick" | "detailed" = "quick"
  ) {
    if (listingIds.length === 0) return;
    setIsAnalyzing(true);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ listingIds: listingIds.slice(0, 10), force, mode }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        analyzedCount?: number;
        failedCount?: number;
        error?: string;
        listings?: ListingDTO[];
      };

      if (!res.ok || !data.ok) {
        setNotice({
          type: "error",
          text: data.error || "Rapor oluşturulamadı.",
        });
        return;
      }

      await refreshData();
      setNotice({
        type: data.failedCount ? "info" : "success",
        text: `${data.analyzedCount ?? 0} ilan için ${
          mode === "quick" ? "hızlı inceleme" : "detaylı rapor"
        } tamamlandı${data.failedCount ? `, ${data.failedCount} ilanda hata oluştu` : ""}.`,
      });
    } finally {
      setIsAnalyzing(false);
    }
  }

  useEffect(() => {
    if (!activeJob) return;
    const timer = setInterval(() => {
      void refreshData();
    }, 2500);
    return () => clearInterval(timer);
  }, [activeJob, refreshData]);

  async function handleStartListScan(
    searchUrl: string,
    maxPages: number,
    autoFetchDetails: boolean,
    autoDetailLimit: number
  ) {
    setIsSubmittingScan(true);
    setNotice(null);
    try {
      const res = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "LIST_SCAN", searchUrl, maxPages }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        job?: ScanJobSummary;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setNotice({
          type: "error",
          text: data.error || "Liste taraması başlatılamadı.",
        });
        await refreshData(true);
        return;
      }
      if (data.job) {
        setActiveJob(data.job);
        autoFetchDetailsForListJobRef.current = autoFetchDetails
          ? { jobId: data.job.id, limit: autoDetailLimit }
          : null;
      }
      setNotice({
        type: "info",
        text: autoFetchDetails
          ? "Liste taraması başlatıldı; tamamlanınca detaylar otomatik çekilecek."
          : "Arka plan taraması başlatıldı.",
      });
    } finally {
      setIsSubmittingScan(false);
    }
  }

  async function handleControlJob(jobId: string, action: "resume" | "cancel") {
    const res = await fetch(`/api/jobs/${jobId}/control`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      setNotice({
        type: "error",
        text: data.error || "Tarama işi güncellenemedi.",
      });
    }
    await refreshData();
  }

  async function handleSeedDemo() {
    setIsSeeding(true);
    setNotice(null);
    try {
      const res = await fetch("/api/seed", { method: "POST" });
      const data = (await res.json()) as {
        ok?: boolean;
        seededCount?: number;
        listingIds?: string[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setNotice({
          type: "error",
          text: data.error || "Örnek ilanlar eklenemedi.",
        });
        return;
      }
      await refreshData();
      if (data.listingIds && data.listingIds.length >= 2) {
        setSelectedIds(data.listingIds.slice(0, 4));
      }
      setNotice({
        type: "success",
        text: `${data.seededCount ?? 4} örnek araç eklendi ve karşılaştırmaya seçildi.`,
      });
    } finally {
      setIsSeeding(false);
    }
  }

  async function handleFetchDetailsOnly() {
    if (selectedIds.length === 0) return;
    setNotice(null);

    const selectedRows = listings.filter((l) => selectedIds.includes(l.id));
    const needDetails = selectedRows
      .filter((l) => l.detailStatus !== "FETCHED")
      .map((l) => l.id)
      .slice(0, 30);

    if (needDetails.length === 0) {
      setNotice({
        type: "info",
        text: "Seçili ilanların detayları zaten hazır. Hızlı İnceleme veya Detaylı Rapor seçebilirsiniz.",
      });
      return;
    }

    const res = await fetch("/api/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "DETAIL_SCAN", listingIds: needDetails }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      job?: ScanJobSummary;
      error?: string;
    };

    if (res.ok && data.ok && data.job) {
      setActiveJob(data.job);
      setNotice({
        type: "info",
        text: `${needDetails.length} ilan için detay taraması başlatıldı.`,
      });
    } else {
      setNotice({
        type: "error",
        text: data.error || "Detay taraması için tarayıcı servisine bağlanılamadı.",
      });
    }
  }

  async function handleAnalyzeQuick() {
    if (selectedIds.length === 0) return;
    await runBatchAnalysis(selectedIds, true, "quick");
  }

  async function handleAnalyzeDetailed() {
    if (selectedIds.length === 0) return;
    await runBatchAnalysis(selectedIds, true, "detailed");
  }

  async function handleAnalyzeSingle(id: string, mode: "quick" | "detailed" = "detailed") {
    setIsAnalyzing(true);
    try {
      const res = await fetch(`/api/listings/${id}/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true, mode }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setNotice({
          type: "error",
          text: data.error || "Rapor oluşturulamadı.",
        });
        return;
      }
      await refreshData();
      setNotice({ type: "success", text: "Teknik ve risk raporu güncellendi." });
    } finally {
      setIsAnalyzing(false);
    }
  }

  async function handleDeleteSelected() {
    if (selectedIds.length === 0) return;
    const res = await fetch("/api/listings", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: selectedIds }),
    });
    if (res.ok) {
      setSelectedIds([]);
      await refreshData();
      setNotice({ type: "info", text: "Seçili ilanlar silindi." });
    }
  }

  function handleToggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  return (
    <div className="min-h-screen pb-24">
      <TopNavbar
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        totalListings={listings.length}
        selectedCompareCount={Math.min(selectedIds.length, 5)}
        workerReachable={workerReachable}
        isScanning={Boolean(activeJob)}
        isSeeding={isSeeding}
        onSeedDemo={handleSeedDemo}
        onRefreshAll={() => refreshData(true)}
      />

      <main className="mx-auto max-w-[1380px] space-y-4 px-4 py-5 sm:px-6 lg:px-8">
        <ScanControlBar
          activeJob={activeJob}
          lastJob={lastJob}
          isSubmittingScan={isSubmittingScan}
          showForm={activeTab === "listings"}
          onStartListScan={handleStartListScan}
          onControlJob={handleControlJob}
        />

        {notice && (
          <div
            role="status"
            className={`flex items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-xs ${
              notice.type === "error"
                ? "oto-badge-bad"
                : notice.type === "success"
                  ? "oto-badge-good"
                  : "oto-surface"
            }`}
          >
            <div className="flex items-center gap-2">
              {notice.type === "error" ? (
                <AlertCircle className="h-4 w-4 shrink-0" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              )}
              <span>{notice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Bildirimi kapat"
              className="oto-btn-ghost p-1"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {activeTab === "listings" && (
          <>
            <OpportunitySliders weights={weights} onChange={setWeights} />
            <ListingsTable
              scoredListings={scoredListings}
              selectedIds={selectedIds}
              isRunningDetailOrAi={isAnalyzing || Boolean(activeJob)}
              onToggleSelect={handleToggleSelect}
              onSelectAllFiltered={(ids) => setSelectedIds(ids)}
              onClearSelection={() => setSelectedIds([])}
              onAnalyzeQuick={handleAnalyzeQuick}
              onAnalyzeDetailed={handleAnalyzeDetailed}
              onFetchDetailsOnly={handleFetchDetailsOnly}
              onDeleteSelected={handleDeleteSelected}
              onOpenDrawer={(id) => setDrawerListingId(id)}
              onGoToCompare={() => setActiveTab("compare")}
            />
          </>
        )}

        {activeTab === "compare" && (
          <ComparisonMatrix
            items={selectedScoredItems}
            onRemoveFromComparison={handleToggleSelect}
            onOpenDrawer={(id) => setDrawerListingId(id)}
            onBackToListings={() => setActiveTab("listings")}
          />
        )}

        {activeTab === "logs" && <LogConsole isScanning={Boolean(activeJob)} />}
      </main>

      <ListingDetailDrawer
        listing={drawerListing}
        opportunityScore={drawerListing ? (scoreById.get(drawerListing.id) ?? null) : null}
        isAnalyzing={isAnalyzing}
        onClose={() => setDrawerListingId(null)}
        onAnalyzeSingle={handleAnalyzeSingle}
      />
    </div>
  );
}
