import asyncio
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from uuid import uuid4

from .browser_manager import BrowserSession
from .callback_client import CallbackClient
from .config import Settings
from .models import ScanDetailsRequest, ScanListRequest, WorkerJobState
from .scraper import run_detail_scan, run_list_scan
from .selectors import SelectorStore

ACTIVE_STATUSES = {"QUEUED", "RUNNING", "PAUSED_CAPTCHA"}


class JobContext:
    """Tek bir arka plan tarama işinin durumunu ve duraklatma/iptal sinyallerini tutar."""

    def __init__(self, state: WorkerJobState) -> None:
        self.state = state
        self._resume_event = asyncio.Event()
        self._cancel_event = asyncio.Event()
        self.task: asyncio.Task[Any] | None = None

    def update_local(self, **kwargs: Any) -> None:
        for key, value in kwargs.items():
            if hasattr(self.state, key):
                setattr(self.state, key, value)
        self.state.updated_at = datetime.now(timezone.utc)

    def is_cancelled(self) -> bool:
        return self._cancel_event.is_set()

    async def wait_for_resume(self) -> bool:
        """PAUSED_CAPTCHA durumundan çıkılana kadar bekler; devam edilirse True, iptalde False döner."""
        self._resume_event.clear()
        resume_task = asyncio.create_task(self._resume_event.wait())
        cancel_task = asyncio.create_task(self._cancel_event.wait())
        done, pending = await asyncio.wait(
            {resume_task, cancel_task},
            return_when=asyncio.FIRST_COMPLETED,
        )
        for p in pending:
            p.cancel()
        if cancel_task in done or self._cancel_event.is_set():
            return False
        return True

    def resume(self) -> None:
        self._resume_event.set()

    def cancel(self) -> None:
        self._cancel_event.set()
        self._resume_event.set()


class _WarmSessionLease:
    """İşler arasında tarayıcıyı açık tutarak ~20 sn soğuk başlatma gecikmesini ortadan kaldırır."""

    def __init__(
        self,
        manager: "JobManager",
        profile_dir: Path,
        headless: bool,
        block_media: bool,
    ) -> None:
        self._manager = manager
        self._profile_dir = profile_dir
        self._headless = headless
        self._block_media = block_media
        self._session: BrowserSession | None = None

    async def __aenter__(self) -> BrowserSession:
        self._session = await self._manager.acquire_session(
            self._profile_dir, self._headless, self._block_media
        )
        return self._session

    async def __aexit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        if exc_type is not None and self._session is not None and not self._session.is_alive():
            await self._manager.reset_session()


class JobManager:
    """Kalıcı Camoufox profilinin çakışmaması için tarama işlerini sırayla yürütür."""

    def __init__(
        self,
        settings: Settings,
        selector_store: SelectorStore,
        callback_client: CallbackClient,
    ) -> None:
        self.settings = settings
        self.selector_store = selector_store
        self.callback_client = callback_client
        self._jobs: dict[str, JobContext] = {}
        self._browser_lock = asyncio.Lock()
        self._shared_session: BrowserSession | None = None

    async def acquire_session(
        self, profile_dir: Path, headless: bool, block_media: bool
    ) -> BrowserSession:
        if self._shared_session is not None and self._shared_session.is_alive():
            if self._shared_session.headless == headless:
                return self._shared_session
            await self._shared_session.switch_mode(headless=headless)
            return self._shared_session

        if self._shared_session is not None:
            await self._shared_session.close()
        self._shared_session = BrowserSession(
            profile_dir=profile_dir,
            headless=headless,
            block_media=block_media,
        )
        await self._shared_session.__aenter__()
        return self._shared_session

    async def reset_session(self) -> None:
        if self._shared_session is not None:
            try:
                await self._shared_session.close()
            finally:
                self._shared_session = None

    async def shutdown(self) -> None:
        await self.reset_session()

    def _session_factory(self, profile_dir: Path, headless: bool = True, **_: Any) -> _WarmSessionLease:
        return _WarmSessionLease(
            self,
            profile_dir=profile_dir,
            headless=headless,
            block_media=self.settings.block_heavy_media,
        )

    def get_job(self, job_id: str) -> WorkerJobState | None:
        ctx = self._jobs.get(job_id)
        return ctx.state if ctx else None

    def list_jobs(self) -> list[WorkerJobState]:
        return sorted(
            (ctx.state for ctx in self._jobs.values()),
            key=lambda s: s.updated_at,
            reverse=True,
        )

    def active_job_count(self) -> int:
        return sum(1 for ctx in self._jobs.values() if ctx.state.status in ACTIVE_STATUSES)

    def enqueue_list_scan(self, req: ScanListRequest) -> WorkerJobState:
        worker_job_id = f"w-{uuid4().hex[:12]}"
        state = WorkerJobState(
            job_id=req.job_id,
            worker_job_id=worker_job_id,
            type="LIST_SCAN",
            status="QUEUED",
            total_pages=req.max_pages,
            status_message=f"Sayfa 1/{req.max_pages} kuyruğa alındı...",
        )
        ctx = JobContext(state)
        self._jobs[req.job_id] = ctx

        async def _runner() -> None:
            async with self._browser_lock:
                await run_list_scan(
                    ctx,
                    req,
                    self.settings,
                    self.selector_store,
                    self.callback_client,
                    session_factory=self._session_factory,
                )

        ctx.task = asyncio.create_task(_runner())
        return state

    def enqueue_detail_scan(self, req: ScanDetailsRequest) -> WorkerJobState:
        worker_job_id = f"w-{uuid4().hex[:12]}"
        state = WorkerJobState(
            job_id=req.job_id,
            worker_job_id=worker_job_id,
            type="DETAIL_SCAN",
            status="QUEUED",
            total_items=len(req.items),
            status_message=f"{len(req.items)} ilan detay kuyruğuna alındı...",
        )
        ctx = JobContext(state)
        self._jobs[req.job_id] = ctx

        async def _runner() -> None:
            async with self._browser_lock:
                await run_detail_scan(
                    ctx,
                    req,
                    self.settings,
                    self.selector_store,
                    self.callback_client,
                    session_factory=self._session_factory,
                )

        ctx.task = asyncio.create_task(_runner())
        return state

    def resume_job(self, job_id: str) -> WorkerJobState | None:
        ctx = self._jobs.get(job_id)
        if not ctx:
            return None
        ctx.resume()
        return ctx.state

    def cancel_job(self, job_id: str) -> WorkerJobState | None:
        ctx = self._jobs.get(job_id)
        if not ctx:
            return None
        ctx.cancel()
        if ctx.state.status == "QUEUED":
            ctx.update_local(status="CANCELLED", status_message="İş iptal edildi.")
        return ctx.state
