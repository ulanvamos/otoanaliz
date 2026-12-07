import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { AiAnalysisResult } from "@/lib/types";

export const dynamic = "force-dynamic";

interface SeedVehicle {
  externalId: string;
  url: string;
  sourceSite: string;
  title: string;
  price: number;
  previousPrice?: number;
  year: number;
  km: number;
  location: string;
  brand: string;
  model: string;
  boyaDegisen: string;
  paintedCount: number;
  replacedCount: number;
  tramer: string;
  tramerAmount: number;
  yakit: string;
  vites: string;
  motor: string;
  aciklama: string;
  aiAnalysis?: AiAnalysisResult;
}

const SAMPLE_VEHICLES: SeedVehicle[] = [
  {
    externalId: "demo-golf-2021",
    url: "https://example.com/ilan/demo-vw-golf-15-etsi-style-1001",
    sourceSite: "demo.otoanaliz",
    title: "2021 Volkswagen Golf 1.5 eTSI Style DSG",
    price: 1245000,
    previousPrice: 1290000,
    year: 2021,
    km: 52000,
    location: "İstanbul / Kadıköy",
    brand: "Volkswagen",
    model: "Golf",
    boyaDegisen: JSON.stringify({
      summary: "1 Boyalı, Değişensiz",
      paintedParts: ["Sol Ön Çamurluk"],
      replacedParts: [],
      localPaintedParts: [],
    }),
    paintedCount: 1,
    replacedCount: 0,
    tramer: "6.400 TL",
    tramerAmount: 6400,
    yakit: "Hibrit / Benzin",
    vites: "Otomatik (DSG)",
    motor: "1.5 eTSI 150 HP",
    aciklama:
      "Yetkili servis bakımlı, 45 bin bakımı yeni yapıldı. Sol ön çamurluk park sürtmesinden yüzeysel boyalıdır, şase/podye/airbag hatasızdır.",
    aiAnalysis: {
      chronicIssues: [
        "DQ200 kuru kavrama DSG şehir içi yoğun trafikte kavrama aşınması",
        "48V mild-hybrid alternatör/marş jeneratörü (BSG) arıza riski",
      ],
      riskScore: 4,
      upcomingMaintenanceCostTry: 28000,
      upcomingMaintenanceNotes:
        "60.000 km bakımında buji, fren hidroliği ve ön balata değişimi yaklaşmaktadır.",
      realFuelConsumption: "Şehir içi 6.4 - 7.1 L/100 km, Uzun yol 4.9 - 5.4 L/100 km",
      descriptionRiskSummary:
        "Fiyatı 45.000 TL düşmüş, tek parça yüzeysel boya ve düşük tramer ile açıklama tutarlı görünüyor.",
      redFlags: ["48V mild-hybrid akü ve BSG geçmişi servis kaydından teyit edilmeli"],
      positiveHighlights: [
        "Düşük kilometre ve güncel fiyat indirimi",
        "Değişensiz gövde ve yetkili servis geçmişi",
      ],
      verdict: "Ekspertizde DSG mekatronik basınç ve 48V sistem kontrolü sonrası güçlü alım adayı.",
      modelUsed: "gemini-4-hydrogen",
      analyzedAt: new Date().toISOString(),
    },
  },
  {
    externalId: "demo-corolla-2022",
    url: "https://example.com/ilan/demo-toyota-corolla-18-hybrid-1002",
    sourceSite: "demo.otoanaliz",
    title: "2022 Toyota Corolla 1.8 Hybrid Dream e-CVT",
    price: 1310000,
    year: 2022,
    km: 39000,
    location: "Ankara / Çankaya",
    brand: "Toyota",
    model: "Corolla",
    boyaDegisen: JSON.stringify({
      summary: "Boyasız, Değişensiz",
      paintedParts: [],
      replacedParts: [],
      localPaintedParts: [],
    }),
    paintedCount: 0,
    replacedCount: 0,
    tramer: "Tramer Yok",
    tramerAmount: 0,
    yakit: "Hibrit / Benzin",
    vites: "Otomatik (e-CVT)",
    motor: "1.8 Hybrid 122 HP",
    aciklama:
      "İlk sahibinden, garaj aracı. Boya değişen tramer kesinlikle yoktur. Toyota Garanti On kapsamında 10 yıl motor/batarya garantisi devam ediyor.",
    aiAnalysis: {
      chronicIssues: [
        "Yüksek hızda yol/rüzgar sesi izolasyonu sınıf ortalamasının biraz altında",
        "12V yardımcı akü uzun süre parkta kalınca zayıflayabiliyor",
      ],
      riskScore: 2,
      upcomingMaintenanceCostTry: 14500,
      upcomingMaintenanceNotes:
        "40.000 km periyodik bakımı (yağ, filtreler ve hibrit sistem kontrolü) yakındır.",
      realFuelConsumption: "Şehir içi 4.3 - 4.9 L/100 km, Uzun yol 4.7 - 5.2 L/100 km",
      descriptionRiskSummary:
        "Hatasız/boyasız ve tramer kaydı olmayan, düşük kilometreli güvenli profil.",
      redFlags: [],
      positiveHighlights: [
        "e-CVT şanzıman ve 1.8 atmosferik hibrit ünite çok yüksek dayanıklılık sunar",
        "Boyasız, tramersiz ve düşük yakıt gideri",
      ],
      verdict: "Uzun vadeli sorunsuzluk ve düşük işletme maliyeti arayanlar için en düşük riskli seçenek.",
      modelUsed: "gemini-4-hydrogen",
      analyzedAt: new Date().toISOString(),
    },
  },
  {
    externalId: "demo-megane-2020",
    url: "https://example.com/ilan/demo-renault-megane-13-tce-1003",
    sourceSite: "demo.otoanaliz",
    title: "2020 Renault Megane 1.3 TCe Icon EDC",
    price: 1095000,
    previousPrice: 1125000,
    year: 2020,
    km: 88000,
    location: "İzmir / Bornova",
    brand: "Renault",
    model: "Megane",
    boyaDegisen: JSON.stringify({
      summary: "2 Boyalı, 1 Değişen",
      paintedParts: ["Sağ Ön Kapı", "Sağ Arka Çamurluk"],
      replacedParts: ["Ön Tampon / Sağ Ön Çamurluk"],
      localPaintedParts: [],
    }),
    paintedCount: 2,
    replacedCount: 1,
    tramer: "34.500 TL",
    tramerAmount: 34500,
    yakit: "Benzin",
    vites: "Otomatik (EDC)",
    motor: "1.3 TCe 140 HP",
    aciklama:
      "Performansı çok iyi, bakımları düzenli yapılmıştır. Sağ taraftan sürtme kaynaklı 1 değişen 2 boya vardır. Ağır hasar kaydı yoktur. Acil nakit ihtiyacından fiyat düştü.",
  },
  {
    externalId: "demo-civic-2021",
    url: "https://example.com/ilan/demo-honda-civic-15-vtec-eco-1004",
    sourceSite: "demo.otoanaliz",
    title: "2021 Honda Civic 1.5 i-VTEC Eco Elegance",
    price: 1280000,
    year: 2021,
    km: 64000,
    location: "Bursa / Nilüfer",
    brand: "Honda",
    model: "Civic",
    boyaDegisen: JSON.stringify({
      summary: "1 Lokal Boya, Değişensiz",
      paintedParts: [],
      replacedParts: [],
      localPaintedParts: ["Sağ Arka Çamurluk"],
    }),
    paintedCount: 1,
    replacedCount: 0,
    tramer: "3.200 TL",
    tramerAmount: 3200,
    yakit: "Benzin & LPG",
    vites: "Otomatik (CVT)",
    motor: "1.5 VTEC 182 HP",
    aciklama:
      "Fabrikasyon LPG uyumlu, bakımları zamanında yapılmış. Sadece sağ arka çamurluk ağzında lokal boya var, lastikler yeni.",
  },
];

export async function POST() {
  try {
    const now = new Date();
    const listingIds: string[] = [];

    for (const sample of SAMPLE_VEHICLES) {
      const existing = await prisma.listing.findUnique({
        where: { url: sample.url },
      });

      if (existing) {
        listingIds.push(existing.id);
        continue;
      }

      const created = await prisma.listing.create({
        data: {
          externalId: sample.externalId,
          url: sample.url,
          sourceSite: sample.sourceSite,
          title: sample.title,
          price: sample.price,
          year: sample.year,
          km: sample.km,
          location: sample.location,
          brand: sample.brand,
          model: sample.model,
          detailStatus: "FETCHED",
          detailFetchedAt: now,
          boyaDegisen: sample.boyaDegisen,
          paintedCount: sample.paintedCount,
          replacedCount: sample.replacedCount,
          tramer: sample.tramer,
          tramerAmount: sample.tramerAmount,
          yakit: sample.yakit,
          vites: sample.vites,
          motor: sample.motor,
          aciklama: sample.aciklama,
          aiStatus: sample.aiAnalysis ? "COMPLETED" : "NONE",
          aiAnalysis: sample.aiAnalysis ? JSON.stringify(sample.aiAnalysis) : null,
          aiRiskScore: sample.aiAnalysis ? sample.aiAnalysis.riskScore : null,
          aiAnalyzedAt: sample.aiAnalysis ? now : null,
        },
      });

      if (sample.previousPrice && sample.previousPrice !== sample.price) {
        const earlier = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
        await prisma.priceHistory.create({
          data: {
            listingId: created.id,
            price: sample.previousPrice,
            previousPrice: null,
            priceDelta: null,
            recordedAt: earlier,
          },
        });
        await prisma.priceHistory.create({
          data: {
            listingId: created.id,
            price: sample.price,
            previousPrice: sample.previousPrice,
            priceDelta: sample.price - sample.previousPrice,
            recordedAt: now,
          },
        });
      } else {
        await prisma.priceHistory.create({
          data: {
            listingId: created.id,
            price: sample.price,
            previousPrice: null,
            priceDelta: null,
            recordedAt: now,
          },
        });
      }

      listingIds.push(created.id);
    }

    return NextResponse.json({
      ok: true,
      seededCount: listingIds.length,
      listingIds,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Örnek veriler eklenemedi.",
      },
      { status: 500 }
    );
  }
}
