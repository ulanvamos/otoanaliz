# OtoAnaliz

Lokal bilgisayarda çalışan, arka planda **Camoufox** anti-detect sanal tarayıcı ile 2 aşamalı veri toplayan ve **Google Gemini API** destekli araç karşılaştırma arayüzü sunan uygulama.

## Mimari (2 Servis, Tek Veritabanı)

- **`/web` (Next.js App Router, TypeScript, Tailwind CSS, Prisma + SQLite):**
  - İlan verileri, `PriceHistory` fiyat değişim geçmişi, `ScanJob` tarama kuyruğu ve `aiAnalysis` sonuçları SQLite (`web/prisma/dev.db`) üzerinde tutulur.
  - Arka plan worker servisinden gelen verileri alır, Gemini API ile araç risk/bakım analizi üretir ve karşılaştırma arayüzünü sunar.
- **`/worker` (Python 3.11+, FastAPI, Camoufox Playwright Async API):**
  - **Aşama 1 (`POST /scan-list`):** Arama sonuç sayfalarını 3–6 sn rastgele bekleme ve kaydırma ile tarar, temel ilan verilerini `/web` ingest endpoint'ine gönderir.
  - **Aşama 2 (`POST /scan-details`):** Seçili ilan detay sayfalarını 7–14 sn rastgele bekleme ile tarar (`boya_degisen`, `tramer`, `yakit`, `vites`, `motor`, `aciklama`) ve `/web` detay endpoint'ine gönderir.
  - Kalıcı tarayıcı profili (`browser_profile/`), harici CSS seçici konfigürasyonu (`selectors.json`) ve CAPTCHA/Cloudflare duraklatma (`PAUSED_CAPTCHA`) korumaları içerir.

## Klasör Yapısı

```text
otoanaliz/
├── web/
│   ├── prisma/
│   │   └── schema.prisma
│   ├── src/
│   │   ├── app/
│   │   │   ├── api/
│   │   │   │   ├── health/route.ts
│   │   │   │   ├── jobs/route.ts
│   │   │   │   ├── jobs/[id]/route.ts
│   │   │   │   └── listings/
│   │   │   │       ├── route.ts
│   │   │   │       ├── ingest/route.ts
│   │   │   │       └── [id]/
│   │   │   │           ├── route.ts
│   │   │   │           └── details/route.ts
│   │   │   ├── globals.css
│   │   │   ├── layout.tsx
│   │   │   └── page.tsx
│   │   └── lib/
│   │       ├── prisma.ts
│   │       ├── scoring.ts
│   │       ├── types.ts
│   │       └── worker-client.ts
│   ├── .env.example
│   ├── next.config.ts
│   ├── package.json
│   └── tsconfig.json
└── worker/
    ├── app/
    │   ├── __init__.py
    │   ├── browser_manager.py
    │   ├── callback_client.py
    │   ├── config.py
    │   ├── job_manager.py
    │   ├── main.py
    │   ├── models.py
    │   ├── parsers.py
    │   ├── scraper.py
    │   └── selectors.py
    ├── tests/
    │   └── test_worker.py
    ├── .env.example
    ├── requirements.txt
    ├── run.py
    └── selectors.json
```

## Kurulum (Adım 1 — Web & Veritabanı)

```bash
cd web
cp .env.example .env
npm install
npx prisma generate
npx prisma db push
npm run dev
```

> Not: Windows PowerShell script politikası kısıtlıysa `npm.cmd` / `npx.cmd` kullanın.

## Kurulum (Adım 2 — Camoufox Worker)

```bash
cd worker
cp .env.example .env
uv venv --python 3.12 .venv
uv pip install --python .venv/Scripts/python.exe -r requirements.txt
.venv/Scripts/python.exe -m camoufox fetch
.venv/Scripts/python.exe run.py
```

Testleri çalıştırmak için:

```bash
cd worker
.venv/Scripts/python.exe -m pytest -v
```

## İki Servisle Lokal Başlatma

1. **Web Uygulaması (`/web` — Port 3000):**
   `web/.env` dosyasına `GEMINI_API_KEY` değerini girin (`GEMINI_MODEL="gemini-4-hydrogen"`).
   ```bash
   cd web
   npm run dev
   ```
2. **Camoufox Worker (`/worker` — Port 8001):**
   ```bash
   cd worker
   .venv/Scripts/python.exe run.py
   ```
3. Tarayıcıdan `http://127.0.0.1:3000` adresini açın. İsterseniz **"Demo İlan Ekle"** ile örnek veriler üzerinden Fırsat Skoru slider'larını ve Karşılaştırma Matrisini hemen test edebilirsiniz.

## Teslimat Yol Haritası

1. **Adım 1 (Tamamlandı):** Proje klasör yapısı (`/web` ve `/worker`), Prisma SQLite şeması ve temel Next.js API rotaları.
2. **Adım 2 (Tamamlandı):** Python FastAPI + Camoufox 2 aşamalı arka plan tarayıcı servisi ve `selectors.json` seçici motoru.
3. **Adım 3 (Tamamlandı):** Gemini API (`gemini-4-hydrogen`) analiz katmanı, Fırsat Skoru slider'ları ve yan yana karşılaştırma matrisi arayüzü.
