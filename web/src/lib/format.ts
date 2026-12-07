import type { ListingDTO } from "./types";

export function formatPriceTry(price: number | null | undefined): string {
  if (typeof price !== "number" || !Number.isFinite(price)) return "—";
  return `${price.toLocaleString("tr-TR")} TL`;
}

export function formatKm(km: number | null | undefined): string {
  if (typeof km !== "number" || !Number.isFinite(km)) return "—";
  return `${km.toLocaleString("tr-TR")} km`;
}

export function formatBoyaShort(listing: ListingDTO): string {
  if (listing.paintedCount !== null || listing.replacedCount !== null) {
    const p = listing.paintedCount ?? 0;
    const r = listing.replacedCount ?? 0;
    if (p === 0 && r === 0) return "Boyasız · Değişensiz";
    const parts: string[] = [];
    if (p > 0) parts.push(`${p} Boyalı`);
    if (r > 0) parts.push(`${r} Değişen`);
    return parts.join(", ");
  }
  if (!listing.boyaDegisen) return "Detay bekleniyor";
  if (typeof listing.boyaDegisen === "string") return listing.boyaDegisen;
  return listing.boyaDegisen.summary || listing.boyaDegisen.rawText || "Kayıtlı";
}

export function getScoreColorClasses(score: number): string {
  if (score >= 72) return "oto-badge-good";
  if (score >= 48) return "oto-badge-warn";
  return "oto-badge-bad";
}

export function getRiskColorClasses(riskScore: number | null | undefined): string {
  if (typeof riskScore !== "number") return "oto-badge-neutral";
  if (riskScore <= 3) return "oto-badge-good";
  if (riskScore <= 6) return "oto-badge-warn";
  return "oto-badge-bad";
}
