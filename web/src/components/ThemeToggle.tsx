"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

type RenderedScheme = "light" | "dark";

function getSystemScheme(): RenderedScheme {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function resolveRenderedScheme(): RenderedScheme {
  if (typeof document === "undefined") return "light";
  const meta = document.querySelector('meta[name="color-scheme"]');
  const content = meta?.getAttribute("content");
  if (content === "dark" || content === "light") return content;
  return getSystemScheme();
}

export function ThemeToggle() {
  const [rendered, setRendered] = useState<RenderedScheme>("light");

  useEffect(() => {
    setRendered(resolveRenderedScheme());

    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    const syncFromDom = () => setRendered(resolveRenderedScheme());

    const handleStorage = (e: StorageEvent) => {
      if (e.key !== "color-scheme" && e.key !== null) return;
      const meta = document.querySelector('meta[name="color-scheme"]');
      const next = e.newValue === "light" || e.newValue === "dark" ? e.newValue : "light dark";
      meta?.setAttribute("content", next);
      setRendered(resolveRenderedScheme());
    };

    mql.addEventListener("change", syncFromDom);
    window.addEventListener("storage", handleStorage);
    return () => {
      mql.removeEventListener("change", syncFromDom);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  function handleToggle() {
    const currentRendered = resolveRenderedScheme();
    const target: RenderedScheme = currentRendered === "dark" ? "light" : "dark";
    const system = getSystemScheme();
    const meta = document.querySelector('meta[name="color-scheme"]');

    try {
      if (target !== system) {
        localStorage.setItem("color-scheme", target);
        meta?.setAttribute("content", target);
      } else {
        localStorage.removeItem("color-scheme");
        meta?.setAttribute("content", "light dark");
      }
    } catch {
      meta?.setAttribute("content", target);
    }

    setRendered(target);
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={rendered === "dark" ? "Açık temaya geç" : "Koyu temaya geç"}
      title={rendered === "dark" ? "Açık temaya geç" : "Koyu temaya geç"}
      className="oto-btn-ghost inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs"
    >
      {rendered === "dark" ? (
        <>
          <Sun className="h-3.5 w-3.5" />
          <span>Açık</span>
        </>
      ) : (
        <>
          <Moon className="h-3.5 w-3.5" />
          <span>Koyu</span>
        </>
      )}
    </button>
  );
}
