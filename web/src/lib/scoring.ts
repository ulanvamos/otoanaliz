import type { ListingDTO } from "./types";

export interface OpportunityWeights {
  price: number; // Fiyat ağırlığı
  km: number; // Kilometre ağırlığı
  chronicRisk: number; // AI kronik risk puanı ağırlığı
  paintReplaced: number; // Boya / Değişen ağırlığı
}

export interface ScoreBounds {
  minPrice: number;
  maxPrice: number;
  minKm: number;
  maxKm: number;
}

export const DEFAULT_OPPORTUNITY_WEIGHTS: OpportunityWeights = {
  price: 35,
  km: 25,
  chronicRisk: 25,
  paintReplaced: 15,
};

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function normalizeLowerIsBetter(value: number, min: number, max: number): number {
  if (max <= min) return 1;
  return clamp01(1 - (value - min) / (max - min));
}

export function computeScoreBounds(listings: ListingDTO[]): ScoreBounds {
  const prices = listings.map((l) => l.price).filter((p) => p > 0);
  const kms = listings
    .map((l) => l.km)
    .filter((k): k is number => typeof k === "number" && k >= 0);

  return {
    minPrice: prices.length > 0 ? Math.min(...prices) : 0,
    maxPrice: prices.length > 0 ? Math.max(...prices) : 1,
    minKm: kms.length > 0 ? Math.min(...kms) : 0,
    maxKm: kms.length > 0 ? Math.max(...kms) : 1,
  };
}

/**
 * Seçili ağırlıklara göre 0-100 arası Fırsat Skoru hesaplar.
 * Yüksek skor = daha iyi fırsat (düşük fiyat, düşük KM, düşük kronik risk, az boya/değişen).
 */
export function calculateOpportunityScore(
  listing: Pick<ListingDTO, "price" | "km" | "aiRiskScore" | "paintedCount" | "replacedCount">,
  bounds: ScoreBounds,
  weights: OpportunityWeights = DEFAULT_OPPORTUNITY_WEIGHTS
): number {
  const totalWeight =
    Math.max(0, weights.price) +
    Math.max(0, weights.km) +
    Math.max(0, weights.chronicRisk) +
    Math.max(0, weights.paintReplaced);

  if (totalWeight <= 0) return 50;

  const priceScore = normalizeLowerIsBetter(listing.price, bounds.minPrice, bounds.maxPrice);

  const kmScore =
    typeof listing.km === "number"
      ? normalizeLowerIsBetter(listing.km, bounds.minKm, bounds.maxKm)
      : 0.5;

  // aiRiskScore 1 (en iyi) .. 10 (en kötü). Analiz yoksa nötr 0.5
  const riskScore =
    typeof listing.aiRiskScore === "number"
      ? clamp01(1 - (listing.aiRiskScore - 1) / 9)
      : 0.5;

  // Boya/Değişen: her boya 1 puan, her değişen 2.5 puan ceza; 10+ ceza = 0
  const hasDamageInfo =
    listing.paintedCount !== null || listing.replacedCount !== null;
  const damagePenalty =
    (listing.paintedCount ?? 0) * 1 + (listing.replacedCount ?? 0) * 2.5;
  const paintScore = hasDamageInfo ? clamp01(1 - damagePenalty / 10) : 0.5;

  const weighted =
    (priceScore * Math.max(0, weights.price) +
      kmScore * Math.max(0, weights.km) +
      riskScore * Math.max(0, weights.chronicRisk) +
      paintScore * Math.max(0, weights.paintReplaced)) /
    totalWeight;

  return Math.round(weighted * 100);
}
