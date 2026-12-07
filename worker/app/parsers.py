import re
from typing import Any
from urllib.parse import urlparse


def normalize_whitespace(text: str | None) -> str:
    if not text:
        return ""
    return re.sub(r"\s+", " ", text).strip()


def _extract_grouped_integer(text: str | None) -> int | None:
    if not text:
        return None
    cleaned = normalize_whitespace(text)
    # 1.285.000 veya 950,000 veya 68500 gibi sayı gruplarını yakala
    match = re.search(r"(\d{1,3}(?:[.,]\d{3})+|\d+)", cleaned)
    if not match:
        return None
    digits = re.sub(r"[^\d]", "", match.group(1))
    if not digits:
        return None
    try:
        return int(digits)
    except ValueError:
        return None


def parse_price_try(text: str | None) -> int | None:
    value = _extract_grouped_integer(text)
    if value is None or value <= 0:
        return None
    return value


def parse_km(text: str | None) -> int | None:
    value = _extract_grouped_integer(text)
    if value is None or value < 0:
        return None
    return value


def parse_year(text: str | None) -> int | None:
    if not text:
        return None
    match = re.search(r"\b(19[5-9]\d|20[0-3]\d)\b", text)
    if not match:
        return None
    year = int(match.group(1))
    if 1950 <= year <= 2035:
        return year
    return None


def extract_external_id(url: str) -> str | None:
    """Yaygın ilan URL'lerinden sayısal ilan kimliğini çıkarır."""
    parsed = urlparse(url)
    path = parsed.path.rstrip("/")
    # Örn: .../detay/1234567890 veya .../ilan-basligi-123456789/detay
    patterns = [
        r"/(\d{6,14})/detay$",
        r"-(\d{6,14})(?:/|$)",
        r"/ilan/[^/]*?(\d{6,14})(?:/|$)",
        r"/(\d{6,14})$",
    ]
    for pattern in patterns:
        match = re.search(pattern, path)
        if match:
            return match.group(1)
    return None


def parse_tramer(text: str | None) -> tuple[str | None, int | None]:
    cleaned = normalize_whitespace(text)
    if not cleaned:
        return None, None

    lowered = cleaned.casefold()
    if any(marker in lowered for marker in ("yok", "tramer yok", "hasar kaydı yok", "hasarsız")):
        return cleaned, 0

    amount = _extract_grouped_integer(cleaned)
    return cleaned, amount


_LEGEND_ONLY_TOKENS = {
    "orijinal",
    "lokal",
    "boyalı",
    "boyali",
    "değişen",
    "degisen",
    "boya",
    "parça",
    "belirtilmemiş",
}


def _is_legend_only_text(cleaned: str) -> bool:
    tokens = [t for t in re.split(r"[\s,/|•-]+", cleaned.casefold()) if t]
    return bool(tokens) and len(tokens) <= 6 and all(t in _LEGEND_ONLY_TOKENS for t in tokens)


def parse_boya_degisen(
    raw_text: str | None = None,
    painted_parts: list[str] | None = None,
    replaced_parts: list[str] | None = None,
    local_painted_parts: list[str] | None = None,
) -> tuple[dict[str, Any] | None, int | None, int | None]:
    cleaned = normalize_whitespace(raw_text)
    if cleaned and _is_legend_only_text(cleaned):
        cleaned = ""

    painted = [normalize_whitespace(p) for p in (painted_parts or []) if normalize_whitespace(p)]
    replaced = [normalize_whitespace(p) for p in (replaced_parts or []) if normalize_whitespace(p)]
    local_painted = [
        normalize_whitespace(p) for p in (local_painted_parts or []) if normalize_whitespace(p)
    ]

    if not cleaned and not painted and not replaced and not local_painted:
        return None, None, None

    painted_count: int | None = len(painted) + len(local_painted) if (painted or local_painted) else None
    replaced_count: int | None = len(replaced) if replaced else None

    if cleaned:
        lowered = cleaned.casefold()
        if any(marker in lowered for marker in ("hatasız", "boyasız", "orijinal")) and not (
            painted or replaced or local_painted
        ):
            if painted_count is None and "boyalı" not in lowered and "lokal" not in lowered:
                painted_count = 0
            if replaced_count is None and "değişen" not in lowered:
                replaced_count = 0

        if painted_count is None:
            m_paint = re.search(r"(\d+)\s*(?:adet\s*)?(?:boyalı|boya)\b", lowered)
            m_local = re.search(r"(\d+)\s*(?:adet\s*)?lokal\s*boya", lowered)
            if m_paint or m_local:
                painted_count = (int(m_paint.group(1)) if m_paint else 0) + (
                    int(m_local.group(1)) if m_local else 0
                )
            elif "boya yok" in lowered or "boyasız" in lowered:
                painted_count = 0

        if replaced_count is None:
            m_rep = re.search(r"(\d+)\s*(?:adet\s*)?değişen", lowered)
            if m_rep:
                replaced_count = int(m_rep.group(1))
            elif "değişen yok" in lowered or "değişensiz" in lowered:
                replaced_count = 0

    summary_parts: list[str] = []
    if painted_count is not None:
        summary_parts.append(f"{painted_count} Boyalı" if painted_count > 0 else "Boyasız")
    if replaced_count is not None:
        summary_parts.append(f"{replaced_count} Değişen" if replaced_count > 0 else "Değişensiz")

    summary = ", ".join(summary_parts) if summary_parts else cleaned

    payload: dict[str, Any] = {
        "summary": summary,
        "rawText": cleaned or None,
        "paintedParts": painted,
        "replacedParts": replaced,
        "localPaintedParts": local_painted,
    }
    return payload, painted_count, replaced_count


def extract_attribute_map(pairs: list[tuple[str, str]]) -> dict[str, Any]:
    """İlan özellik tablosundan kanonik alanları ayıklar."""
    raw_map: dict[str, str] = {}
    canonical: dict[str, Any] = {}
    motor_parts: list[str] = []
    series_name: str | None = None
    model_name: str | None = None

    for raw_key, raw_val in pairs:
        key = normalize_whitespace(raw_key).rstrip(":")
        val = normalize_whitespace(raw_val)
        if not key or not val:
            continue
        raw_map[key] = val
        low_key = key.casefold()

        if low_key in ("km", "kilometre") or "kilometre" in low_key:
            canonical.setdefault("km", val)
        elif low_key in ("yıl", "yil", "model yılı", "model yili") and "year" not in canonical:
            canonical["year"] = val
        elif low_key == "marka" and "brand" not in canonical:
            canonical["brand"] = val
        elif low_key == "seri" and series_name is None:
            series_name = val
        elif low_key == "model" and model_name is None:
            model_name = val
        elif "yakıt" in low_key and "yakit" not in canonical:
            canonical["yakit"] = val
        elif "vites" in low_key and "vites" not in canonical:
            canonical["vites"] = val
        elif "motor hacmi" in low_key or "motor gücü" in low_key or low_key == "motor":
            if val not in motor_parts:
                motor_parts.append(val)
        elif ("tramer" in low_key or "ağır hasar" in low_key) and "tramer" not in canonical:
            canonical["tramer"] = f"{key}: {val}" if "ağır hasar" in low_key else val
        elif ("boya" in low_key or "değişen" in low_key) and "boya_degisen" not in canonical:
            canonical["boya_degisen"] = val

    if motor_parts:
        canonical["motor"] = " / ".join(motor_parts)

    combined_model = " ".join(p for p in (series_name, model_name) if p)
    if combined_model:
        canonical["model"] = combined_model

    if raw_map:
        canonical["_raw_attributes"] = raw_map
    return canonical
