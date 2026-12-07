"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, RotateCcw, SlidersHorizontal } from "lucide-react";
import {
  DEFAULT_OPPORTUNITY_WEIGHTS,
  type OpportunityWeights,
} from "@/lib/scoring";

interface OpportunitySlidersProps {
  weights: OpportunityWeights;
  onChange: (next: OpportunityWeights) => void;
}

const SLIDER_FIELDS: Array<{
  key: keyof OpportunityWeights;
  label: string;
  shortLabel: string;
  hint: string;
}> = [
  {
    key: "price",
    label: "Fiyat",
    shortLabel: "Fiyat",
    hint: "Bütçeye uygun ilanları öne alır",
  },
  {
    key: "km",
    label: "Kilometre",
    shortLabel: "KM",
    hint: "Düşük kilometreli araçlara öncelik verir",
  },
  {
    key: "chronicRisk",
    label: "Mekanik Risk",
    shortLabel: "Risk",
    hint: "Risk puanı düşük araçları öne çıkarır",
  },
  {
    key: "paintReplaced",
    label: "Kaporta / Boya",
    shortLabel: "Boya",
    hint: "Boyasız ve değişensiz gövdeyi ödüllendirir",
  },
];

export function OpportunitySliders({ weights, onChange }: OpportunitySlidersProps) {
  const [expanded, setExpanded] = useState(false);
  const total =
    weights.price + weights.km + weights.chronicRisk + weights.paintReplaced || 1;

  function sharePct(val: number): number {
    return Math.round((val / total) * 100);
  }

  return (
    <section className="oto-surface px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-sm">
          <span
            className="inline-flex items-center gap-1.5 font-semibold"
            style={{ color: "var(--text-primary)" }}
          >
            <SlidersHorizontal className="h-4 w-4" style={{ color: "var(--brand)" }} />
            Fırsat Ağırlıkları:
          </span>
          <span className="font-num text-[13px]" style={{ color: "var(--text-secondary)" }}>
            Fiyat %{sharePct(weights.price)} · KM %{sharePct(weights.km)} · Risk %
            {sharePct(weights.chronicRisk)} · Boya %{sharePct(weights.paintReplaced)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              onChange({ price: 50, km: 20, chronicRisk: 20, paintReplaced: 10 })
            }
            className="oto-btn-ghost px-2.5 py-1.5 text-[13px]"
          >
            Fiyat odaklı
          </button>
          <button
            type="button"
            onClick={() => onChange(DEFAULT_OPPORTUNITY_WEIGHTS)}
            className="oto-btn-ghost px-2.5 py-1.5 text-[13px]"
          >
            Dengeli
          </button>
          <button
            type="button"
            onClick={() =>
              onChange({ price: 15, km: 25, chronicRisk: 35, paintReplaced: 25 })
            }
            className="oto-btn-ghost px-2.5 py-1.5 text-[13px]"
          >
            Düşük risk
          </button>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="oto-btn-secondary ml-1 inline-flex items-center gap-1 px-3 py-1.5 text-[13px]"
          >
            {expanded ? (
              <>
                Gizle
                <ChevronUp className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                Ayarla
                <ChevronDown className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        </div>
      </div>

      {expanded && (
        <div
          className="mt-3 grid gap-3 pt-3 sm:grid-cols-2 lg:grid-cols-4"
          style={{ borderTop: "1px solid var(--border-subtle)" }}
        >
          {SLIDER_FIELDS.map((field) => {
            const raw = weights[field.key];
            return (
              <div key={field.key} className="oto-subtle-box p-3.5">
                <div className="flex items-center justify-between text-sm">
                  <label
                    htmlFor={`slider-${field.key}`}
                    className="font-semibold"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {field.label}
                  </label>
                  <span
                    className="font-num text-sm font-bold"
                    style={{ color: "var(--brand)" }}
                  >
                    %{sharePct(raw)}
                  </span>
                </div>
                <input
                  id={`slider-${field.key}`}
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={raw}
                  onChange={(e) =>
                    onChange({
                      ...weights,
                      [field.key]: Number(e.target.value),
                    })
                  }
                  className="mt-2.5 w-full cursor-pointer"
                />
                <p className="mt-1.5 text-xs" style={{ color: "var(--text-muted)" }}>
                  {field.hint}
                </p>
              </div>
            );
          })}

          <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
            <button
              type="button"
              onClick={() => onChange(DEFAULT_OPPORTUNITY_WEIGHTS)}
              className="oto-btn-ghost inline-flex items-center gap-1 px-2.5 py-1 text-xs"
            >
              <RotateCcw className="h-3 w-3" />
              Varsayılana Sıfırla
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
