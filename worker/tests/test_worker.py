import asyncio
from pathlib import Path
from typing import Any
import pytest
from fastapi.testclient import TestClient

from app.browser_manager import detect_captcha
from app.config import Settings
from app.job_manager import JobContext
from app.main import create_app
from app.models import (
    DetailScanItem,
    ScanDetailsRequest,
    ScanListRequest,
    WorkerJobState,
)
from app.parsers import (
    extract_attribute_map,
    extract_external_id,
    parse_boya_degisen,
    parse_km,
    parse_price_try,
    parse_tramer,
    parse_year,
)
from app.scraper import run_detail_scan, run_list_scan
from app.selectors import SelectorStore

WORKER_ROOT = Path(__file__).resolve().parent.parent


# ---------------------------------------------------------------------------
# Mock Playwright / Camoufox yardımcıları
# ---------------------------------------------------------------------------
class FakeLocator:
    def __init__(
        self,
        items: list[dict[str, Any]] | None = None,
        parent: "FakePage | None" = None,
        selector: str = "",
    ) -> None:
        self._items = items or []
        self._parent = parent
        self._selector = selector

    async def count(self) -> int:
        return len(self._items)

    @property
    def first(self) -> "FakeLocator":
        return FakeLocator(self._items[:1], self._parent, self._selector)

    def nth(self, idx: int) -> "FakeLocator":
        return FakeLocator([self._items[idx]], self._parent, self._selector)

    async def inner_text(self) -> str:
        if not self._items:
            return ""
        return str(self._items[0].get("text", ""))

    async def get_attribute(self, attr: str) -> str | None:
        if not self._items:
            return None
        return self._items[0].get("attrs", {}).get(attr)

    def locator(self, sub_selector: str) -> "FakeLocator":
        if not self._items:
            return FakeLocator([])
        children = self._items[0].get("children", {})
        for candidate in [s.strip() for s in sub_selector.split(",")]:
            if candidate in children:
                return FakeLocator(children[candidate])
        if sub_selector in children:
            return FakeLocator(children[sub_selector])
        return FakeLocator([])


class FakePage:
    def __init__(self, pages_by_url: dict[str, dict[str, Any]]) -> None:
        self.pages_by_url = pages_by_url
        self.current_url = ""
        self.visited_urls: list[str] = []
        self.scroll_calls = 0

    async def goto(self, url: str, wait_until: str = "domcontentloaded", timeout: int = 45000) -> None:
        self.current_url = url
        self.visited_urls.append(url)

    @property
    def url(self) -> str:
        return self.current_url

    async def title(self) -> str:
        spec = self.pages_by_url.get(self.current_url, {})
        val = spec.get("title", "OtoAnaliz Test")
        return val() if callable(val) else str(val)

    async def evaluate(self, script: str) -> None:
        if "scrollBy" in script:
            self.scroll_calls += 1

    def locator(self, selector: str) -> FakeLocator:
        spec = self.pages_by_url.get(self.current_url, {})
        elements = spec.get("elements", {})
        if callable(elements):
            elements = elements()
        if selector in elements:
            return FakeLocator(elements[selector], self, selector)
        for part in [s.strip() for s in selector.split(",")]:
            if part in elements:
                return FakeLocator(elements[part], self, part)
        return FakeLocator([], self, selector)


class FakeSession:
    def __init__(self, page: FakePage) -> None:
        self.page = page

    async def __aenter__(self) -> "FakeSession":
        return self

    async def __aexit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        return None


class RecordingCallbackClient:
    def __init__(self) -> None:
        self.batches: list[dict[str, Any]] = []
        self.details: list[dict[str, Any]] = []
        self.job_updates: list[dict[str, Any]] = []

    async def send_list_batch(
        self,
        base_url: str | None,
        job_id: str,
        source_site: str,
        page: int,
        total_pages: int,
        listings: list[dict[str, Any]],
    ) -> dict[str, Any]:
        entry = {
            "job_id": job_id,
            "source_site": source_site,
            "page": page,
            "total_pages": total_pages,
            "listings": listings,
        }
        self.batches.append(entry)
        return {"ok": True}

    async def send_listing_details(
        self,
        base_url: str | None,
        listing_id: str,
        job_id: str,
        details: dict[str, Any],
    ) -> dict[str, Any]:
        entry = {"listing_id": listing_id, "job_id": job_id, "details": details}
        self.details.append(entry)
        return {"ok": True}

    async def update_job(
        self,
        base_url: str | None,
        job_id: str,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        self.job_updates.append({"job_id": job_id, **payload})
        return {"ok": True}


# ---------------------------------------------------------------------------
# 1. Parser & SelectorStore Testleri
# ---------------------------------------------------------------------------
def test_turkish_parsers() -> None:
    assert parse_price_try("1.285.000 TL") == 1285000
    assert parse_price_try("950,000 ₺") == 950000
    assert parse_price_try("Ücretsiz") is None

    assert parse_km("68.500 km") == 68500
    assert parse_km("142000") == 142000
    assert parse_year("2021 Model Golf") == 2021
    assert parse_year("1890 antika") is None

    assert extract_external_id("https://www.sahibinden.com/ilan/vasita-1234567890/detay") == "1234567890"
    assert extract_external_id("https://www.arabam.com/ilan/arac-98765432") == "98765432"

    tramer_text, tramer_amt = parse_tramer("Parça parça 18.500 TL")
    assert tramer_text == "Parça parça 18.500 TL"
    assert tramer_amt == 18500
    _, zero_tramer = parse_tramer("Tramer Yok")
    assert zero_tramer == 0

    boya1, p1, r1 = parse_boya_degisen("Hatasız Boyasız")
    assert p1 == 0 and r1 == 0
    assert boya1 is not None and boya1["summary"] == "Boyasız, Değişensiz"

    boya2, p2, r2 = parse_boya_degisen(
        painted_parts=["Sol Ön Çamurluk", "Kaput"],
        replaced_parts=["Sağ Ön Kapı"],
        local_painted_parts=["Arka Tampon"],
    )
    assert p2 == 3 and r2 == 1
    assert boya2 is not None and "3 Boyalı, 1 Değişen" in boya2["summary"]

    # Yalnızca diyagram lejantı metnini yoksay
    legend_boya, legend_p, legend_r = parse_boya_degisen("Orijinal Lokal Boyalı Boyalı Değişen")
    assert legend_boya is None and legend_p is None and legend_r is None

    attr_map = extract_attribute_map([
        ("Marka", "Toyota"),
        ("Seri", "Corolla"),
        ("Model", "1.8 Hybrid Dream"),
        ("Yıl", "2022"),
        ("KM", "38.500"),
        ("Yakıt Tipi:", "Dizel"),
        ("Vites", "Otomatik"),
        ("Motor Hacmi", "1598 cc"),
        ("Motor Gücü", "130 hp"),
    ])
    assert attr_map["brand"] == "Toyota"
    assert attr_map["model"] == "Corolla 1.8 Hybrid Dream"
    assert attr_map["year"] == "2022"
    assert attr_map["km"] == "38.500"
    assert attr_map["yakit"] == "Dizel"
    assert attr_map["vites"] == "Otomatik"
    assert attr_map["motor"] == "1598 cc / 130 hp"


def test_selector_store_profile_resolution() -> None:
    store = SelectorStore(WORKER_ROOT / "selectors.json")
    site1, sel1 = store.resolve_for_url("https://www.sahibinden.com/otomobil/volkswagen-golf")
    assert site1 == "sahibinden.com"
    assert sel1["list"]["row"] == "tr.searchResultsItem[data-id]"
    assert "captcha_indicators" in sel1

    site2, sel2 = store.resolve_for_url("https://www.arabam.com/ikinci-el/otomobil")
    assert site2 == "arabam.com"

    site3, sel3 = store.resolve_for_url("https://bilinmeyensite.org/ilanlar")
    assert site3 == "bilinmeyensite.org"
    assert isinstance(sel3["list"]["row"], list)


@pytest.mark.asyncio
async def test_detect_captcha() -> None:
    store = SelectorStore(WORKER_ROOT / "selectors.json")
    _, sel = store.resolve_for_url("https://example.com")
    indicators = sel["captcha_indicators"]

    cf_page = FakePage({
        "https://example.com/araclar": {
            "title": "Just a moment...",
            "elements": {"#challenge-form": [{"text": "Verify"}]},
        }
    })
    await cf_page.goto("https://example.com/araclar")
    hit, reason = await detect_captcha(cf_page, indicators)
    assert hit is True
    assert reason is not None

    normal_page = FakePage({
        "https://example.com/araclar": {
            "title": "2. El Araç İlanları",
            "elements": {"body": [{"text": "Normal ilan listesi"}]},
        }
    })
    await normal_page.goto("https://example.com/araclar")
    hit2, _ = await detect_captcha(normal_page, indicators)
    assert hit2 is False


# ---------------------------------------------------------------------------
# 2. Aşama 1 & Aşama 2 Scraper Akış Testleri
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_run_list_scan_two_pages_and_delays() -> None:
    store = SelectorStore(WORKER_ROOT / "selectors.json")
    callbacks = RecordingCallbackClient()
    sleep_calls: list[float] = []

    async def fake_sleep(seconds: float) -> None:
        sleep_calls.append(seconds)

    page1_url = "https://example.com/arama?page=1"
    page2_url = "https://example.com/arama?page=2"

    fake_page = FakePage({
        page1_url: {
            "title": "Arama Sayfa 1",
            "elements": {
                "tr.searchResultsItem": [
                    {
                        "children": {
                            ".classifiedTitle": [{"text": "2021 Golf 1.5 eTSI"}],
                            "a.classifiedTitle": [{"attrs": {"href": "/ilan/golf-1112223/detay"}}],
                            ".searchResultsPriceValue": [{"text": "1.250.000 TL"}],
                            ".searchResultsAttributeValue:nth-of-type(1)": [{"text": "2021"}],
                            ".searchResultsAttributeValue:nth-of-type(2)": [{"text": "45.000 km"}],
                            ".searchResultsLocationValue": [{"text": "İstanbul"}],
                        }
                    }
                ],
                "a.prevNextBut[title='Sonraki']": [{"attrs": {"href": "?page=2"}}],
            },
        },
        page2_url: {
            "title": "Arama Sayfa 2",
            "elements": {
                "tr.searchResultsItem": [
                    {
                        "children": {
                            ".classifiedTitle": [{"text": "2020 Corolla 1.8 Hybrid"}],
                            "a.classifiedTitle": [{"attrs": {"href": "/ilan/corolla-4445556/detay"}}],
                            ".searchResultsPriceValue": [{"text": "1.180.000 TL"}],
                            ".searchResultsAttributeValue:nth-of-type(1)": [{"text": "2020"}],
                            ".searchResultsAttributeValue:nth-of-type(2)": [{"text": "62.000 km"}],
                            ".searchResultsLocationValue": [{"text": "Ankara"}],
                        }
                    }
                ],
            },
        },
    })

    req = ScanListRequest(job_id="job-list-1", search_url=page1_url, max_pages=3)
    ctx = JobContext(
        WorkerJobState(job_id="job-list-1", worker_job_id="w-1", type="LIST_SCAN", total_pages=3)
    )
    test_settings = Settings(
        selectors_path=WORKER_ROOT / "selectors.json",
        list_delay_min=3.0,
        list_delay_max=6.0,
    )

    await run_list_scan(
        ctx,
        req,
        test_settings,
        store,
        callbacks,  # type: ignore[arg-type]
        session_factory=lambda **_: FakeSession(fake_page),
        sleep_fn=fake_sleep,
    )

    assert ctx.state.status == "COMPLETED"
    assert len(callbacks.batches) == 2
    assert callbacks.batches[0]["listings"][0]["price"] == 1250000
    assert callbacks.batches[1]["listings"][0]["km"] == 62000
    assert len(sleep_calls) == 1
    assert 3.0 <= sleep_calls[0] <= 6.0
    assert fake_page.scroll_calls >= 2


@pytest.mark.asyncio
async def test_run_detail_scan_and_captcha_pause_resume() -> None:
    store = SelectorStore(WORKER_ROOT / "selectors.json")
    callbacks = RecordingCallbackClient()
    sleep_calls: list[float] = []

    async def fake_sleep(seconds: float) -> None:
        sleep_calls.append(seconds)

    item_url = "https://example.com/ilan/test-9998887"
    visit_counter = {"n": 0}

    def dynamic_title() -> str:
        visit_counter["n"] += 1
        # İlk girişte CAPTCHA ekranı ver, resume sonrasında normal sayfaya dön
        return "Just a moment" if visit_counter["n"] == 1 else "2022 Civic Detay"

    fake_page = FakePage({
        item_url: {
            "title": dynamic_title,
            "elements": {
                ".car-damage-info": [{"text": "1 Boyalı, 0 Değişen"}],
                "[data-testid='tramer-info']": [{"text": "12.500 TL"}],
                "#classifiedDescription": [{"text": "Temiz aile aracı, servis bakımlı."}],
                ".classifiedInfo h3": [{"text": "1.340.000 TL"}],
                ".classifiedInfoList li": [
                    {
                        "children": {
                            "strong": [{"text": "Marka"}],
                            "span": [{"text": "Honda"}],
                        }
                    },
                    {
                        "children": {
                            "strong": [{"text": "Seri"}],
                            "span": [{"text": "Civic"}],
                        }
                    },
                    {
                        "children": {
                            "strong": [{"text": "Yıl"}],
                            "span": [{"text": "2022"}],
                        }
                    },
                    {
                        "children": {
                            "strong": [{"text": "KM"}],
                            "span": [{"text": "41.200"}],
                        }
                    },
                    {
                        "children": {
                            "strong": [{"text": "Yakıt"}],
                            "span": [{"text": "Benzin"}],
                        }
                    },
                    {
                        "children": {
                            "strong": [{"text": "Vites"}],
                            "span": [{"text": "Otomatik"}],
                        }
                    },
                    {
                        "children": {
                            "strong": [{"text": "Motor Gücü"}],
                            "span": [{"text": "182 hp"}],
                        }
                    },
                ],
            },
        }
    })

    req = ScanDetailsRequest(
        job_id="job-detail-1",
        items=[DetailScanItem(listing_id="lst-1", url=item_url)],
    )
    ctx = JobContext(
        WorkerJobState(job_id="job-detail-1", worker_job_id="w-2", type="DETAIL_SCAN", total_items=1)
    )
    test_settings = Settings(
        selectors_path=WORKER_ROOT / "selectors.json",
        auto_headful_on_captcha=False,
    )

    async def auto_resume_when_paused() -> None:
        for _ in range(50):
            if ctx.state.status == "PAUSED_CAPTCHA":
                ctx.resume()
                return
            await asyncio.sleep(0.01)

    resumer = asyncio.create_task(auto_resume_when_paused())
    await run_detail_scan(
        ctx,
        req,
        test_settings,
        store,
        callbacks,  # type: ignore[arg-type]
        session_factory=lambda **_: FakeSession(fake_page),
        sleep_fn=fake_sleep,
    )
    await resumer

    assert any(u.get("status") == "PAUSED_CAPTCHA" for u in callbacks.job_updates)
    assert ctx.state.status == "COMPLETED"
    assert len(callbacks.details) == 1
    detail_payload = callbacks.details[0]["details"]
    assert detail_payload["yakit"] == "Benzin"
    assert detail_payload["vites"] == "Otomatik"
    assert detail_payload["motor"] == "182 hp"
    assert detail_payload["km"] == 41200
    assert detail_payload["year"] == 2022
    assert detail_payload["brand"] == "Honda"
    assert detail_payload["model"] == "Civic"
    assert detail_payload["tramerAmount"] == 12500
    assert detail_payload["paintedCount"] == 1
    assert detail_payload["replacedCount"] == 0


# ---------------------------------------------------------------------------
# 3. FastAPI Endpoint Testleri
# ---------------------------------------------------------------------------
def test_fastapi_endpoints() -> None:
    app = create_app()

    # TestClient içinde arka plan tarayıcı başlatmamak için enqueue metotlarını izle
    dispatched: list[str] = []

    def stub_enqueue_list(req: ScanListRequest) -> WorkerJobState:
        dispatched.append(req.job_id)
        state = WorkerJobState(
            job_id=req.job_id,
            worker_job_id="w-stub-1",
            type="LIST_SCAN",
            status="PAUSED_CAPTCHA",
            total_pages=req.max_pages,
            status_message="Test beklemede",
        )
        app.state.job_manager._jobs[req.job_id] = JobContext(state)
        return state

    app.state.job_manager.enqueue_list_scan = stub_enqueue_list  # type: ignore[method-assign]

    with TestClient(app) as client:
        h = client.get("/health")
        assert h.status_code == 200
        assert h.json()["status"] == "ok"
        assert h.json()["selectors_loaded"] is True

        sel = client.get("/selectors")
        assert sel.status_code == 200
        assert "sahibinden.com" in sel.json()

        scan = client.post(
            "/scan-list",
            json={"job_id": "api-job-1", "search_url": "https://example.com/arabalar", "max_pages": 2},
        )
        assert scan.status_code == 200
        assert scan.json()["accepted"] is True
        assert "api-job-1" in dispatched

        jobs = client.get("/jobs")
        assert jobs.status_code == 200
        assert len(jobs.json()) == 1

        resumed = client.post("/jobs/api-job-1/resume")
        assert resumed.status_code == 200

        cancelled = client.post("/jobs/api-job-1/cancel")
        assert cancelled.status_code == 200
