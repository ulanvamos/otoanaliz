from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

WORKER_ROOT = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    """Worker servis ayarları (.env üzerinden okunur)."""

    web_api_base_url: str = "http://127.0.0.1:3000"
    worker_host: str = "127.0.0.1"
    worker_port: int = 8001

    camoufox_profile_dir: Path = Path("./browser_profile")
    camoufox_headless: bool = True
    auto_headful_on_captcha: bool = True
    block_heavy_media: bool = True
    selectors_path: Path = Path("./selectors.json")

    list_delay_min: float = 1.5
    list_delay_max: float = 3.0
    detail_delay_min: float = 2.0
    detail_delay_max: float = 4.5
    navigation_timeout_ms: int = 45000

    model_config = SettingsConfigDict(
        env_file=str(WORKER_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    def resolved_profile_dir(self) -> Path:
        path = self.camoufox_profile_dir
        return path if path.is_absolute() else (WORKER_ROOT / path).resolve()

    def resolved_selectors_path(self) -> Path:
        path = self.selectors_path
        return path if path.is_absolute() else (WORKER_ROOT / path).resolve()


settings = Settings()
