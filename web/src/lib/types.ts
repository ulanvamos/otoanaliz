import type { Listing, PriceHistory } from "@prisma/client";

export type DetailStatus = "PENDING" | "QUEUED" | "FETCHED" | "FAILED";
export type AiStatus = "NONE" | "PENDING" | "COMPLETED" | "FAILED";
export type ScanJobType = "LIST_SCAN" | "DETAIL_SCAN";
export type ScanJobStatus =
  | "QUEUED"
  | "RUNNING"
  | "PAUSED_CAPTCHA"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED";
export type ScanJobItemStatus = "QUEUED" | "RUNNING" | "COMPLETED" | "FAILED";

export interface BoyaDegisenData {
  summary?: string;
  paintedParts?: string[];
  replacedParts?: string[];
  localPaintedParts?: string[];
  rawText?: string;
}

export interface AiAnalysisResult {
  chronicIssues: string[];
  riskScore: number; // 1 (çok düşük risk) - 10 (çok yüksek risk)
  upcomingMaintenanceCostTry: number;
  upcomingMaintenanceNotes: string;
  realFuelConsumption: string;
  descriptionRiskSummary: string;
  redFlags: string[];
  positiveHighlights: string[];
  verdict: string;
  modelUsed: string;
  analyzedAt: string;
}

export interface PriceHistoryDTO {
  id: string;
  price: number;
  previousPrice: number | null;
  priceDelta: number | null;
  recordedAt: string;
}

export interface ListingDTO {
  id: string;
  externalId: string | null;
  url: string;
  sourceSite: string;
  title: string;
  price: number;
  currency: string;
  year: number | null;
  km: number | null;
  location: string | null;
  thumbnailUrl: string | null;
  brand: string | null;
  model: string | null;
  detailStatus: DetailStatus;
  detailFetchedAt: string | null;
  boyaDegisen: BoyaDegisenData | string | null;
  paintedCount: number | null;
  replacedCount: number | null;
  tramer: string | null;
  tramerAmount: number | null;
  yakit: string | null;
  vites: string | null;
  motor: string | null;
  aciklama: string | null;
  rawDetails: Record<string, unknown> | null;
  aiStatus: AiStatus;
  aiAnalysis: AiAnalysisResult | null;
  aiRiskScore: number | null;
  aiAnalyzedAt: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  updatedAt: string;
  priceHistory: PriceHistoryDTO[];
  latestPriceDelta: number | null;
}

export type ListingWithHistory = Listing & {
  priceHistory: PriceHistory[];
};

export function safeJsonParse<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function normalizeListingUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  try {
    const parsed = new URL(trimmed);
    // Takip parametrelerini temizle, anlamlı path'i koru
    for (const key of ["utm_source", "utm_medium", "utm_campaign", "ref", "fbclid", "gclid"]) {
      parsed.searchParams.delete(key);
    }
    parsed.hash = "";
    const normalized = parsed.toString();
    return normalized.endsWith("/") && parsed.pathname !== "/"
      ? normalized.slice(0, -1)
      : normalized;
  } catch {
    return trimmed;
  }
}

export function extractSourceSite(rawUrl: string): string {
  try {
    const host = new URL(rawUrl).hostname.replace(/^www\./, "").toLowerCase();
    return host || "generic";
  } catch {
    return "generic";
  }
}

function parseBoyaDegisen(raw: string | null): BoyaDegisenData | string | null {
  if (!raw) return null;
  const parsed = safeJsonParse<BoyaDegisenData>(raw);
  return parsed ?? raw;
}

export function serializeListing(row: ListingWithHistory): ListingDTO {
  const sortedHistory = [...row.priceHistory].sort(
    (a, b) => b.recordedAt.getTime() - a.recordedAt.getTime()
  );

  return {
    id: row.id,
    externalId: row.externalId,
    url: row.url,
    sourceSite: row.sourceSite,
    title: row.title,
    price: row.price,
    currency: row.currency,
    year: row.year,
    km: row.km,
    location: row.location,
    thumbnailUrl: row.thumbnailUrl,
    brand: row.brand,
    model: row.model,
    detailStatus: row.detailStatus as DetailStatus,
    detailFetchedAt: row.detailFetchedAt ? row.detailFetchedAt.toISOString() : null,
    boyaDegisen: parseBoyaDegisen(row.boyaDegisen),
    paintedCount: row.paintedCount,
    replacedCount: row.replacedCount,
    tramer: row.tramer,
    tramerAmount: row.tramerAmount,
    yakit: row.yakit,
    vites: row.vites,
    motor: row.motor,
    aciklama: row.aciklama,
    rawDetails: safeJsonParse<Record<string, unknown>>(row.rawDetails),
    aiStatus: row.aiStatus as AiStatus,
    aiAnalysis: safeJsonParse<AiAnalysisResult>(row.aiAnalysis),
    aiRiskScore: row.aiRiskScore,
    aiAnalyzedAt: row.aiAnalyzedAt ? row.aiAnalyzedAt.toISOString() : null,
    firstSeenAt: row.firstSeenAt.toISOString(),
    lastSeenAt: row.lastSeenAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    priceHistory: sortedHistory.map((h) => ({
      id: h.id,
      price: h.price,
      previousPrice: h.previousPrice,
      priceDelta: h.priceDelta,
      recordedAt: h.recordedAt.toISOString(),
    })),
    latestPriceDelta: sortedHistory[0]?.priceDelta ?? null,
  };
}
