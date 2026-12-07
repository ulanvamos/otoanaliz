"use client";

import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  TrendingDown,
  TrendingUp,
  Wrench,
  X,
} from "lucide-react";
import {
  formatBoyaShort,
  formatKm,
  formatPriceTry,
  getRiskColorClasses,
  getScoreColorClasses,
} from "@/lib/format";
import type { ListingDTO } from "@/lib/types";

interface ListingDetailDrawerProps {
  listing: ListingDTO | null;
  opportunityScore: number | null;
  isAnalyzing: boolean;
  onClose: () => void;
  onAnalyzeSingle: (id: string, mode?: "quick" | "detailed") => Promise<void>;
}

export function ListingDetailDrawer({
  listing,
  opportunityScore,
  isAnalyzing,
  onClose,
  onAnalyzeSingle,
}: ListingDetailDrawerProps) {
  if (!listing) return null;

  const ai = listing.aiAnalysis;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-listing-title"
    >
      <div
        className="flex h-full w-full max-w-2xl flex-col shadow-xl"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderLeft: "1px solid var(--border-subtle)",
        }}
      >
        <div
          className="flex items-start justify-between gap-4 px-6 py-4"
          style={{ borderBottom: "1px solid var(--border-subtle)" }}
        >
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {opportunityScore !== null && (
                <span
                  className={`tabular-nums rounded-md px-2 py-0.5 text-xs font-semibold ${getScoreColorClasses(
                    opportunityScore
                  )}`}
                >
                  Puan: {opportunityScore}/100
                </span>
              )}
              <span className="oto-badge-neutral rounded-md px-2 py-0.5 text-xs">
                {listing.sourceSite}
              </span>
            </div>
            <h2
              id="drawer-listing-title"
              className="mt-2 text-lg font-bold"
              style={{ color: "var(--text-primary)" }}
            >
              {listing.title}
            </h2>
            <p className="mt-0.5 text-[13px]" style={{ color: "var(--text-muted)" }}>
              {listing.location ?? "Konum yok"} · {listing.year ?? "?"} ·{" "}
              <span className="font-num">{formatKm(listing.km)}</span>
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Detay panelini kapat"
            className="oto-btn-ghost p-1.5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5 text-sm">
          {/* Temel Teknik Bilgiler */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="oto-subtle-box p-3.5">
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Güncel Fiyat
              </p>
              <p
                className="font-num mt-1 text-lg font-bold"
                style={{ color: "var(--text-primary)" }}
              >
                {formatPriceTry(listing.price)}
              </p>
            </div>
            <div className="oto-subtle-box p-3">
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Motor · Yakıt · Vites
              </p>
              <p
                className="mt-1 text-xs font-medium"
                style={{ color: "var(--text-primary)" }}
              >
                {[listing.motor, listing.yakit, listing.vites].filter(Boolean).join(" · ") ||
                  "Detay çekilmedi"}
              </p>
            </div>
            <div className="oto-subtle-box p-3">
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Boya / Tramer
              </p>
              <p
                className="mt-1 text-xs font-medium"
                style={{ color: "var(--text-primary)" }}
              >
                {formatBoyaShort(listing)}
              </p>
              <p className="mt-0.5 text-[11px]" style={{ color: "var(--text-muted)" }}>
                Tramer: {listing.tramer ?? "Bilinmiyor"}
              </p>
            </div>
          </div>

          {/* Fiyat Geçmişi */}
          <div className="oto-subtle-box p-4">
            <h3
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              Fiyat Geçmişi ({listing.priceHistory.length} kayıt)
            </h3>
            <ul className="mt-2.5 space-y-1.5 text-xs">
              {listing.priceHistory.map((h) => (
                <li
                  key={h.id}
                  className="flex items-center justify-between rounded-md px-3 py-1.5"
                  style={{ backgroundColor: "var(--bg-surface)" }}
                >
                  <span style={{ color: "var(--text-muted)" }}>
                    {new Date(h.recordedAt).toLocaleString("tr-TR")}
                  </span>
                  <div className="tabular-nums flex items-center gap-2">
                    <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
                      {formatPriceTry(h.price)}
                    </span>
                    {h.priceDelta !== null && h.priceDelta !== 0 && (
                      <span
                        className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                          h.priceDelta < 0 ? "oto-badge-good" : "oto-badge-bad"
                        }`}
                      >
                        {h.priceDelta < 0 ? (
                          <TrendingDown className="h-3 w-3" />
                        ) : (
                          <TrendingUp className="h-3 w-3" />
                        )}
                        {h.priceDelta > 0 ? "+" : ""}
                        {h.priceDelta.toLocaleString("tr-TR")} TL
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>

          {/* Teknik & Risk Raporu */}
          <div className="oto-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3
                className="text-sm font-semibold"
                style={{ color: "var(--text-primary)" }}
              >
                Teknik &amp; Risk Raporu
              </h3>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isAnalyzing}
                  onClick={() => onAnalyzeSingle(listing.id, "quick")}
                  className="oto-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs"
                >
                  {isAnalyzing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Hızlı İncele
                </button>
                <button
                  type="button"
                  disabled={isAnalyzing}
                  onClick={() => onAnalyzeSingle(listing.id, "detailed")}
                  className="oto-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                >
                  {isAnalyzing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Detaylı Rapor
                </button>
              </div>
            </div>

            {ai ? (
              <div className="mt-4 space-y-3.5 text-[13px]">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`tabular-nums rounded-md px-2 py-0.5 font-semibold ${getRiskColorClasses(
                      ai.riskScore
                    )}`}
                  >
                    Risk Puanı: {ai.riskScore}/10
                  </span>
                  <span className="oto-badge-neutral tabular-nums inline-flex items-center gap-1 rounded-md px-2 py-0.5">
                    <Wrench className="h-3 w-3" />
                    Tahmini Bakım: {formatPriceTry(ai.upcomingMaintenanceCostTry)}
                  </span>
                  <span className="oto-badge-neutral rounded-md px-2 py-0.5">
                    {ai.modelUsed}
                  </span>
                </div>

                <p
                  className="oto-subtle-box p-3 leading-relaxed"
                  style={{ color: "var(--text-primary)" }}
                >
                  <strong>Değerlendirme:</strong> {ai.verdict}
                </p>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="oto-subtle-box p-3">
                    <p className="font-semibold" style={{ color: "var(--text-secondary)" }}>
                      Gerçek Yakıt Tüketimi
                    </p>
                    <p className="mt-1" style={{ color: "var(--text-primary)" }}>
                      {ai.realFuelConsumption}
                    </p>
                  </div>
                  <div className="oto-subtle-box p-3">
                    <p className="font-semibold" style={{ color: "var(--text-secondary)" }}>
                      Bakım Notu
                    </p>
                    <p className="mt-1" style={{ color: "var(--text-primary)" }}>
                      {ai.upcomingMaintenanceNotes}
                    </p>
                  </div>
                </div>

                <div className="oto-subtle-box p-3">
                  <p className="font-semibold" style={{ color: "var(--text-secondary)" }}>
                    Açıklama &amp; Hasar Özeti
                  </p>
                  <p className="mt-1 leading-relaxed" style={{ color: "var(--text-primary)" }}>
                    {ai.descriptionRiskSummary}
                  </p>
                </div>

                {ai.chronicIssues.length > 0 && (
                  <div>
                    <p className="font-semibold" style={{ color: "var(--warn-fg)" }}>
                      Bilinen Kronik Sorunlar
                    </p>
                    <ul
                      className="mt-1 list-disc space-y-1 pl-4"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {ai.chronicIssues.map((issue, i) => (
                        <li key={i}>{issue}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {ai.redFlags.length > 0 && (
                  <div>
                    <p
                      className="flex items-center gap-1 font-semibold"
                      style={{ color: "var(--bad-fg)" }}
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Dikkat Edilmesi Gerekenler
                    </p>
                    <ul
                      className="mt-1 list-disc space-y-1 pl-4"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {ai.redFlags.map((flag, i) => (
                        <li key={i}>{flag}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {ai.positiveHighlights.length > 0 && (
                  <div>
                    <p
                      className="flex items-center gap-1 font-semibold"
                      style={{ color: "var(--good-fg)" }}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Artı Yönler
                    </p>
                    <ul
                      className="mt-1 list-disc space-y-1 pl-4"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {ai.positiveHighlights.map((pos, i) => (
                        <li key={i}>{pos}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-3 text-xs" style={{ color: "var(--text-muted)" }}>
                Bu araç için henüz teknik rapor oluşturulmadı. Sağ üstten{" "}
                <strong>Hızlı İncele</strong> veya <strong>Detaylı Rapor</strong>{" "}
                seçebilirsiniz.
              </p>
            )}
          </div>

          {/* Satıcı Açıklaması */}
          <div className="oto-subtle-box p-4">
            <h3
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              Satıcı Açıklaması
            </h3>
            <p
              className="mt-2 whitespace-pre-wrap text-[13px] leading-relaxed"
              style={{ color: "var(--text-secondary)" }}
            >
              {listing.aciklama || "İlan açıklaması henüz çekilmedi."}
            </p>
          </div>
        </div>

        <div
          className="flex items-center justify-between px-6 py-3.5"
          style={{ borderTop: "1px solid var(--border-subtle)" }}
        >
          <a
            href={listing.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
            style={{ color: "var(--brand)" }}
          >
            Orijinal ilanı aç
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <button
            type="button"
            onClick={onClose}
            className="oto-btn-secondary px-4 py-1.5 text-xs"
          >
            Kapat
          </button>
        </div>
      </div>
    </div>
  );
}
