"use client";

import { useMemo, useState } from "react";
import {
  ArrowUpDown,
  Award,
  Banknote,
  Car,
  Columns3,
  Eye,
  Loader2,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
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

export interface ScoredListing {
  listing: ListingDTO;
  score: number;
}

type SortKey = "score" | "price" | "km" | "year" | "aiRiskScore" | "lastSeenAt";

interface ListingsTableProps {
  scoredListings: ScoredListing[];
  selectedIds: string[];
  isRunningDetailOrAi: boolean;
  onToggleSelect: (id: string) => void;
  onSelectAllFiltered: (ids: string[]) => void;
  onClearSelection: () => void;
  onAnalyzeQuick: () => Promise<void>;
  onAnalyzeDetailed: () => Promise<void>;
  onFetchDetailsOnly: () => Promise<void>;
  onDeleteSelected: () => Promise<void>;
  onOpenDrawer: (id: string) => void;
  onGoToCompare: () => void;
}

const DETAIL_META: Record<string, { label: string; dotColor: string }> = {
  PENDING: { label: "Detay bekliyor", dotColor: "var(--text-muted)" },
  QUEUED: { label: "Kuyrukta", dotColor: "var(--warn-fg)" },
  FETCHED: { label: "Detay hazır", dotColor: "var(--good-fg)" },
  FAILED: { label: "Detay hatası", dotColor: "var(--bad-fg)" },
};

const AI_META: Record<string, { label: string; cls: string }> = {
  NONE: { label: "Rapor yok", cls: "oto-badge-neutral" },
  PENDING: { label: "Hazırlanıyor", cls: "oto-badge-warn" },
  COMPLETED: { label: "Rapor hazır", cls: "oto-badge-good" },
  FAILED: { label: "Rapor hatası", cls: "oto-badge-bad" },
};

export function ListingsTable({
  scoredListings,
  selectedIds,
  isRunningDetailOrAi,
  onToggleSelect,
  onSelectAllFiltered,
  onClearSelection,
  onAnalyzeQuick,
  onAnalyzeDetailed,
  onFetchDetailsOnly,
  onDeleteSelected,
  onOpenDrawer,
  onGoToCompare,
}: ListingsTableProps) {
  const [search, setSearch] = useState("");
  const [detailFilter, setDetailFilter] = useState("ALL");
  const [aiFilter, setAiFilter] = useState("ALL");
  const [sortBy, setSortBy] = useState<SortKey>("score");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const kpis = useMemo(() => {
    const total = scoredListings.length;
    if (total === 0) {
      return { total: 0, avgPrice: null as number | null, priceDrops: 0, topScore: null as number | null };
    }
    const avgPrice = Math.round(
      scoredListings.reduce((acc, item) => acc + item.listing.price, 0) / total
    );
    const priceDrops = scoredListings.filter(
      (item) => (item.listing.latestPriceDelta ?? 0) < 0
    ).length;
    const topScore = Math.max(...scoredListings.map((item) => item.score));
    return { total, avgPrice, priceDrops, topScore };
  }, [scoredListings]);

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("tr-TR");
    const list = scoredListings.filter(({ listing }) => {
      if (detailFilter !== "ALL" && listing.detailStatus !== detailFilter) return false;
      if (aiFilter !== "ALL" && listing.aiStatus !== aiFilter) return false;
      if (!q) return true;
      const haystack = [
        listing.title,
        listing.location ?? "",
        listing.brand ?? "",
        listing.model ?? "",
        listing.motor ?? "",
      ]
        .join(" ")
        .toLocaleLowerCase("tr-TR");
      return haystack.includes(q);
    });

    const mult = sortDir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      switch (sortBy) {
        case "score":
          return (a.score - b.score) * mult;
        case "price":
          return (a.listing.price - b.listing.price) * mult;
        case "km":
          return (
            ((a.listing.km ?? Number.MAX_SAFE_INTEGER) -
              (b.listing.km ?? Number.MAX_SAFE_INTEGER)) *
            mult
          );
        case "year":
          return ((a.listing.year ?? 0) - (b.listing.year ?? 0)) * mult;
        case "aiRiskScore":
          return ((a.listing.aiRiskScore ?? 99) - (b.listing.aiRiskScore ?? 99)) * mult;
        case "lastSeenAt":
        default:
          return (
            (new Date(a.listing.lastSeenAt).getTime() -
              new Date(b.listing.lastSeenAt).getTime()) *
            mult
          );
      }
    });
  }, [scoredListings, search, detailFilter, aiFilter, sortBy, sortDir]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allFilteredSelected =
    filtered.length > 0 && filtered.every((item) => selectedSet.has(item.listing.id));

  function handleSortChange(nextKey: SortKey) {
    if (sortBy === nextKey) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(nextKey);
      setSortDir(
        nextKey === "price" || nextKey === "km" || nextKey === "aiRiskScore"
          ? "asc"
          : "desc"
      );
    }
  }

  return (
    <div className="space-y-4">
      {/* Özet KPI şeridi */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        <div className="oto-surface flex items-center justify-between px-4 py-3.5">
          <div>
            <p className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>
              Toplam İlan
            </p>
            <p
              className="font-num mt-1 text-2xl font-bold"
              style={{ color: "var(--text-primary)" }}
            >
              {kpis.total}
            </p>
          </div>
          <span
            className="flex h-10 w-10 items-center justify-center rounded-xl"
            style={{ backgroundColor: "var(--bg-subtle)", color: "var(--text-secondary)" }}
          >
            <Car className="h-5 w-5" />
          </span>
        </div>

        <div className="oto-surface flex items-center justify-between px-4 py-3.5">
          <div>
            <p className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>
              Ortalama Fiyat
            </p>
            <p
              className="font-num mt-1 text-2xl font-bold"
              style={{ color: "var(--text-primary)" }}
            >
              {kpis.avgPrice !== null ? formatPriceTry(kpis.avgPrice) : "—"}
            </p>
          </div>
          <span
            className="flex h-10 w-10 items-center justify-center rounded-xl"
            style={{ backgroundColor: "var(--brand-soft)", color: "var(--brand)" }}
          >
            <Banknote className="h-5 w-5" />
          </span>
        </div>

        <div className="oto-surface flex items-center justify-between px-4 py-3.5">
          <div>
            <p className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>
              Fiyatı Düşenler
            </p>
            <p
              className="font-num mt-1 text-2xl font-bold"
              style={{ color: kpis.priceDrops > 0 ? "var(--good-fg)" : "var(--text-primary)" }}
            >
              {kpis.priceDrops}
            </p>
          </div>
          <span
            className="flex h-10 w-10 items-center justify-center rounded-xl"
            style={{ backgroundColor: "var(--good-bg)", color: "var(--good-fg)" }}
          >
            <TrendingDown className="h-5 w-5" />
          </span>
        </div>

        <div className="oto-surface flex items-center justify-between px-4 py-3.5">
          <div>
            <p className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>
              En Yüksek Fırsat
            </p>
            <p
              className="font-num mt-1 text-2xl font-bold"
              style={{ color: "var(--brand)" }}
            >
              {kpis.topScore !== null ? `${kpis.topScore}/100` : "—"}
            </p>
          </div>
          <span
            className="flex h-10 w-10 items-center justify-center rounded-xl"
            style={{ backgroundColor: "var(--brand-soft)", color: "var(--brand)" }}
          >
            <Award className="h-5 w-5" />
          </span>
        </div>
      </div>

      {/* Ana ilan tablosu */}
      <section className="oto-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[230px] flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
              style={{ color: "var(--text-muted)" }}
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Model, başlık, il/ilçe veya motor ara..."
              aria-label="İlanlarda ara"
              className="oto-input w-full py-2 pl-9 pr-3 text-xs sm:text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={detailFilter}
              onChange={(e) => setDetailFilter(e.target.value)}
              aria-label="Detay durumuna göre filtrele"
              className="oto-input px-3 py-2 text-xs"
            >
              <option value="ALL">Tüm detaylar</option>
              <option value="FETCHED">Detay hazır</option>
              <option value="PENDING">Detay bekliyor</option>
              <option value="QUEUED">Kuyrukta</option>
              <option value="FAILED">Hatalı</option>
            </select>

            <select
              value={aiFilter}
              onChange={(e) => setAiFilter(e.target.value)}
              aria-label="Rapor durumuna göre filtrele"
              className="oto-input px-3 py-2 text-xs"
            >
              <option value="ALL">Tüm raporlar</option>
              <option value="COMPLETED">Rapor hazır</option>
              <option value="NONE">Rapor yok</option>
              <option value="FAILED">Rapor hatası</option>
            </select>

            <div className="flex items-center gap-1.5 text-xs">
              <ArrowUpDown className="h-3.5 w-3.5" style={{ color: "var(--text-muted)" }} />
              <select
                value={sortBy}
                onChange={(e) => handleSortChange(e.target.value as SortKey)}
                aria-label="Sıralama ölçütü"
                className="oto-input px-3 py-2 text-xs"
              >
                <option value="score">Fırsat puanı</option>
                <option value="price">Fiyat</option>
                <option value="km">Kilometre</option>
                <option value="year">Model yılı</option>
                <option value="aiRiskScore">Risk puanı</option>
                <option value="lastSeenAt">Son görülme</option>
              </select>
              <button
                type="button"
                onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
                className="oto-btn-secondary px-2.5 py-2 text-xs"
              >
                {sortDir === "asc" ? "Artan" : "Azalan"}
              </button>
            </div>
          </div>
        </div>

        {/* Erişilebilir Tablo */}
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="listings-table-caption"
          className="oto-table-wrapper mt-4"
        >
          <table className="oto-table oto-table--stackable text-left text-sm">
            <caption id="listings-table-caption" className="sr-only">
              OtoAnaliz toplanan araç ilanları listesi ve fırsat puanları
            </caption>
            <thead
              className="text-xs font-semibold uppercase tracking-wider"
              style={{
                color: "var(--text-muted)",
                borderBottom: "1px solid var(--border-subtle)",
              }}
            >
              <tr>
                <th scope="col" className="w-10 px-3 py-3">
                  <input
                    type="checkbox"
                    aria-label="Görünen tüm ilanları seç"
                    checked={allFilteredSelected}
                    onChange={() =>
                      allFilteredSelected
                        ? onClearSelection()
                        : onSelectAllFiltered(filtered.map((item) => item.listing.id))
                    }
                    className="h-4 w-4 cursor-pointer"
                  />
                </th>
                <th scope="col" className="px-3 py-3">
                  Araç ({filtered.length})
                </th>
                <th scope="col" className="px-3 py-3">
                  Fırsat
                </th>
                <th scope="col" className="px-3 py-3">
                  Fiyat
                </th>
                <th scope="col" className="px-3 py-3">
                  Boya / Tramer
                </th>
                <th scope="col" className="px-3 py-3">
                  Risk
                </th>
                <th scope="col" className="px-3 py-3">
                  Durum
                </th>
                <th scope="col" className="px-3 py-3 text-right">
                  İncele
                </th>
              </tr>
            </thead>

            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-12 text-center text-sm"
                    style={{ color: "var(--text-muted)" }}
                  >
                    Henüz görüntülenecek ilan yok. Yukarıdan bir arama linki taratabilir veya{" "}
                    <strong style={{ color: "var(--text-primary)" }}>Örnek Veri</strong>{" "}
                    ekleyebilirsiniz.
                  </td>
                </tr>
              ) : (
                filtered.map(({ listing, score }) => {
                  const isSelected = selectedSet.has(listing.id);
                  const detailMeta = DETAIL_META[listing.detailStatus] ?? DETAIL_META.PENDING;
                  const aiMeta = AI_META[listing.aiStatus] ?? AI_META.NONE;

                  return (
                    <tr
                      key={listing.id}
                      style={{
                        borderBottom: "1px solid var(--border-subtle)",
                        backgroundColor: isSelected ? "var(--bg-subtle)" : undefined,
                      }}
                    >
                      <td className="px-3 py-3 align-middle" data-label="Seç">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => onToggleSelect(listing.id)}
                          aria-label={`${listing.title} ilanını seç`}
                          className="h-4 w-4 cursor-pointer"
                        />
                      </td>

                      <th scope="row" className="min-w-[260px] max-w-[360px] px-3 py-3 font-medium">
                        <button
                          type="button"
                          onClick={() => onOpenDrawer(listing.id)}
                          className="flex w-full items-center gap-3 text-left group"
                        >
                          {listing.thumbnailUrl ? (
                            <img
                              src={listing.thumbnailUrl}
                              alt=""
                              className="h-12 w-16 shrink-0 rounded-lg object-cover"
                              style={{ border: "1px solid var(--border-subtle)" }}
                            />
                          ) : (
                            <div
                              className="flex h-12 w-16 shrink-0 items-center justify-center rounded-lg"
                              style={{
                                backgroundColor: "var(--bg-subtle)",
                                border: "1px solid var(--border-subtle)",
                                color: "var(--text-muted)",
                              }}
                            >
                              <Car className="h-5 w-5" />
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <p
                              className="line-clamp-1 text-[15px] font-semibold group-hover:underline"
                              style={{ color: "var(--text-primary)" }}
                            >
                              {listing.title}
                            </p>
                            <p
                              className="tabular-nums mt-0.5 truncate text-[13px] font-normal"
                              style={{ color: "var(--text-secondary)" }}
                            >
                              {[
                                listing.year ? `${listing.year}` : null,
                                listing.km !== null ? formatKm(listing.km) : null,
                                listing.location,
                              ]
                                .filter(Boolean)
                                .join(" · ") || listing.sourceSite}
                            </p>
                            {(listing.motor || listing.yakit || listing.vites) && (
                              <p
                                className="mt-0.5 truncate text-xs font-normal"
                                style={{ color: "var(--text-muted)" }}
                              >
                                {[listing.motor, listing.yakit, listing.vites]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            )}
                          </div>
                        </button>
                      </th>

                      <td className="px-3 py-3.5 align-middle" data-label="Fırsat">
                        <span
                          className={`font-num inline-flex items-center rounded-lg px-2.5 py-1 text-sm font-bold ${getScoreColorClasses(
                            score
                          )}`}
                        >
                          {score}
                        </span>
                      </td>

                      <td
                        className="font-num whitespace-nowrap px-3 py-3.5 align-middle"
                        data-label="Fiyat"
                      >
                        <p
                          className="text-[15px] font-bold"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {formatPriceTry(listing.price)}
                        </p>
                        {listing.latestPriceDelta !== null && listing.latestPriceDelta !== 0 && (
                          <span
                            className="mt-0.5 inline-flex items-center gap-0.5 text-xs font-semibold"
                            style={{
                              color:
                                listing.latestPriceDelta < 0
                                  ? "var(--good-fg)"
                                  : "var(--bad-fg)",
                            }}
                          >
                            {listing.latestPriceDelta < 0 ? (
                              <TrendingDown className="h-3.5 w-3.5" />
                            ) : (
                              <TrendingUp className="h-3.5 w-3.5" />
                            )}
                            {listing.latestPriceDelta > 0 ? "+" : ""}
                            {listing.latestPriceDelta.toLocaleString("tr-TR")} TL
                          </span>
                        )}
                      </td>

                      <td className="px-3 py-3.5 align-middle" data-label="Boya / Tramer">
                        <p className="text-[13px] font-medium" style={{ color: "var(--text-primary)" }}>
                          {formatBoyaShort(listing)}
                        </p>
                        <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                          Tramer: {listing.tramer ?? "—"}
                        </p>
                      </td>

                      <td className="px-3 py-3.5 align-middle" data-label="Risk">
                        {typeof listing.aiRiskScore === "number" ? (
                          <span
                            className={`font-num inline-flex rounded-lg px-2.5 py-0.5 text-[13px] font-semibold ${getRiskColorClasses(
                              listing.aiRiskScore
                            )}`}
                          >
                            {listing.aiRiskScore}/10
                          </span>
                        ) : (
                          <span style={{ color: "var(--text-muted)" }}>—</span>
                        )}
                      </td>

                      <td className="px-3 py-3.5 align-middle" data-label="Durum">
                        <div className="flex flex-col gap-1">
                          <span
                            className="inline-flex items-center gap-1.5 text-xs"
                            style={{ color: "var(--text-secondary)" }}
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: detailMeta.dotColor }}
                            />
                            {detailMeta.label}
                          </span>
                          <span
                            className={`inline-flex w-fit rounded-md px-2 py-0.5 text-[11px] font-medium ${aiMeta.cls}`}
                          >
                            {aiMeta.label}
                          </span>
                        </div>
                      </td>

                      <td className="px-3 py-3.5 text-right align-middle" data-label="İncele">
                        <button
                          type="button"
                          onClick={() => onOpenDrawer(listing.id)}
                          className="oto-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px]"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Aç
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Yüzen alt seçim çubuğu */}
      {selectedIds.length > 0 && (
        <div
          className="fixed bottom-5 left-1/2 z-40 flex w-[calc(100%-2rem)] max-w-4xl -translate-x-1/2 flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3"
          style={{
            backgroundColor: "var(--bg-surface)",
            border: "1px solid var(--border-strong)",
            boxShadow: "var(--shadow-float)",
          }}
        >
          <div className="flex items-center gap-2 text-sm">
            <span
              className="font-num rounded-lg px-2.5 py-1 font-bold"
              style={{
                backgroundColor: "var(--brand-soft)",
                color: "var(--brand)",
              }}
            >
              {selectedIds.length} seçili
            </span>
            <button
              type="button"
              onClick={onClearSelection}
              aria-label="Seçimi temizle"
              className="oto-btn-ghost p-1.5"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={selectedIds.length < 2}
              onClick={onGoToCompare}
              className="oto-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px]"
            >
              <Columns3 className="h-4 w-4" />
              Karşılaştır ({Math.min(selectedIds.length, 5)}/5)
            </button>

            <button
              type="button"
              disabled={isRunningDetailOrAi}
              onClick={onAnalyzeQuick}
              className="oto-btn-dark inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px]"
            >
              {isRunningDetailOrAi && <Loader2 className="h-4 w-4 animate-spin" />}
              Hızlı İnceleme
            </button>

            <button
              type="button"
              disabled={isRunningDetailOrAi}
              onClick={onAnalyzeDetailed}
              className="oto-btn-secondary px-3.5 py-2 text-[13px]"
            >
              Detaylı Rapor
            </button>

            <button
              type="button"
              disabled={isRunningDetailOrAi}
              onClick={onFetchDetailsOnly}
              className="oto-btn-secondary px-3.5 py-2 text-[13px]"
            >
              Detayları Çek
            </button>

            <button
              type="button"
              onClick={onDeleteSelected}
              aria-label="Seçili ilanları sil"
              className="oto-btn-ghost inline-flex items-center gap-1 px-3 py-2 text-[13px]"
              style={{ color: "var(--bad-fg)" }}
            >
              <Trash2 className="h-4 w-4" />
              Sil
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
