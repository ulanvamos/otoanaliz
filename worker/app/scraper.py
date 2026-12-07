import asyncio
import json
import logging
import random
from typing import Any, Callable
from urllib.parse import urljoin

from .browser_manager import (
    BrowserSession,
    detect_captcha,
    human_scroll,
)
from .callback_client import CallbackClient
from .config import Settings
from .models import ParsedListing, ScanDetailsRequest, ScanListRequest
from .parsers import (
    extract_attribute_map,
    extract_external_id,
    normalize_whitespace,
    parse_boya_degisen,
    parse_km,
    parse_price_try,
    parse_tramer,
    parse_year,
)
from .selectors import SelectorStore

logger = logging.getLogger(__name__)


class JobCancelledError(Exception):
    """İş kullanıcı tarafından iptal edildiğinde fırlatılır."""


def _as_selector_list(value: str | list[str] | None) -> list[str]:
    if not value:
        return []
    if isinstance(value, str):
        return [value]
    return [s for s in value if s]


async def query_first_text(scope: Any, selectors: str | list[str] | None) -> str | None:
    for selector in _as_selector_list(selectors):
        try:
            locator = scope.locator(selector)
            if await locator.count() > 0:
                text = normalize_whitespace(await locator.first.inner_text())
                if text:
                    return text
        except Exception:
            continue
    return None


async def query_all_texts(scope: Any, selectors: str | list[str] | None) -> list[str]:
    for selector in _as_selector_list(selectors):
        try:
            locator = scope.locator(selector)
            count = await locator.count()
            if count > 0:
                results: list[str] = []
                for idx in range(count):
                    txt = normalize_whitespace(await locator.nth(idx).inner_text())
                    if txt:
                        results.append(txt)
                if results:
                    return results
        except Exception:
            continue
    return []


async def query_first_attr(
    scope: Any, selectors: str | list[str] | None, attr: str
) -> str | None:
    for selector in _as_selector_list(selectors):
        try:
            locator = scope.locator(selector)
            if await locator.count() > 0:
                val = await locator.first.get_attribute(attr)
                if val and val.strip():
                    return val.strip()
        except Exception:
            continue
    return None


def _build_parsed_listing(
    current_url: str,
    raw_href: str | None,
    title: str | None,
    price_text: str | None,
    year_text: str | None,
    km_text: str | None,
    attr_cells: list[str],
    location: str | None,
    brand: str | None,
    model: str | None,
    thumb: str | None,
) -> dict[str, Any] | None:
    if not raw_href:
        return None
    full_url = urljoin(current_url, raw_href)
    price = parse_price_try(price_text)
    clean_title = normalize_whitespace(title)
    if not clean_title or price is None:
        return None

    parsed_year = parse_year(year_text) or parse_year(clean_title)
    parsed_km = parse_km(km_text)

    if parsed_year is None or parsed_km is None:
        for cell in attr_cells:
            clean_cell = normalize_whitespace(cell)
            if not clean_cell:
                continue
            if parsed_year is None:
                candidate_year = parse_year(clean_cell)
                if candidate_year is not None and "." not in clean_cell:
                    parsed_year = candidate_year
                    continue
            if parsed_km is None:
                candidate_km = parse_km(clean_cell)
                if candidate_km is not None and (
                    "." in clean_cell or candidate_km < 1950 or candidate_km > 2035
                ):
                    parsed_km = candidate_km

    resolved_thumb = urljoin(current_url, thumb.strip()) if thumb and thumb.strip() else None

    listing = ParsedListing(
        externalId=extract_external_id(full_url),
        url=full_url,
        title=clean_title,
        price=price,
        year=parsed_year,
        km=parsed_km,
        location=normalize_whitespace(location) or None,
        thumbnailUrl=resolved_thumb,
        brand=normalize_whitespace(brand) or None,
        model=normalize_whitespace(model) or None,
    )
    return listing.model_dump()


async def _extract_list_rows_fast(
    page: Any, list_sel: dict[str, Any]
) -> list[dict[str, Any]] | None:
    """Tüm ilan satırlarını tek JS değerlendirmesiyle (~15 ms) okur; desteklenmezse None döner."""
    payload = json.dumps(list_sel, ensure_ascii=False)
    script = f"""(() => {{
      const sel = {payload};
      const asList = (v) => !v ? [] : (Array.isArray(v) ? v : [v]);
      const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim();
      const firstText = (root, candidates) => {{
        for (const s of asList(candidates)) {{
          try {{
            const el = root.querySelector(s);
            if (el) {{
              const t = norm(el.innerText || el.textContent);
              if (t) return t;
            }}
          }} catch (e) {{}}
        }}
        return null;
      }};
      const firstAttr = (root, candidates, attr) => {{
        for (const s of asList(candidates)) {{
          try {{
            const el = root.querySelector(s);
            if (el) {{
              const v = el.getAttribute(attr);
              if (v && v.trim()) return v.trim();
            }}
          }} catch (e) {{}}
        }}
        return null;
      }};
      let rowEls = [];
      for (const s of asList(sel.row)) {{
        try {{
          const found = document.querySelectorAll(s);
          if (found.length > 0) {{
            rowEls = Array.from(found);
            break;
          }}
        }} catch (e) {{}}
      }}
      return rowEls.map(row => ({{
        href: firstAttr(row, sel.url, 'href'),
        title: firstText(row, sel.title),
        priceText: firstText(row, sel.price),
        yearText: firstText(row, sel.year),
        kmText: firstText(row, sel.km),
        attrCells: Array.from(row.querySelectorAll('td.searchResultsAttributeValue')).map(td => norm(td.innerText || td.textContent)),
        location: firstText(row, sel.location),
        brand: firstText(row, sel.brand),
        model: firstText(row, sel.model),
        thumb: firstAttr(row, sel.thumbnail, 'src') || firstAttr(row, sel.thumbnail, 'data-src'),
      }}));
    }})()"""
    try:
        res = await page.evaluate(script)
        if isinstance(res, list):
            return res
    except Exception:
        pass
    return None


async def _find_matching_rows(page: Any, row_selectors: str | list[str] | None) -> list[Any]:
    for selector in _as_selector_list(row_selectors):
        try:
            locator = page.locator(selector)
            count = await locator.count()
            if count > 0:
                return [locator.nth(i) for i in range(count)]
        except Exception:
            continue
    return []


async def _find_next_page_url(
    page: Any, next_selectors: str | list[str] | None, current_url: str
) -> str | None:
    for selector in _as_selector_list(next_selectors):
        try:
            locator = page.locator(selector)
            if await locator.count() > 0:
                first = locator.first
                aria_disabled = (await first.get_attribute("aria-disabled") or "").lower()
                class_name = (await first.get_attribute("class") or "").lower()
                if aria_disabled == "true" or "disabled" in class_name:
                    return None
                href = await first.get_attribute("href")
                if href and href.strip() and href.strip() != "#":
                    return urljoin(current_url, href.strip())
        except Exception:
            continue
    return None


async def _sync_state(
    job_ctx: Any,
    callback_client: CallbackClient,
    callback_base_url: str | None,
    **updates: Any,
) -> None:
    job_ctx.update_local(**updates)
    payload: dict[str, Any] = {}
    field_map = {
        "status": "status",
        "current_page": "currentPage",
        "total_pages": "totalPages",
        "processed_items": "processedItems",
        "total_items": "totalItems",
        "status_message": "statusMessage",
        "error_message": "errorMessage",
    }
    for py_key, api_key in field_map.items():
        if py_key in updates and updates[py_key] is not None:
            payload[api_key] = updates[py_key]
        elif py_key in updates and py_key in ("status_message", "error_message"):
            payload[api_key] = updates[py_key]
    if "item_update" in updates:
        payload["itemUpdate"] = updates["item_update"]
    if payload:
        await callback_client.update_job(callback_base_url, job_ctx.state.job_id, payload)


async def _ensure_resumed_page(
    session: Any,
    target_url: str,
    site_selectors: dict[str, Any],
    timeout_ms: int,
) -> Any:
    """Doğrulama sonrası görünür sekmede zaten hedef içerik yüklüyse gereksiz yenilemeden kaçınır."""
    page = session.page
    current = (getattr(page, "url", "") or "").strip()
    is_headless = getattr(session, "headless", True)
    still_captcha, _ = await detect_captcha(
        page, site_selectors.get("captcha_indicators", {})
    )
    if is_headless or not current or current == "about:blank" or still_captcha:
        await page.goto(target_url, wait_until="domcontentloaded", timeout=timeout_ms)
    return page


async def wait_if_captcha_or_paused(
    session: Any,
    job_ctx: Any,
    selectors: dict[str, Any],
    current_url: str,
    settings: Settings,
    callback_client: CallbackClient,
    callback_base_url: str | None,
) -> bool:
    """CAPTCHA algılanırsa işi PAUSED_CAPTCHA durumuna alır ve kullanıcı devam edene dek bekler."""
    if job_ctx.is_cancelled():
        raise JobCancelledError("İş kullanıcı tarafından iptal edildi.")

    page = session.page
    indicators = selectors.get("captcha_indicators", {})
    is_captcha, reason = await detect_captcha(page, indicators)
    if not is_captcha:
        return False

    logger.warning("CAPTCHA / koruma ekranı algılandı (%s): %s", job_ctx.state.job_id, reason)
    await _sync_state(
        job_ctx,
        callback_client,
        callback_base_url,
        status="PAUSED_CAPTCHA",
        paused_url=current_url,
        status_message=(
            f"Doğrulama/CAPTCHA ekranı algılandı ({reason}). "
            "Lütfen doğrulamayı tamamladıktan sonra devam edin."
        ),
        error_message=reason,
    )

    if (
        settings.camoufox_headless
        and settings.auto_headful_on_captcha
        and hasattr(session, "switch_mode")
    ):
        try:
            await session.switch_mode(headless=False, goto_url=current_url)
        except Exception as exc:
            logger.warning("Görünür doğrulama penceresi açılamadı: %s", exc)

    resumed = await job_ctx.wait_for_resume()

    if not resumed or job_ctx.is_cancelled():
        raise JobCancelledError("İş CAPTCHA bekleme aşamasında iptal edildi.")

    await _sync_state(
        job_ctx,
        callback_client,
        callback_base_url,
        status="RUNNING",
        paused_url=None,
        error_message=None,
        status_message="Doğrulama sonrası taramaya devam ediliyor...",
    )
    return True


async def run_list_scan(
    job_ctx: Any,
    req: ScanListRequest,
    settings: Settings,
    selector_store: SelectorStore,
    callback_client: CallbackClient,
    session_factory: Callable[..., Any] = BrowserSession,
    sleep_fn: Callable[[float], Any] = asyncio.sleep,
) -> None:
    """Aşama 1: Arama sonuç sayfalarını 3-6 sn bekleyerek tarar ve /api/listings/ingest'e aktarır."""
    callback_base = req.callback_base_url or settings.web_api_base_url
    search_url = str(req.search_url)

    try:
        source_site, site_selectors = selector_store.resolve_for_url(search_url)
        list_sel = site_selectors.get("list", {})

        await _sync_state(
            job_ctx,
            callback_client,
            callback_base,
            status="RUNNING",
            total_pages=req.max_pages,
            status_message=f"Tarayıcı başlatılıyor (Sayfa 1/{req.max_pages})...",
        )

        async with session_factory(
            profile_dir=settings.resolved_profile_dir(),
            headless=settings.camoufox_headless,
        ) as session:
            page = session.page
            current_url: str | None = search_url

            for page_num in range(1, req.max_pages + 1):
                if job_ctx.is_cancelled():
                    raise JobCancelledError("Liste taraması iptal edildi.")
                if not current_url:
                    break

                await _sync_state(
                    job_ctx,
                    callback_client,
                    callback_base,
                    current_page=page_num,
                    total_pages=req.max_pages,
                    status_message=f"Sayfa {page_num}/{req.max_pages} taranıyor...",
                )

                logger.info("Aşama 1 sayfa açılıyor (%d/%d): %s", page_num, req.max_pages, current_url)
                await page.goto(
                    current_url,
                    wait_until="domcontentloaded",
                    timeout=settings.navigation_timeout_ms,
                )
                try:
                    page_title = await page.title()
                except Exception:
                    page_title = ""
                logger.info("Sayfa yüklendi (%d/%d) — Başlık: %s", page_num, req.max_pages, page_title or "(boş)")

                was_paused = await wait_if_captcha_or_paused(
                    session,
                    job_ctx,
                    site_selectors,
                    current_url,
                    settings,
                    callback_client,
                    callback_base,
                )
                page = session.page
                if was_paused:
                    page = await _ensure_resumed_page(
                        session,
                        current_url,
                        site_selectors,
                        settings.navigation_timeout_ms,
                    )

                await human_scroll(page, steps=2)

                fast_rows = await _extract_list_rows_fast(page, list_sel)
                parsed_listings: list[dict[str, Any]] = []
                row_count = 0

                if fast_rows is not None:
                    row_count = len(fast_rows)
                    for item in fast_rows:
                        built = _build_parsed_listing(
                            current_url=current_url,
                            raw_href=item.get("href"),
                            title=item.get("title"),
                            price_text=item.get("priceText"),
                            year_text=item.get("yearText"),
                            km_text=item.get("kmText"),
                            attr_cells=item.get("attrCells") or [],
                            location=item.get("location"),
                            brand=item.get("brand"),
                            model=item.get("model"),
                            thumb=item.get("thumb"),
                        )
                        if built:
                            parsed_listings.append(built)
                else:
                    rows = await _find_matching_rows(page, list_sel.get("row"))
                    row_count = len(rows)
                    for row in rows:
                        raw_href = await query_first_attr(row, list_sel.get("url"), "href")
                        title = await query_first_text(row, list_sel.get("title"))
                        price_text = await query_first_text(row, list_sel.get("price"))
                        year_text = await query_first_text(row, list_sel.get("year"))
                        km_text = await query_first_text(row, list_sel.get("km"))
                        attr_cells = await query_all_texts(row, "td.searchResultsAttributeValue")
                        location = await query_first_text(row, list_sel.get("location"))
                        brand = await query_first_text(row, list_sel.get("brand"))
                        model = await query_first_text(row, list_sel.get("model"))
                        thumb = await query_first_attr(row, list_sel.get("thumbnail"), "src")
                        built = _build_parsed_listing(
                            current_url=current_url,
                            raw_href=raw_href,
                            title=title,
                            price_text=price_text,
                            year_text=year_text,
                            km_text=km_text,
                            attr_cells=attr_cells,
                            location=location,
                            brand=brand,
                            model=model,
                            thumb=thumb,
                        )
                        if built:
                            parsed_listings.append(built)

                if row_count == 0:
                    logger.warning(
                        "Sayfa %d/%d üzerinde satır seçicisi eşleşmedi (seçici=%s). CAPTCHA veya site şablonu farklı olabilir.",
                        page_num,
                        req.max_pages,
                        list_sel.get("row"),
                    )

                logger.info(
                    "Sayfa %d/%d tarandı: %d satır bulundu, %d ilan ayrıştırıldı.",
                    page_num,
                    req.max_pages,
                    row_count,
                    len(parsed_listings),
                )
                if parsed_listings:
                    await callback_client.send_list_batch(
                        base_url=callback_base,
                        job_id=req.job_id,
                        source_site=source_site,
                        page=page_num,
                        total_pages=req.max_pages,
                        listings=parsed_listings,
                    )
                    job_ctx.update_local(
                        processed_items=job_ctx.state.processed_items + len(parsed_listings)
                    )

                if page_num >= req.max_pages:
                    break

                next_url = await _find_next_page_url(
                    page, list_sel.get("next_page"), current_url
                )
                if not next_url:
                    logger.info("Sonraki sayfa bağlantısı bulunamadı; sayfa %d sonunda duruluyor.", page_num)
                    break

                delay = random.uniform(settings.list_delay_min, settings.list_delay_max)
                logger.info("Sonraki sayfa öncesi %.1f sn bekleniyor...", delay)
                await _sync_state(
                    job_ctx,
                    callback_client,
                    callback_base,
                    status_message=f"Sayfa {page_num}/{req.max_pages} tamamlandı. Sonraki sayfa için {delay:.1f} sn bekleniyor...",
                )
                await sleep_fn(delay)
                current_url = next_url

        logger.info("Liste taraması tamamlandı (%s): toplam %d ilan işlendi.", req.job_id, job_ctx.state.processed_items)
        await _sync_state(
            job_ctx,
            callback_client,
            callback_base,
            status="COMPLETED",
            status_message=f"Liste taraması tamamlandı ({job_ctx.state.processed_items} ilan işlendi).",
        )
    except JobCancelledError as exc:
        await _sync_state(
            job_ctx,
            callback_client,
            callback_base,
            status="CANCELLED",
            status_message=str(exc),
        )
    except Exception as exc:
        logger.exception("Liste taraması hatası (%s)", req.job_id)
        await _sync_state(
            job_ctx,
            callback_client,
            callback_base,
            status="FAILED",
            status_message="Liste taraması sırasında hata oluştu.",
            error_message=str(exc),
        )


async def _extract_dom_attribute_pairs(page: Any) -> list[tuple[str, str]]:
    """CSS seçicileri farklılaştığında detay özellik tablosundan anahtar/değer çiftlerini doğrudan okur."""
    script = """() => {
      const out = [];
      const add = (k, v) => {
        const key = (k || '').replace(/\\s+/g, ' ').trim();
        const val = (v || '').replace(/\\s+/g, ' ').trim();
        if (key && val && key.length <= 60 && val.length <= 160) out.push([key, val]);
      };
      document.querySelectorAll('ul.classifiedInfoList li, .classifiedInfo li, .classified-info-list li').forEach(li => {
        const k = li.querySelector('strong, label, .property-key');
        const v = li.querySelector('span, .property-value');
        if (k && v) add(k.innerText, v.innerText);
      });
      document.querySelectorAll('dl').forEach(dl => {
        const dts = dl.querySelectorAll('dt');
        const dds = dl.querySelectorAll('dd');
        for (let i = 0; i < Math.min(dts.length, dds.length); i++) {
          add(dts[i].innerText, dds[i].innerText);
        }
      });
      document.querySelectorAll('table tr').forEach(tr => {
        const th = tr.querySelector('th');
        const td = tr.querySelector('td');
        if (th && td) add(th.innerText, td.innerText);
      });
      return out;
    }"""
    try:
        res = await page.evaluate(script)
        if isinstance(res, list):
            return [(str(item[0]), str(item[1])) for item in res if isinstance(item, (list, tuple)) and len(item) >= 2]
    except Exception:
        pass
    return []


async def _extract_damage_parts_from_dom(page: Any) -> tuple[list[str], list[str], list[str]]:
    """Sayfadaki boya / değişen parça listelerini legend başlıkları olmadan okur."""
    script = """() => {
      const painted = [];
      const replaced = [];
      const localPainted = [];
      const collect = (sel, target) => {
        document.querySelectorAll(sel).forEach(el => {
          const txt = (el.innerText || '').replace(/\\s+/g, ' ').trim();
          if (txt && txt.length <= 80) target.push(txt);
        });
      };
      collect('li.painted-new, .car-parts .painted li, .damage-area .painted li', painted);
      collect('li.changed-new, .car-parts .changed li, .damage-area .changed li', replaced);
      collect('li.local-painted-new, .car-parts .local-painted li, .damage-area .local-painted li', localPainted);
      return { painted, replaced, localPainted };
    }"""
    try:
        res = await page.evaluate(script)
        if isinstance(res, dict):
            return (
                list(res.get("painted") or []),
                list(res.get("replaced") or []),
                list(res.get("localPainted") or []),
            )
    except Exception:
        pass
    return [], [], []


async def _extract_detail_fast(page: Any, detail_sel: dict[str, Any]) -> dict[str, Any] | None:
    """Detay sayfasındaki tüm alanları ve özellik tablosunu tek JS çağrısıyla (~15 ms) çıkarır."""
    payload = json.dumps(detail_sel, ensure_ascii=False)
    script = f"""(() => {{
      const sel = {payload};
      const asList = (v) => !v ? [] : (Array.isArray(v) ? v : [v]);
      const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim();
      const firstText = (root, candidates) => {{
        for (const s of asList(candidates)) {{
          try {{
            const el = root.querySelector(s);
            if (el) {{
              const t = norm(el.innerText || el.textContent);
              if (t) return t;
            }}
          }} catch (e) {{}}
        }}
        return null;
      }};
      const allTexts = (candidates) => {{
        for (const s of asList(candidates)) {{
          try {{
            const els = document.querySelectorAll(s);
            if (els.length > 0) {{
              const arr = Array.from(els).map(e => norm(e.innerText || e.textContent)).filter(Boolean);
              if (arr.length > 0) return arr;
            }}
          }} catch (e) {{}}
        }}
        return [];
      }};
      const attrPairs = [];
      const seen = new Set();
      const addPair = (k, v) => {{
        const key = norm(k).replace(/:$/, '');
        const val = norm(v);
        if (key && val && key.length <= 60 && val.length <= 160 && !seen.has(key.toLowerCase())) {{
          seen.add(key.toLowerCase());
          attrPairs.push([key, val]);
        }}
      }};
      for (const rowSel of asList(sel.attributes_rows)) {{
        try {{
          document.querySelectorAll(rowSel).forEach(row => {{
            const k = firstText(row, sel.attribute_key);
            const v = firstText(row, sel.attribute_value);
            if (k && v) addPair(k, v);
          }});
        }} catch (e) {{}}
      }}
      document.querySelectorAll('ul.classifiedInfoList li, .classifiedInfo li, .classified-info-list li').forEach(li => {{
        const k = li.querySelector('strong, label, .property-key');
        const v = li.querySelector('span, .property-value');
        if (k && v) addPair(k.innerText, v.innerText);
      }});
      document.querySelectorAll('dl').forEach(dl => {{
        const dts = dl.querySelectorAll('dt');
        const dds = dl.querySelectorAll('dd');
        for (let i = 0; i < Math.min(dts.length, dds.length); i++) addPair(dts[i].innerText, dds[i].innerText);
      }});
      document.querySelectorAll('table tr').forEach(tr => {{
        const th = tr.querySelector('th');
        const td = tr.querySelector('td');
        if (th && td) addPair(th.innerText, td.innerText);
      }});
      return {{
        attrPairs,
        boyaDegisen: firstText(document, sel.boya_degisen),
        paintedParts: allTexts(sel.painted_items).length ? allTexts(sel.painted_items) : allTexts(['li.painted-new', '.car-parts .painted li', '.damage-area .painted li']),
        replacedParts: allTexts(sel.replaced_items).length ? allTexts(sel.replaced_items) : allTexts(['li.changed-new', '.car-parts .changed li', '.damage-area .changed li']),
        localPainted: allTexts(sel.local_painted_items).length ? allTexts(sel.local_painted_items) : allTexts(['li.local-painted-new', '.car-parts .local-painted li', '.damage-area .local-painted li']),
        tramer: firstText(document, sel.tramer),
        yakit: firstText(document, sel.yakit),
        vites: firstText(document, sel.vites),
        motor: firstText(document, sel.motor),
        aciklama: firstText(document, sel.aciklama),
        priceText: firstText(document, sel.price),
      }};
    }})()"""
    try:
        res = await page.evaluate(script)
        if isinstance(res, dict):
            return res
    except Exception:
        pass
    return None


async def run_detail_scan(
    job_ctx: Any,
    req: ScanDetailsRequest,
    settings: Settings,
    selector_store: SelectorStore,
    callback_client: CallbackClient,
    session_factory: Callable[..., Any] = BrowserSession,
    sleep_fn: Callable[[float], Any] = asyncio.sleep,
) -> None:
    """Aşama 2: Seçili ilan detaylarını 7-14 sn bekleyerek tarar ve /api/listings/{id}/details'e gönderir."""
    callback_base = req.callback_base_url or settings.web_api_base_url
    total = len(req.items)

    try:
        await _sync_state(
            job_ctx,
            callback_client,
            callback_base,
            status="RUNNING",
            total_items=total,
            processed_items=0,
            status_message=f"{total} ilan için detay taraması başlatılıyor...",
        )

        async with session_factory(
            profile_dir=settings.resolved_profile_dir(),
            headless=settings.camoufox_headless,
        ) as session:
            page = session.page

            for idx, item in enumerate(req.items, start=1):
                if job_ctx.is_cancelled():
                    raise JobCancelledError("Detay taraması iptal edildi.")

                item_url = str(item.url)
                _, site_selectors = selector_store.resolve_for_url(item_url)
                detail_sel = site_selectors.get("detail", {})

                await _sync_state(
                    job_ctx,
                    callback_client,
                    callback_base,
                    status_message=f"İlan detayı alınıyor ({idx}/{total})...",
                    item_update={
                        "listingId": item.listing_id,
                        "status": "RUNNING",
                    },
                )

                try:
                    logger.info("Aşama 2 detay açılıyor (%d/%d): %s", idx, total, item_url)
                    await page.goto(
                        item_url,
                        wait_until="domcontentloaded",
                        timeout=settings.navigation_timeout_ms,
                    )

                    was_paused = await wait_if_captcha_or_paused(
                        session,
                        job_ctx,
                        site_selectors,
                        item_url,
                        settings,
                        callback_client,
                        callback_base,
                    )
                    page = session.page
                    if was_paused:
                        page = await _ensure_resumed_page(
                            session,
                            item_url,
                            site_selectors,
                            settings.navigation_timeout_ms,
                        )

                    await human_scroll(page, steps=2)

                    fast_detail = await _extract_detail_fast(page, detail_sel)
                    if fast_detail is not None:
                        attr_pairs = [
                            (str(p[0]), str(p[1]))
                            for p in (fast_detail.get("attrPairs") or [])
                            if isinstance(p, (list, tuple)) and len(p) >= 2
                        ]
                        attr_map = extract_attribute_map(attr_pairs)
                        raw_boya = fast_detail.get("boyaDegisen") or attr_map.get("boya_degisen")
                        painted_parts = list(fast_detail.get("paintedParts") or [])
                        replaced_parts = list(fast_detail.get("replacedParts") or [])
                        local_painted = list(fast_detail.get("localPainted") or [])
                        raw_tramer = fast_detail.get("tramer") or attr_map.get("tramer")
                        yakit = fast_detail.get("yakit") or attr_map.get("yakit")
                        vites = fast_detail.get("vites") or attr_map.get("vites")
                        motor = attr_map.get("motor") or fast_detail.get("motor")
                        aciklama = fast_detail.get("aciklama")
                        detail_price = parse_price_try(fast_detail.get("priceText"))
                    else:
                        # Locator fallback (mock/test sayfaları için)
                        attr_pairs = []
                        attr_rows = await _find_matching_rows(page, detail_sel.get("attributes_rows"))
                        for row in attr_rows:
                            k = await query_first_text(row, detail_sel.get("attribute_key"))
                            v = await query_first_text(row, detail_sel.get("attribute_value"))
                            if k and v:
                                attr_pairs.append((k, v))

                        dom_pairs = await _extract_dom_attribute_pairs(page)
                        seen_keys = {k.casefold() for k, _ in attr_pairs}
                        for k, v in dom_pairs:
                            if k.casefold() not in seen_keys:
                                attr_pairs.append((k, v))
                                seen_keys.add(k.casefold())

                        attr_map = extract_attribute_map(attr_pairs)

                        raw_boya = await query_first_text(page, detail_sel.get("boya_degisen")) or attr_map.get("boya_degisen")
                        painted_parts = await query_all_texts(page, detail_sel.get("painted_items"))
                        replaced_parts = await query_all_texts(page, detail_sel.get("replaced_items"))
                        local_painted = await query_all_texts(page, detail_sel.get("local_painted_items"))

                        if not (painted_parts or replaced_parts or local_painted):
                            dom_p, dom_r, dom_l = await _extract_damage_parts_from_dom(page)
                            painted_parts = dom_p
                            replaced_parts = dom_r
                            local_painted = dom_l

                        raw_tramer = await query_first_text(page, detail_sel.get("tramer")) or attr_map.get("tramer")
                        yakit = await query_first_text(page, detail_sel.get("yakit")) or attr_map.get("yakit")
                        vites = await query_first_text(page, detail_sel.get("vites")) or attr_map.get("vites")
                        motor = attr_map.get("motor") or await query_first_text(page, detail_sel.get("motor"))
                        aciklama = await query_first_text(page, detail_sel.get("aciklama"))
                        detail_price = parse_price_try(
                            await query_first_text(page, detail_sel.get("price"))
                        )

                    boya_payload, painted_count, replaced_count = parse_boya_degisen(
                        raw_text=raw_boya,
                        painted_parts=painted_parts,
                        replaced_parts=replaced_parts,
                        local_painted_parts=local_painted,
                    )

                    tramer_text, tramer_amount = parse_tramer(raw_tramer)
                    detail_km = parse_km(attr_map.get("km"))
                    detail_year = parse_year(attr_map.get("year"))
                    detail_brand = attr_map.get("brand")
                    detail_model = attr_map.get("model")

                    logger.info(
                        "Detay ayrıştırıldı (%d/%d): Yıl=%s, KM=%s, Yakıt=%s, Vites=%s, Motor=%s, özellik=%d",
                        idx,
                        total,
                        detail_year,
                        detail_km,
                        yakit,
                        vites,
                        motor,
                        len(attr_map.get("_raw_attributes") or {}),
                    )

                    details_payload: dict[str, Any] = {
                        "boya_degisen": boya_payload,
                        "paintedCount": painted_count,
                        "replacedCount": replaced_count,
                        "tramer": tramer_text,
                        "tramerAmount": tramer_amount,
                        "yakit": yakit,
                        "vites": vites,
                        "motor": motor,
                        "aciklama": aciklama,
                        "price": detail_price,
                        "km": detail_km,
                        "year": detail_year,
                        "brand": detail_brand,
                        "model": detail_model,
                        "rawDetails": attr_map.get("_raw_attributes"),
                    }

                    await callback_client.send_listing_details(
                        base_url=callback_base,
                        listing_id=item.listing_id,
                        job_id=req.job_id,
                        details=details_payload,
                    )
                    job_ctx.update_local(processed_items=idx)
                except JobCancelledError:
                    raise
                except Exception as item_exc:
                    logger.warning("İlan detayı alınamadı (%s): %s", item.listing_id, item_exc)
                    await _sync_state(
                        job_ctx,
                        callback_client,
                        callback_base,
                        item_update={
                            "listingId": item.listing_id,
                            "status": "FAILED",
                            "errorMessage": str(item_exc),
                        },
                    )

                if idx < total:
                    delay = random.uniform(settings.detail_delay_min, settings.detail_delay_max)
                    await _sync_state(
                        job_ctx,
                        callback_client,
                        callback_base,
                        status_message=f"{idx}/{total} tamamlandı. Sonraki ilan için {delay:.1f} sn bekleniyor...",
                    )
                    await sleep_fn(delay)

        await _sync_state(
            job_ctx,
            callback_client,
            callback_base,
            status="COMPLETED",
            status_message=f"Detay taraması tamamlandı ({job_ctx.state.processed_items}/{total} ilan).",
        )
    except JobCancelledError as exc:
        await _sync_state(
            job_ctx,
            callback_client,
            callback_base,
            status="CANCELLED",
            status_message=str(exc),
        )
    except Exception as exc:
        logger.exception("Detay taraması hatası (%s)", req.job_id)
        await _sync_state(
            job_ctx,
            callback_client,
            callback_base,
            status="FAILED",
            status_message="Detay taraması sırasında hata oluştu.",
            error_message=str(exc),
        )
