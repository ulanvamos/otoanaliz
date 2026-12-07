"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { History, RefreshCw, Terminal, Trash2 } from "lucide-react";

interface WorkerLogEntry {
  id: number;
  timestamp: string;
  level: string;
  logger: string;
  message: string;
}

interface RecentJobRow {
  id: string;
  type: string;
  status: string;
  searchUrl: string | null;
  currentPage: number;
  totalPages: number;
  processedItems: number;
  totalItems: number;
  newListingsCount: number;
  priceChangesCount: number;
  statusMessage: string | null;
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
}

interface LogConsoleProps {
  isScanning: boolean;
}

type LogTab = "worker" | "history";
type LevelFilter = "ALL" | "INFO" | "WARNING" | "ERROR";

function levelBadgeClass(level: string): string {
  switch (level.toUpperCase()) {
    case "ERROR":
    case "CRITICAL":
      return "oto-badge-bad";
    case "WARNING":
      return "oto-badge-warn";
    default:
      return "oto-badge-neutral";
  }
}

function jobStatusClass(status: string): string {
  switch (status) {
    case "COMPLETED":
      return "oto-badge-good";
    case "FAILED":
      return "oto-badge-bad";
    case "PAUSED_CAPTCHA":
      return "oto-badge-warn";
    default:
      return "oto-badge-neutral";
  }
}

export function LogConsole({ isScanning }: LogConsoleProps) {
  const [activeTab, setActiveTab] = useState<LogTab>("worker");
  const [levelFilter, setLevelFilter] = useState<LevelFilter>("ALL");
  const [autoScroll, setAutoScroll] = useState(true);

  const [workerReachable, setWorkerReachable] = useState(false);
  const [workerLogs, setWorkerLogs] = useState<WorkerLogEntry[]>([]);
  const [recentJobs, setRecentJobs] = useState<RecentJobRow[]>([]);
  const [loading, setLoading] = useState(false);

  const scrollBoxRef = useRef<HTMLDivElement | null>(null);

  const fetchLogs = useCallback(async () => {
    try {
      const res = await fetch("/api/logs?limit=200", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        workerReachable?: boolean;
        workerLogs?: WorkerLogEntry[];
        recentJobs?: RecentJobRow[];
      };
      if (typeof data.workerReachable === "boolean") {
        setWorkerReachable(data.workerReachable);
      }
      if (data.workerLogs) setWorkerLogs(data.workerLogs);
      if (data.recentJobs) setRecentJobs(data.recentJobs);
    } catch {
      // Yoklama hatasını sessiz geç
    }
  }, []);

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  useEffect(() => {
    const timer = setInterval(() => {
      void fetchLogs();
    }, isScanning ? 1500 : 3000);
    return () => clearInterval(timer);
  }, [isScanning, fetchLogs]);

  const filteredLogs = useMemo(() => {
    if (levelFilter === "ALL") return workerLogs;
    return workerLogs.filter((entry) => entry.level.toUpperCase() === levelFilter);
  }, [workerLogs, levelFilter]);

  useEffect(() => {
    if (!autoScroll || activeTab !== "worker" || !scrollBoxRef.current) return;
    scrollBoxRef.current.scrollTop = scrollBoxRef.current.scrollHeight;
  }, [filteredLogs, autoScroll, activeTab]);

  async function handleClearLogs() {
    setLoading(true);
    try {
      await fetch("/api/logs", { method: "DELETE" });
      await fetchLogs();
    } finally {
      setLoading(false);
    }
  }

  return (
    <section id="log-console" className="oto-surface p-5">
      <div
        className="flex flex-wrap items-center justify-between gap-3 pb-4"
        style={{ borderBottom: "1px solid var(--border-subtle)" }}
      >
        <div className="flex items-center gap-2.5">
          <Terminal className="h-4 w-4" style={{ color: "var(--brand)" }} />
          <div>
            <h2
              className="text-lg font-bold"
              style={{ color: "var(--text-primary)" }}
            >
              Tarayıcı Günlüğü
            </h2>
            <p className="text-[13px]" style={{ color: "var(--text-muted)" }}>
              Camoufox işlem adımları, seçici eşleşmeleri ve tarama iş geçmişi
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-md px-2.5 py-1 text-xs font-medium ${
              workerReachable ? "oto-badge-good" : "oto-badge-neutral"
            }`}
          >
            {workerReachable ? "Worker Çevrimiçi" : "Worker Kapalı"}
          </span>

          <button
            type="button"
            onClick={() => void fetchLogs()}
            className="oto-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Yenile
          </button>

          <button
            type="button"
            disabled={loading || !workerReachable}
            onClick={handleClearLogs}
            className="oto-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs disabled:opacity-45"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Temizle
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("worker")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
              activeTab === "worker" ? "oto-btn-dark" : "oto-btn-ghost"
            }`}
          >
            <Terminal className="h-3.5 w-3.5" />
            Canlı Kayıtlar ({workerLogs.length})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("history")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
              activeTab === "history" ? "oto-btn-dark" : "oto-btn-ghost"
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Tarama Geçmişi ({recentJobs.length})
          </button>
        </div>

        {activeTab === "worker" && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(["ALL", "INFO", "WARNING", "ERROR"] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setLevelFilter(lvl)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  levelFilter === lvl ? "oto-btn-secondary" : "oto-btn-ghost"
                }`}
              >
                {lvl === "ALL" ? "Tümü" : lvl}
              </button>
            ))}
            <label
              className="ml-2 inline-flex cursor-pointer items-center gap-1.5 text-xs"
              style={{ color: "var(--text-secondary)" }}
            >
              <input
                type="checkbox"
                checked={autoScroll}
                onChange={(e) => setAutoScroll(e.target.checked)}
                className="h-3.5 w-3.5"
              />
              Otomatik kaydır
            </label>
          </div>
        )}
      </div>

      {activeTab === "worker" ? (
        <div
          ref={scrollBoxRef}
          className="oto-subtle-box mt-3 max-h-[540px] overflow-y-auto p-4 font-mono text-[13px] leading-relaxed"
        >
          {filteredLogs.length === 0 ? (
            <p className="py-10 text-center" style={{ color: "var(--text-muted)" }}>
              {workerReachable
                ? "Henüz görüntülenecek log kaydı yok."
                : "Tarayıcı servisine bağlanılamadı (127.0.0.1:8001)."}
            </p>
          ) : (
            <div className="space-y-1">
              {filteredLogs.map((entry) => (
                <div
                  key={entry.id}
                  className="flex flex-wrap items-baseline gap-2 rounded px-2 py-0.5"
                >
                  <span className="shrink-0" style={{ color: "var(--text-muted)" }}>
                    {new Date(entry.timestamp).toLocaleTimeString("tr-TR")}
                  </span>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0 text-[10px] font-semibold ${levelBadgeClass(
                      entry.level
                    )}`}
                  >
                    {entry.level}
                  </span>
                  <span className="shrink-0" style={{ color: "var(--text-muted)" }}>
                    [{entry.logger}]
                  </span>
                  <span className="break-all" style={{ color: "var(--text-primary)" }}>
                    {entry.message}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="oto-subtle-box mt-3 max-h-[520px] space-y-2 overflow-y-auto p-3.5 text-xs">
          {recentJobs.length === 0 ? (
            <p className="py-10 text-center" style={{ color: "var(--text-muted)" }}>
              Henüz veritabanında kayıtlı tarama işi yok.
            </p>
          ) : (
            recentJobs.map((job) => (
              <div
                key={job.id}
                className="rounded-lg p-3.5"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-semibold ${jobStatusClass(
                        job.status
                      )}`}
                    >
                      {job.status}
                    </span>
                    <span
                      className="font-mono text-xs"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {job.type}
                    </span>
                    <span style={{ color: "var(--text-muted)" }}>
                      {new Date(job.createdAt).toLocaleString("tr-TR")}
                    </span>
                  </div>
                  <span className="tabular-nums" style={{ color: "var(--text-muted)" }}>
                    {job.type === "LIST_SCAN"
                      ? `Sayfa ${job.currentPage}/${job.totalPages || 1} · ${job.processedItems} ilan`
                      : `${job.processedItems}/${job.totalItems} detay`}
                  </span>
                </div>

                {job.searchUrl && (
                  <p
                    className="mt-1.5 truncate font-mono text-[11px]"
                    style={{ color: "var(--brand)" }}
                  >
                    {job.searchUrl}
                  </p>
                )}

                {job.statusMessage && (
                  <p className="mt-1" style={{ color: "var(--text-primary)" }}>
                    {job.statusMessage}
                  </p>
                )}

                {job.errorMessage && (
                  <p className="oto-badge-bad mt-1.5 rounded px-2.5 py-1 font-mono text-[11px]">
                    Hata: {job.errorMessage}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </section>
  );
}
