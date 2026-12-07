import asyncio
import ctypes
import logging
import random
import sys
from pathlib import Path
from typing import Any
from camoufox.async_api import AsyncCamoufox

logger = logging.getLogger(__name__)


def _to_windows_short_path(path: Path) -> str:
    """Türkçe / ASCII-dışı karakterli Windows yollarını C++ eklentileri için 8.3 kısa yola çevirir."""
    raw = str(path)
    if sys.platform != "win32":
        return raw
    try:
        buf = ctypes.create_unicode_buffer(1024)
        written = ctypes.windll.kernel32.GetShortPathNameW(raw, buf, 1024)
        if written and buf.value:
            return buf.value
    except Exception:
        pass
    return raw


def _patch_fpgen_windows_unicode_path() -> None:
    """indexed_zstd'nin Windows'ta ASCII-dışı kullanıcı yollarında çökmesini önler."""
    if sys.platform != "win32":
        return
    try:
        import fpgen.unpacker as unpacker  # type: ignore[import-untyped]
        from indexed_zstd import IndexedZstdFile  # type: ignore[import-untyped]

        if getattr(unpacker, "_otoanaliz_patched", False):
            return

        def _patched_get_dat_file() -> Any:
            if unpacker.VALUES_DATA.exists():
                return open(unpacker.VALUES_DATA, "rb")
            zst_path = unpacker.VALUES_DATA.with_suffix(".dat.zst")
            if zst_path.exists():
                return IndexedZstdFile(_to_windows_short_path(zst_path))
            raise FileNotFoundError(f"Missing required file: {unpacker.VALUES_DATA}")

        unpacker.get_dat_file = _patched_get_dat_file
        unpacker._otoanaliz_patched = True
    except Exception as exc:
        logger.debug("fpgen Windows yol yaması uygulanamadı: %s", exc)


_patch_fpgen_windows_unicode_path()


_BLOCKED_RESOURCE_TYPES = {"image", "media", "font"}


async def _abort_heavy_media(route: Any) -> None:
    try:
        if route.request.resource_type in _BLOCKED_RESOURCE_TYPES:
            await route.abort()
        else:
            await route.continue_()
    except Exception:
        pass


class BrowserSession:
    """Kalıcı (persistent) çerez ve profil kullanan Camoufox async tarayıcı oturumu."""

    def __init__(
        self,
        profile_dir: Path,
        headless: bool = True,
        block_media: bool = True,
    ) -> None:
        self.profile_dir = profile_dir
        self.headless = headless
        self.block_media = block_media
        self._cm: AsyncCamoufox | None = None
        self._browser_or_context: Any = None
        self.context: Any = None
        self.page: Any = None

    def is_alive(self) -> bool:
        try:
            return self.page is not None and not self.page.is_closed()
        except Exception:
            return False

    async def _launch(self) -> Any:
        self.profile_dir.mkdir(parents=True, exist_ok=True)
        short_profile = _to_windows_short_path(self.profile_dir)
        logger.info(
            "Camoufox tarayıcı başlatılıyor (headless=%s, medyaEngeli=%s, profil=%s)...",
            self.headless,
            self.block_media,
            short_profile,
        )
        self._cm = AsyncCamoufox(
            headless=self.headless,
            persistent_context=True,
            user_data_dir=short_profile,
            humanize=True,
            locale="tr-TR",
        )
        self._browser_or_context = await self._cm.__aenter__()

        # persistent_context=True genelde doğrudan BrowserContext döner;
        # sürüme göre Browser dönerse yeni context aç.
        if hasattr(self._browser_or_context, "pages"):
            self.context = self._browser_or_context
        else:
            self.context = await self._browser_or_context.new_context(locale="tr-TR")

        if self.block_media and hasattr(self.context, "route"):
            try:
                await self.context.route("**/*", _abort_heavy_media)
            except Exception as exc:
                logger.debug("Medya engelleme kuralı eklenemedi: %s", exc)

        existing_pages = getattr(self.context, "pages", [])
        self.page = existing_pages[0] if existing_pages else await self.context.new_page()
        logger.info("Camoufox tarayıcı oturumu hazır.")
        return self.page

    async def close(self) -> None:
        if self._cm is not None:
            try:
                await self._cm.__aexit__(None, None, None)
            finally:
                self._cm = None
                self._browser_or_context = None
                self.context = None
                self.page = None

    async def switch_mode(self, headless: bool, goto_url: str | None = None) -> Any:
        """Profil kilidini (parent.lock) serbest bırakarak tarayıcıyı yeni modda yeniden açar."""
        logger.info(
            "Tarayıcı modu değiştiriliyor (headless=%s) — mevcut profil kilidi serbest bırakılıyor...",
            headless,
        )
        await self.close()
        await asyncio.sleep(0.6)
        self.headless = headless
        await self._launch()
        if goto_url and self.page is not None:
            await self.page.goto(goto_url, wait_until="domcontentloaded", timeout=45000)
        return self.page

    async def __aenter__(self) -> "BrowserSession":
        await self._launch()
        return self

    async def __aexit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        await self.close()


async def human_scroll(page: Any, steps: int = 2) -> None:
    """Lazy-load öğeleri tetiklemek için sayfayı hızlı ve rastgele aralıklarla kaydırır."""
    for _ in range(steps):
        distance = random.randint(450, 850)
        try:
            await page.evaluate(f"window.scrollBy(0, {distance})")
        except Exception:
            break
        await asyncio.sleep(random.uniform(0.15, 0.3))


async def detect_captcha(
    page: Any, captcha_indicators: dict[str, Any]
) -> tuple[bool, str | None]:
    """Cloudflare / CAPTCHA / bot koruma ekranını algılar; asla otomatik çözüm denemez."""
    current_url = (getattr(page, "url", "") or "").casefold()
    for fragment in captcha_indicators.get("url_fragments", []):
        if fragment and fragment.casefold() in current_url:
            return True, f"URL doğrulama sinyali algılandı ({fragment})"

    try:
        title = (await page.title() or "").strip()
    except Exception:
        title = ""

    low_title = title.casefold()
    for marker in captcha_indicators.get("titles", []):
        if marker and marker.casefold() in low_title:
            return True, f"Sayfa başlığı koruma ekranı gösteriyor: {title}"

    for selector in captcha_indicators.get("selectors", []):
        if not selector:
            continue
        try:
            locator = page.locator(selector)
            if await locator.count() > 0:
                return True, f"Doğrulama öğesi tespit edildi ({selector})"
        except Exception:
            continue

    body_snippets = captcha_indicators.get("body_snippets", [])
    if body_snippets:
        try:
            body_text = (await page.locator("body").inner_text() or "").casefold()
            for snippet in body_snippets:
                if snippet and snippet.casefold() in body_text:
                    return True, f"Sayfa içeriğinde doğrulama uyarısı: {snippet}"
        except Exception:
            pass

    return False, None


async def open_headful_for_manual_verification(
    profile_dir: Path, url: str
) -> BrowserSession | None:
    """Kullanıcının doğrulamayı elle tamamlayabilmesi için kalıcı profili görünür modda açar."""
    try:
        session = BrowserSession(profile_dir=profile_dir, headless=False)
        await session.__aenter__()
        await session.page.goto(url, wait_until="domcontentloaded", timeout=45000)
        return session
    except Exception as exc:
        logger.warning("Görünür doğrulama penceresi açılamadı: %s", exc)
        return None
