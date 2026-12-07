import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import type { AiAnalysisResult, ListingDTO } from "./types";

const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";

export type AnalysisMode = "quick" | "detailed";

export class GeminiConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GeminiConfigError";
  }
}

export function resolveGeminiModel(): string {
  const configured = (process.env.GEMINI_MODEL ?? "").trim();
  if (!configured) return DEFAULT_GEMINI_MODEL;
  // Kullanımdan kaldırılmış eski sürümler yerine güncel modeli kullan
  if (/^gemini-(1|2)\./i.test(configured)) {
    return DEFAULT_GEMINI_MODEL;
  }
  return configured;
}

const aiAnalysisPayloadSchema = z.object({
  chronicIssues: z.array(z.string().trim().min(1)).default([]),
  riskScore: z.coerce.number().int().min(1).max(10),
  upcomingMaintenanceCostTry: z.coerce.number().int().nonnegative(),
  upcomingMaintenanceNotes: z.string().trim().min(1),
  realFuelConsumption: z.string().trim().min(1),
  descriptionRiskSummary: z.string().trim().min(1),
  redFlags: z.array(z.string().trim().min(1)).default([]),
  positiveHighlights: z.array(z.string().trim().min(1)).default([]),
  verdict: z.string().trim().min(1),
});

const AI_ANALYSIS_SCHEMA = {
  type: "object",
  properties: {
    chronicIssues: {
      type: "array",
      items: { type: "string" },
      description: "Bu motor/şanzıman/kasa kombinasyonunda bilinen kronik sorunlar.",
    },
    riskScore: {
      type: "integer",
      minimum: 1,
      maximum: 10,
      description: "1 (çok düşük risk) ile 10 (çok yüksek risk) arası toplam risk puanı.",
    },
    upcomingMaintenanceCostTry: {
      type: "integer",
      minimum: 0,
      description: "Yaklaşan ağır bakım (triger, şanzıman yağı, kavrama, disk/balata vb.) tahmini TL maliyeti.",
    },
    upcomingMaintenanceNotes: {
      type: "string",
      description: "Kilometre ve yaşa göre beklenen yaklaşan bakımların kısa açıklaması.",
    },
    realFuelConsumption: {
      type: "string",
      description: "Şehir içi / şehir dışı gerçek kullanıcı yakıt tüketimi tahmini (L/100 km).",
    },
    descriptionRiskSummary: {
      type: "string",
      description: "Satıcı açıklaması, boya/değişen ve tramer bilgilerine göre risk özeti.",
    },
    redFlags: {
      type: "array",
      items: { type: "string" },
      description: "Dikkat edilmesi gereken şüpheli ifadeler veya eksik bilgiler.",
    },
    positiveHighlights: {
      type: "array",
      items: { type: "string" },
      description: "İlanın öne çıkan olumlu yönleri.",
    },
    verdict: {
      type: "string",
      description: "Kısa alım tavsiyesi ve ekspertiz önerisi.",
    },
  },
  required: [
    "chronicIssues",
    "riskScore",
    "upcomingMaintenanceCostTry",
    "upcomingMaintenanceNotes",
    "realFuelConsumption",
    "descriptionRiskSummary",
    "redFlags",
    "positiveHighlights",
    "verdict",
  ],
};

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("```")) {
    return trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  }
  return trimmed;
}

export function parseAndValidateAiAnalysis(
  rawText: string,
  modelUsed: string
): AiAnalysisResult {
  const cleaned = stripCodeFences(rawText);
  const parsedJson = JSON.parse(cleaned) as unknown;
  const validated = aiAnalysisPayloadSchema.parse(parsedJson);

  return {
    ...validated,
    modelUsed,
    analyzedAt: new Date().toISOString(),
  };
}

function formatBoyaSummary(listing: ListingDTO): string {
  if (!listing.boyaDegisen) return "Bilinmiyor";
  if (typeof listing.boyaDegisen === "string") return listing.boyaDegisen;
  return (
    listing.boyaDegisen.summary ||
    listing.boyaDegisen.rawText ||
    JSON.stringify(listing.boyaDegisen)
  );
}

function buildAnalysisPrompt(listing: ListingDTO, mode: AnalysisMode): string {
  const priceDeltaText =
    listing.latestPriceDelta !== null
      ? `${listing.latestPriceDelta > 0 ? "+" : ""}${listing.latestPriceDelta.toLocaleString("tr-TR")} TL`
      : "Fiyat değişimi yok";

  const modeInstruction =
    mode === "quick"
      ? [
          "MOD: KABATASLAK (HIZLI ÖN ELEME). Çok kısa ve öz ol:",
          "- chronicIssues: en kritik 2-3 kısa madde.",
          "- upcomingMaintenanceNotes & descriptionRiskSummary: en fazla 1-2 cümle.",
          "- verdict: tek cümlelik net ön eleme kararı.",
          "- Detay veya açıklama metni henüz çekilmediyse başlık/yıl/km/fiyat üzerinden kabataslak tahmin yap ve eksik veriyi kısaca belirt.",
        ].join("\n")
      : "MOD: DETAYLI ANALİZ. Tüm kronik riskleri, yaklaşan ağır bakımları ve açıklama satır aralarını kapsamlı analiz et.";

  return [
    "Aşağıdaki ikinci el araç ilanını Türkiye piyasası, mekanik güvenilirlik ve satıcı açıklaması açısından analiz et.",
    modeInstruction,
    "",
    `Başlık: ${listing.title}`,
    `Marka / Model: ${listing.brand ?? "-"} ${listing.model ?? ""}`.trim(),
    `Yıl: ${listing.year ?? "Bilinmiyor"}`,
    `Kilometre: ${listing.km !== null ? `${listing.km.toLocaleString("tr-TR")} km` : "Bilinmiyor"}`,
    `Fiyat: ${listing.price.toLocaleString("tr-TR")} ${listing.currency} (Son değişim: ${priceDeltaText})`,
    `Konum: ${listing.location ?? "Bilinmiyor"}`,
    `Yakıt: ${listing.yakit ?? "Bilinmiyor"}`,
    `Vites: ${listing.vites ?? "Bilinmiyor"}`,
    `Motor: ${listing.motor ?? "Bilinmiyor"}`,
    `Boya / Değişen: ${formatBoyaSummary(listing)} (Boyalı: ${listing.paintedCount ?? "?"}, Değişen: ${listing.replacedCount ?? "?"})`,
    `Tramer: ${listing.tramer ?? "Bilinmiyor"}${listing.tramerAmount !== null ? ` (${listing.tramerAmount.toLocaleString("tr-TR")} TL)` : ""}`,
    `Satıcı Açıklaması: ${listing.aciklama ? listing.aciklama.slice(0, mode === "quick" ? 1200 : 3500) : "Açıklama metni çekilmedi."}`,
    "",
    "Yanıtını yalnızca istenen JSON şemasına uygun Türkçe metin ve gerçekçi TL maliyetleriyle üret.",
  ].join("\n");
}

const FALLBACK_MODELS = ["gemini-3.5-flash-lite", "gemini-4-argon"];

function isTransientAvailabilityError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /(?:503|429|high demand|UNAVAILABLE|RESOURCE_EXHAUSTED|overloaded)/i.test(
    message
  );
}

export async function analyzeListingWithGemini(
  listing: ListingDTO,
  mode: AnalysisMode = "quick"
): Promise<AiAnalysisResult> {
  const apiKey = (process.env.GEMINI_API_KEY ?? "").trim();
  if (!apiKey) {
    throw new GeminiConfigError(
      "GEMINI_API_KEY tanımlı değil. Lütfen web/.env dosyasına geçerli bir Google Gemini API anahtarı ekleyin."
    );
  }

  const primary = resolveGeminiModel();
  const candidates =
    mode === "quick"
      ? Array.from(new Set(["gemini-3.5-flash-lite", primary, "gemini-4-argon"]))
      : Array.from(new Set([primary, ...FALLBACK_MODELS]));
  const client = new GoogleGenAI({ apiKey });
  const prompt = buildAnalysisPrompt(listing, mode);

  let lastError: unknown = null;

  for (let i = 0; i < candidates.length; i += 1) {
    const model = candidates[i];
    try {
      const interaction = await client.interactions.create({
        model,
        system_instruction:
          "Sen Türkiye ikinci el otomobil piyasasında uzman, tarafsız bir kıdemli mekanik ve ekspertiz danışmanısın. Verilen araç ilanı için kronik sorunları, yaklaşan ağır bakım maliyetini (TL), gerçek yakıt tüketimini ve açıklama risklerini abartısız, somut verilerle JSON olarak üret.",
        input: prompt,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: AI_ANALYSIS_SCHEMA,
        },
      });

      const outputText = interaction.output_text;
      if (!outputText) {
        throw new Error("Gemini API boş yanıt döndürdü.");
      }

      return parseAndValidateAiAnalysis(outputText, model);
    } catch (err) {
      lastError = err;
      const hasMore = i < candidates.length - 1;
      if (hasMore && isTransientAvailabilityError(err)) {
        await new Promise((resolve) => setTimeout(resolve, 400));
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Gemini API analizi başarısız oldu.");
}
