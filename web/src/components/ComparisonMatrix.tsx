"use client";

import { Car, Columns3, ExternalLink, X } from "lucide-react";
import {
  formatBoyaShort,
  formatKm,
  formatPriceTry,
  getRiskColorClasses,
  getScoreColorClasses,
} from "@/lib/format";
import type { ScoredListing } from "./ListingsTable";

interface ComparisonMatrixProps {
  items: ScoredListing[];
  onRemoveFromComparison: (id: string) => void;
  onOpenDrawer: (id: string) => void;
  onBackToListings: () => void;
}

function getRankTone(
  value: number | null | undefined,
  allValues: Array<number | null | undefined>,
  preference: "higher-better" | "lower-better"
): string {
  const valid = allValues.filter((v): v is number => typeof v === "number");
  if (typeof value !== "number" || valid.length < 2) {
    return "";
  }
  const min = Math.min(...valid);
  const max = Math.max(...valid);
  if (min === max) return "";

  const isBest = preference === "higher-better" ? value === max : value === min;
  const isWorst = preference === "higher-better" ? value === min : value === max;

  if (isBest) return "oto-rank-good";
  if (isWorst) return "oto-rank-bad";
  return "oto-rank-warn";
}

export function ComparisonMatrix({
  items,
  onRemoveFromComparison,
  onOpenDrawer,
  onBackToListings,
}: ComparisonMatrixProps) {
  const compared = items.slice(0, 5);

  const scores = compared.map((i) => i.score);
  const maxScore = scores.length > 0 ? Math.max(...scores) : null;
  const prices = compared.map((i) => i.listing.price);
  const kms = compared.map((i) => i.listing.km);
  const years = compared.map((i) => i.listing.year);
  const risks = compared.map((i) => i.listing.aiRiskScore);
  const maintCosts = compared.map(
    (i) => i.listing.aiAnalysis?.upcomingMaintenanceCostTry ?? null
  );
  const damagePenalties = compared.map((i) =>
    i.listing.paintedCount !== null || i.listing.replacedCount !== null
      ? (i.listing.paintedCount ?? 0) + (i.listing.replacedCount ?? 0) * 2
      : null
  );

  const cellBorder = { borderLeft: "1px solid var(--border-subtle)" };
  const rowBorder = { borderBottom: "1px solid var(--border-subtle)" };

  return (
    <section id="comparison-matrix" className="oto-surface p-5">
      <div
        className="flex flex-wrap items-center justify-between gap-3 pb-4"
        style={{ borderBottom: "1px solid var(--border-subtle)" }}
      >
        <div className="flex items-center gap-2.5">
          <Columns3 className="h-4 w-4" style={{ color: "var(--brand)" }} />
          <div>
            <h2
              className="text-lg font-bold"
              style={{ color: "var(--text-primary)" }}
            >
              Yan Yana Karşılaştırma{" "}
              <span
                className="font-num text-sm font-normal"
                style={{ color: "var(--text-muted)" }}
              >
                ({compared.length}/5 araç)
              </span>
            </h2>
            <p className="text-[13px]" style={{ color: "var(--text-muted)" }}>
              En avantajlı değerler yeşil, orta değerler sarı, yüksek maliyetli veya riskli değerler kırmızı ile vurgulanır.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onBackToListings}
          className="oto-btn-secondary px-3 py-1.5 text-xs"
        >
          İlan Listesine Dön
        </button>
      </div>

      {compared.length < 2 ? (
        <div
          className="mt-4 rounded-xl border border-dashed p-10 text-center text-sm"
          style={{
            borderColor: "var(--border-strong)",
            backgroundColor: "var(--bg-subtle)",
            color: "var(--text-muted)",
          }}
        >
          <p>
            Yan yana karşılaştırma için İlanlar sekmesinden{" "}
            <strong style={{ color: "var(--text-primary)" }}>en az 2, en fazla 5</strong> araç
            seçin.
          </p>
          <button
            type="button"
            onClick={onBackToListings}
            className="oto-btn-dark mt-4 px-4 py-2 text-xs"
          >
            İlanlara Git
          </button>
        </div>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="comparison-matrix-caption"
          className="oto-table-wrapper mt-4"
        >
          <table className="oto-table text-left text-sm">
            <caption id="comparison-matrix-caption" className="sr-only">
              Seçili {compared.length} aracın yan yana karşılaştırma matrisi
            </caption>
            <thead style={{ borderBottom: "1px solid var(--border-subtle)" }}>
              <tr>
                <th
                  scope="col"
                  className="min-w-[175px] px-4 py-4 align-bottom text-xs font-semibold uppercase tracking-wider"
                  style={{ color: "var(--text-muted)" }}
                >
                  Karşılaştırma Kriteri
                </th>
                {compared.map(({ listing, score }) => {
                  const isTop = maxScore !== null && score === maxScore && scores.filter((s) => s === maxScore).length === 1;
                  return (
                    <th
                      key={listing.id}
                      scope="col"
                      className="min-w-[230px] px-4 py-4 align-top"
                      style={cellBorder}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`tabular-nums rounded-md px-2 py-0.5 font-mono text-[11px] font-bold ${getScoreColorClasses(
                              score
                            )}`}
                          >
                            {score}/100
                          </span>
                          {isTop && (
                            <span className="oto-badge-good rounded-md px-2 py-0.5 text-[10px] font-semibold">
                              Öne Çıkan
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveFromComparison(listing.id)}
                          aria-label={`${listing.title} aracını karşılaştırmadan çıkar`}
                          className="oto-btn-ghost shrink-0 p-1"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="mt-2.5 flex items-center gap-2.5">
                        {listing.thumbnailUrl ? (
                          <img
                            src={listing.thumbnailUrl}
                            alt=""
                            className="h-11 w-14 shrink-0 rounded-md object-cover"
                            style={{ border: "1px solid var(--border-subtle)" }}
                          />
                        ) : (
                          <div
                            className="flex h-11 w-14 shrink-0 items-center justify-center rounded-md"
                            style={{
                              backgroundColor: "var(--bg-surface)",
                              border: "1px solid var(--border-subtle)",
                              color: "var(--text-muted)",
                            }}
                          >
                            <Car className="h-4 w-4" />
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenDrawer(listing.id)}
                          className="text-left text-[15px] font-semibold hover:underline"
                          style={{ color: "var(--text-primary)" }}
                        >
                          <span className="line-clamp-2">{listing.title}</span>
                        </button>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between">
                        <span
                          className="font-num text-base font-bold"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {formatPriceTry(listing.price)}
                        </span>
                        <a
                          href={listing.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 text-xs font-medium hover:underline"
                          style={{ color: "var(--brand)" }}
                        >
                          İlan <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody>
              <tr style={rowBorder}>
                <th
                  scope="row"
                  className="px-4 py-3 font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Fırsat Puanı
                </th>
                {compared.map(({ listing, score }) => (
                  <td
                    key={listing.id}
                    className={`tabular-nums px-4 py-3 font-mono ${getRankTone(
                      score,
                      scores,
                      "higher-better"
                    )}`}
                    style={cellBorder}
                  >
                    {score} / 100
                  </td>
                ))}
              </tr>

              <tr style={rowBorder}>
                <th
                  scope="row"
                  className="px-4 py-3 font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Fiyat &amp; Değişim
                </th>
                {compared.map(({ listing }) => (
                  <td
                    key={listing.id}
                    className={`tabular-nums px-4 py-3 ${getRankTone(
                      listing.price,
                      prices,
                      "lower-better"
                    )}`}
                    style={cellBorder}
                  >
                    <div className="font-semibold">{formatPriceTry(listing.price)}</div>
                    {listing.latestPriceDelta !== null && listing.latestPriceDelta !== 0 && (
                      <div className="mt-0.5 text-[11px] opacity-85">
                        Son değişim: {listing.latestPriceDelta > 0 ? "+" : ""}
                        {listing.latestPriceDelta.toLocaleString("tr-TR")} TL
                      </div>
                    )}
                  </td>
                ))}
              </tr>

              <tr style={rowBorder}>
                <th
                  scope="row"
                  className="px-4 py-3 font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Model Yılı
                </th>
                {compared.map(({ listing }) => (
                  <td
                    key={listing.id}
                    className={`tabular-nums px-4 py-3 ${getRankTone(
                      listing.year,
                      years,
                      "higher-better"
                    )}`}
                    style={cellBorder}
                  >
                    {listing.year ?? "—"}
                  </td>
                ))}
              </tr>

              <tr style={rowBorder}>
                <th
                  scope="row"
                  className="px-4 py-3 font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Kilometre
                </th>
                {compared.map(({ listing }) => (
                  <td
                    key={listing.id}
                    className={`tabular-nums px-4 py-3 ${getRankTone(
                      listing.km,
                      kms,
                      "lower-better"
                    )}`}
                    style={cellBorder}
                  >
                    {formatKm(listing.km)}
                  </td>
                ))}
              </tr>

              <tr style={rowBorder}>
                <th
                  scope="row"
                  className="px-4 py-3 font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Motor / Yakıt / Vites
                </th>
                {compared.map(({ listing }) => (
                  <td
                    key={listing.id}
                    className="px-4 py-3"
                    style={{ ...cellBorder, color: "var(--text-primary)" }}
                  >
                    <div className="font-medium">{listing.motor ?? "—"}</div>
                    <div className="mt-0.5 text-[11px]" style={{ color: "var(--text-muted)" }}>
                      {[listing.yakit, listing.vites].filter(Boolean).join(" · ") || "—"}
                    </div>
                  </td>
                ))}
              </tr>

              <tr style={rowBorder}>
                <th
                  scope="row"
                  className="px-4 py-3 font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Boya / Değişen
                </th>
                {compared.map(({ listing }, idx) => (
                  <td
                    key={listing.id}
                    className={`px-4 py-3 ${getRankTone(
                      damagePenalties[idx],
                      damagePenalties,
                      "lower-better"
                    )}`}
                    style={cellBorder}
                  >
                    {formatBoyaShort(listing)}
                  </td>
                ))}
              </tr>

              <tr style={rowBorder}>
                <th
                  scope="row"
                  className="px-4 py-3 font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Tramer Kaydı
                </th>
                {compared.map(({ listing }) => (
                  <td
                    key={listing.id}
                    className="px-4 py-3"
                    style={{ ...cellBorder, color: "var(--text-primary)" }}
                  >
                    {listing.tramer ?? "—"}
                  </td>
                ))}
              </tr>

              <tr style={rowBorder}>
                <th
                  scope="row"
                  className="px-4 py-3 font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Risk Puanı (1–10)
                </th>
                {compared.map(({ listing }) => (
                  <td
                    key={listing.id}
                    className={`px-4 py-3 ${getRankTone(
                      listing.aiRiskScore,
                      risks,
                      "lower-better"
                    )}`}
                    style={cellBorder}
                  >
                    {typeof listing.aiRiskScore === "number" ? (
                      <span
                        className={`tabular-nums inline-flex rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold ${getRiskColorClasses(
                          listing.aiRiskScore
                        )}`}
                      >
                        {listing.aiRiskScore} / 10
                      </span>
                    ) : (
                      <span style={{ color: "var(--text-muted)" }}>Rapor yok</span>
                    )}
                  </td>
                ))}
              </tr>

              <tr style={rowBorder}>
                <th
                  scope="row"
                  className="px-4 py-3 font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Tahmini Bakım
                </th>
                {compared.map(({ listing }) => {
                  const cost = listing.aiAnalysis?.upcomingMaintenanceCostTry ?? null;
                  return (
                    <td
                      key={listing.id}
                      className={`tabular-nums px-4 py-3 align-top ${getRankTone(
                        cost,
                        maintCosts,
                        "lower-better"
                      )}`}
                      style={cellBorder}
                    >
                      {cost !== null ? (
                        <>
                          <div className="font-semibold">{formatPriceTry(cost)}</div>
                          <p
                            className="mt-1 text-[11px] font-normal"
                            style={{ color: "var(--text-secondary)" }}
                          >
                            {listing.aiAnalysis?.upcomingMaintenanceNotes}
                          </p>
                        </>
                      ) : (
                        <span style={{ color: "var(--text-muted)" }}>—</span>
                      )}
                    </td>
                  );
                })}
              </tr>

              <tr style={rowBorder}>
                <th
                  scope="row"
                  className="px-4 py-3 font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Gerçek Tüketim
                </th>
                {compared.map(({ listing }) => (
                  <td
                    key={listing.id}
                    className="px-4 py-3 align-top"
                    style={{ ...cellBorder, color: "var(--text-primary)" }}
                  >
                    {listing.aiAnalysis?.realFuelConsumption ?? (
                      <span style={{ color: "var(--text-muted)" }}>—</span>
                    )}
                  </td>
                ))}
              </tr>

              <tr style={rowBorder}>
                <th
                  scope="row"
                  className="px-4 py-3 font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Bilinen Sorunlar
                </th>
                {compared.map(({ listing }) => (
                  <td
                    key={listing.id}
                    className="px-4 py-3 align-top"
                    style={{ ...cellBorder, color: "var(--text-secondary)" }}
                  >
                    {listing.aiAnalysis?.chronicIssues?.length ? (
                      <ul className="list-disc space-y-1 pl-4 text-[11px]">
                        {listing.aiAnalysis.chronicIssues.map((issue, i) => (
                          <li key={i}>{issue}</li>
                        ))}
                      </ul>
                    ) : (
                      <span style={{ color: "var(--text-muted)" }}>—</span>
                    )}
                  </td>
                ))}
              </tr>

              <tr>
                <th
                  scope="row"
                  className="px-4 py-3 font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Değerlendirme
                </th>
                {compared.map(({ listing }) => (
                  <td
                    key={listing.id}
                    className="px-4 py-3 align-top"
                    style={{ ...cellBorder, color: "var(--text-secondary)" }}
                  >
                    {listing.aiAnalysis ? (
                      <div className="space-y-1.5 text-[11px]">
                        <p>{listing.aiAnalysis.descriptionRiskSummary}</p>
                        <p className="font-semibold" style={{ color: "var(--text-primary)" }}>
                          {listing.aiAnalysis.verdict}
                        </p>
                      </div>
                    ) : (
                      <span style={{ color: "var(--text-muted)" }}>Rapor oluşturulmadı</span>
                    )}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
