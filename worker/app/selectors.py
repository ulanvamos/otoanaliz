import copy
import json
from pathlib import Path
from typing import Any
from urllib.parse import urlparse


def _deep_merge(base: dict[str, Any], override: dict[str, Any]) -> dict[str, Any]:
    merged = copy.deepcopy(base)
    for key, value in override.items():
        if isinstance(value, dict) and isinstance(merged.get(key), dict):
            merged[key] = _deep_merge(merged[key], value)
        else:
            merged[key] = copy.deepcopy(value)
    return merged


class SelectorStore:
    """`selectors.json` dosyasını her okumada taze yükler ve alan adına göre seçicileri çözer."""

    def __init__(self, selectors_path: Path) -> None:
        self.selectors_path = selectors_path

    def load_all(self) -> dict[str, Any]:
        if not self.selectors_path.exists():
            raise FileNotFoundError(f"Seçici dosyası bulunamadı: {self.selectors_path}")
        raw = self.selectors_path.read_text(encoding="utf-8")
        data = json.loads(raw)
        if not isinstance(data, dict) or "default" not in data:
            raise ValueError("selectors.json içinde 'default' profili tanımlı olmalıdır.")
        return data

    def resolve_for_url(self, url: str) -> tuple[str, dict[str, Any]]:
        all_profiles = self.load_all()
        default_profile = all_profiles["default"]

        host = urlparse(url).hostname or ""
        host = host.lower().removeprefix("www.")

        if host:
            if host in all_profiles and isinstance(all_profiles[host], dict):
                return host, _deep_merge(default_profile, all_profiles[host])

            for key, profile in all_profiles.items():
                if key == "default" or not isinstance(profile, dict):
                    continue
                normalized_key = key.lower().removeprefix("www.")
                if host == normalized_key or host.endswith(f".{normalized_key}"):
                    return normalized_key, _deep_merge(default_profile, profile)

        return host or "default", copy.deepcopy(default_profile)
