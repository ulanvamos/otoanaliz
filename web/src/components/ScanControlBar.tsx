"use client";

import { useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Database,
  Link2,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  Square,
} from "lucide-react";
import { ThemeToggle } from "./ThemeToggle";

export interface ScanJobSummary {
  id: string;
  type: string;
  status: string;
  searchUrl: string | null;
  maxPages: number;
  currentPage: number;
  totalPages: number;
  processedItems: number;
  totalItems: number;
  newListingsCount: number;
  priceChangesCount: number;
  statusMessage: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export type WorkspaceTab = "listings" | "compare" | "logs";

interface TopNavbarProps {
  activeTab: WorkspaceTab;
  onChangeTab: (tab: WorkspaceTab) => void;
  totalListings: number;
  selectedCompareCount: number;
  workerReachable: boolean;
  isScanning: boolean;
  isSeeding: boolean;
  onSeedDemo: () => Promise<void>;
  onRefreshAll: () => Promise<void>;
}

export function TopNavbar({
  activeTab,
  onChangeTab,
  totalListings,
  selectedCompareCount,
  workerReachable,
  isScanning,
  isSeeding,
  onSeedDemo,
  onRefreshAll,
}: TopNavbarProps) {
  const tabs: Array<{ id: WorkspaceTab; label: string; count?: number; pulse?: boolean }> = [
    { id: "listings", label: "İlanlar", count: totalListings },
    { id: "compare", label: "Karşılaştırma", count: selectedCompareCount },
    { id: "logs", label: "Tarayıcı Günlüğü", pulse: isScanning },
  ];

  return (
    <header
      className="sticky top-0 z-30 backdrop-blur-md"
      style={{
        backgroundColor: "light-dark(rgb(255 255 255 / 0.9), rgb(24 28 36 / 0.9))",
        borderBottom: "1px solid var(--border-subtle)",
      }}
    >
      <div className="mx-auto flex h-16 max-w-[1380px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          {/* Minimalist geometric brand mark */}
          <button
            type="button"
            onClick={() => onChangeTab("listings")}
            className="flex items-center gap-2.5 text-left"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="h-7 w-7 shrink-0"
            >
              <rect
                x="2"
                y="2"
                width="20"
                height="20"
                rx="6"
                fill="var(--brand)"
              />
              <path
                d="M7 14.5h10M8.5 14.5l1.4-4.2a1.2 1.2 0 0 1 1.14-.8h1.92a1.2 1.2 0 0 1 1.14.8l1.4 4.2"
                stroke="var(--brand-fg)"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="9" cy="16.5" r="1" fill="var(--brand-fg)" />
              <circle cx="15" cy="16.5" r="1" fill="var(--brand-fg)" />
            </svg>
            <span
              className="text-lg font-bold tracking-tight"
              style={{ color: "var(--text-primary)" }}
            >
              OtoAnaliz
            </span>
          </button>

          {/* Segmented workspace tabs */}
          <nav
            aria-label="Çalışma alanı sekmeleri"
            className="hidden items-center gap-1 rounded-xl p-1 sm:flex"
            style={{ backgroundColor: "var(--bg-subtle)" }}
          >
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangeTab(tab.id)}
                  className="inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition"
                  style={{
                    backgroundColor: isActive ? "var(--bg-surface)" : "transparent",
                    color: isActive ? "var(--brand)" : "var(--text-secondary)",
                    boxShadow: isActive ? "var(--shadow-sm)" : "none",
                  }}
                >
                  {tab.pulse && (
                    <span
                      className="h-2 w-2 animate-pulse rounded-full"
                      style={{ backgroundColor: "var(--brand)" }}
                    />
                  )}
                  <span>{tab.label}</span>
                  {typeof tab.count === "number" && (
                    <span
                      className="font-num rounded-md px-1.5 py-0.5 text-xs font-semibold"
                      style={{
                        backgroundColor: isActive ? "var(--brand-soft)" : "var(--bg-subtle)",
                        color: isActive ? "var(--brand)" : "var(--text-muted)",
                      }}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium"
            style={{
              backgroundColor: "var(--bg-subtle)",
              color: "var(--text-secondary)",
            }}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{
                backgroundColor: workerReachable ? "var(--good-fg)" : "var(--warn-fg)",
              }}
            />
            <span className="hidden md:inline">
              {workerReachable ? "Tarayıcı Hazır" : "Tarayıcı Kapalı"}
            </span>
          </span>

          <button
            type="button"
            onClick={onSeedDemo}
            disabled={isSeeding}
            className="oto-btn-ghost inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] disabled:opacity-45"
          >
            {isSeeding ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Database className="h-4 w-4" />
            )}
            <span className="hidden sm:inline">Örnek Veri</span>
          </button>

          <button
            type="button"
            onClick={onRefreshAll}
            title="Verileri yenile"
            aria-label="Verileri yenile"
            className="oto-btn-ghost p-1.5"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>

          <ThemeToggle />
        </div>
      </div>

      {/* Mobile tab switcher */}
      <div
        className="flex items-center gap-1 overflow-x-auto px-4 pb-2 sm:hidden"
        role="tablist"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium"
              style={{
                backgroundColor: isActive ? "var(--bg-subtle)" : "transparent",
                color: isActive ? "var(--text-primary)" : "var(--text-secondary)",
              }}
            >
              <span>{tab.label}</span>
              {typeof tab.count === "number" && (
                <span className="tabular-nums text-[11px]" style={{ color: "var(--text-muted)" }}>
                  ({tab.count})
                </span>
              )}
            </button>
          );
        })}
      </div>
    </header>
  );
}

interface ScanControlBarProps {
  activeJob: ScanJobSummary | null;
  lastJob?: ScanJobSummary | null;
  isSubmittingScan: boolean;
  showForm?: boolean;
  onStartListScan: (
    searchUrl: string,
    maxPages: number,
    autoFetchDetails: boolean,
    autoDetailLimit: number
  ) => Promise<void>;
  onControlJob: (jobId: string, action: "resume" | "cancel") => Promise<void>;
}

export function ScanControlBar({
  activeJob,
  lastJob,
  isSubmittingScan,
  showForm = true,
  onStartListScan,
  onControlJob,
}: ScanControlBarProps) {
  const [searchUrl, setSearchUrl] = useState("");
  const [maxPages, setMaxPages] = useState(3);
  const [autoFetchDetails, setAutoFetchDetails] = useState(true);
  const [autoDetailLimit, setAutoDetailLimit] = useState(10);
  const [controlBusy, setControlBusy] = useState(false);
  const [dismissedFailedJobId, setDismissedFailedJobId] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = searchUrl.trim();
    if (!trimmed) return;
    await onStartListScan(trimmed, maxPages, autoFetchDetails, autoDetailLimit);
  }

  async function handleControl(action: "resume" | "cancel") {
    if (!activeJob) return;
    setControlBusy(true);
    try {
      await onControlJob(activeJob.id, action);
    } finally {
      setControlBusy(false);
    }
  }

  const progressPct = (() => {
    if (!activeJob) return 0;
    if (activeJob.type === "LIST_SCAN") {
      const total = activeJob.totalPages || activeJob.maxPages || 1;
      return Math.min(100, Math.round((activeJob.currentPage / total) * 100));
    }
    const total = activeJob.totalItems || 1;
    return Math.min(100, Math.round((activeJob.processedItems / total) * 100));
  })();

  const hasFailedBanner =
    !activeJob &&
    lastJob &&
    lastJob.status === "FAILED" &&
    dismissedFailedJobId !== lastJob.id;

  if (!showForm && !activeJob && !hasFailedBanner) {
    return null;
  }

  return (
    <section className="space-y-3">
      {showForm && (
        <div className="oto-surface p-4 sm:p-5">
          <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Link2
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
                style={{ color: "var(--text-muted)" }}
              />
              <input
                id="search-url-input"
                type="url"
                required
                aria-label="Arama sonucu bağlantısı"
                value={searchUrl}
                onChange={(e) => setSearchUrl(e.target.value)}
                placeholder="Sahibinden veya Arabam arama linkini yapıştırın..."
                className="oto-input w-full py-2.5 pl-10 pr-3.5 text-[15px]"
              />
            </div>

            <div className="flex items-center gap-2.5">
              <select
                id="max-pages-select"
                aria-label="Maksimum sayfa sayısı"
                value={maxPages}
                onChange={(e) => setMaxPages(Number(e.target.value))}
                className="oto-input px-3.5 py-2.5 text-[15px]"
              >
                {[1, 2, 3, 5, 8, 10, 15].map((n) => (
                  <option key={n} value={n}>
                    {n} sayfa
                  </option>
                ))}
              </select>

              <button
                type="submit"
                disabled={isSubmittingScan || !searchUrl.trim()}
                className="oto-btn-primary inline-flex items-center justify-center gap-2 px-5 py-2.5 text-[15px]"
              >
                {isSubmittingScan ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Başlatılıyor
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 fill-current" />
                    Tara
                  </>
                )}
              </button>
            </div>
          </form>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[13px]">
            <label
              className="inline-flex cursor-pointer items-center gap-2"
              style={{ color: "var(--text-secondary)" }}
            >
              <input
                type="checkbox"
                checked={autoFetchDetails}
                onChange={(e) => setAutoFetchDetails(e.target.checked)}
                className="h-4 w-4"
              />
              <span>Liste bitince ilan detaylarını otomatik çek (inceleme seçimi manuel)</span>
            </label>

            {autoFetchDetails && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="auto-detail-limit"
                  className="text-xs"
                  style={{ color: "var(--text-muted)" }}
                >
                  Otomatik detay adedi:
                </label>
                <select
                  id="auto-detail-limit"
                  value={autoDetailLimit}
                  onChange={(e) => setAutoDetailLimit(Number(e.target.value))}
                  className="oto-input px-2.5 py-1 text-xs"
                >
                  {[5, 10, 20, 30].map((n) => (
                    <option key={n} value={n}>
                      İlk {n} ilan
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>
      )}

      {activeJob && (
        <div
          className={`rounded-xl p-3.5 ${
            activeJob.status === "PAUSED_CAPTCHA" ? "oto-badge-warn" : "oto-surface"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {activeJob.status === "PAUSED_CAPTCHA" ? (
                <ShieldAlert className="h-4 w-4 shrink-0" />
              ) : (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" style={{ color: "var(--brand)" }} />
              )}
              <div>
                <p
                  className="text-xs font-semibold sm:text-sm"
                  style={{ color: "var(--text-primary)" }}
                >
                  {activeJob.status === "PAUSED_CAPTCHA"
                    ? "Doğrulama Bekleniyor"
                    : activeJob.type === "LIST_SCAN"
                      ? `Liste taranıyor (${activeJob.currentPage}/${activeJob.totalPages || activeJob.maxPages})`
                      : `Detaylar çekiliyor (${activeJob.processedItems}/${activeJob.totalItems})`}
                </p>
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  {activeJob.statusMessage || "İşlem sürüyor..."}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
              <span style={{ color: "var(--text-secondary)" }}>
                Yeni: <strong>{activeJob.newListingsCount}</strong>
              </span>
              <span style={{ color: "var(--text-secondary)" }}>
                · Fiyat değişimi: <strong>{activeJob.priceChangesCount}</strong>
              </span>

              {activeJob.status === "PAUSED_CAPTCHA" && (
                <button
                  type="button"
                  disabled={controlBusy}
                  onClick={() => handleControl("resume")}
                  className="oto-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                >
                  <Play className="h-3 w-3 fill-current" />
                  Doğrulamayı Tamamladım — Devam Et
                </button>
              )}

              <button
                type="button"
                disabled={controlBusy}
                onClick={() => handleControl("cancel")}
                className="oto-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs"
              >
                <Square className="h-3 w-3 fill-current" />
                Durdur
              </button>
            </div>
          </div>

          <div
            className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full"
            style={{ backgroundColor: "var(--border-subtle)" }}
          >
            <div
              className="h-full transition-all duration-500"
              style={{
                width: `${Math.max(6, progressPct)}%`,
                backgroundColor:
                  activeJob.status === "PAUSED_CAPTCHA"
                    ? "var(--warn-fg)"
                    : "var(--brand)",
              }}
            />
          </div>

          {activeJob.status === "PAUSED_CAPTCHA" && activeJob.errorMessage && (
            <p className="mt-2 flex items-center gap-1.5 text-xs">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {activeJob.errorMessage}
            </p>
          )}
        </div>
      )}

      {hasFailedBanner && (
        <div className="oto-badge-bad flex items-start justify-between gap-3 rounded-xl p-3 text-xs">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">
                Son tarama tamamlanamadı: {lastJob.statusMessage || "Beklenmeyen hata"}
              </p>
              {lastJob.errorMessage && (
                <p className="mt-0.5 font-mono text-[11px] opacity-90">
                  {lastJob.errorMessage}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDismissedFailedJobId(lastJob.id)}
            className="oto-btn-ghost px-2 py-1 text-[11px]"
          >
            Gizle
          </button>
        </div>
      )}
    </section>
  );
}
