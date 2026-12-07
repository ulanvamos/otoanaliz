from contextlib import asynccontextmanager
import logging
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from .callback_client import CallbackClient
from .config import settings
from .job_manager import JobManager
from .log_buffer import install_log_buffer, log_buffer
from .models import (
    JobDispatchResponse,
    ScanDetailsRequest,
    ScanListRequest,
    WorkerJobState,
)
from .selectors import SelectorStore

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
install_log_buffer()
logger = logging.getLogger(__name__)


def create_app() -> FastAPI:
    install_log_buffer()
    logger.info("OtoAnaliz Camoufox Worker başlatıldı.")

    selector_store = SelectorStore(settings.resolved_selectors_path())
    callback_client = CallbackClient(settings.web_api_base_url)
    job_manager = JobManager(settings, selector_store, callback_client)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        try:
            yield
        finally:
            await job_manager.shutdown()

    app = FastAPI(
        title="OtoAnaliz Camoufox Worker",
        version="0.2.0",
        description="2 aşamalı Camoufox arka plan araç ilan tarayıcı servisi",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://127.0.0.1:3000",
            "http://localhost:3000",
        ],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.state.job_manager = job_manager
    app.state.selector_store = selector_store

    @app.get("/health")
    async def health() -> dict[str, object]:
        selectors_loaded = False
        try:
            selector_store.load_all()
            selectors_loaded = True
        except Exception:
            selectors_loaded = False

        return {
            "status": "ok",
            "active_jobs": job_manager.active_job_count(),
            "profile_dir": str(settings.resolved_profile_dir()),
            "selectors_loaded": selectors_loaded,
        }

    @app.get("/selectors")
    async def get_selectors() -> dict[str, object]:
        try:
            return selector_store.load_all()
        except Exception as exc:
            raise HTTPException(status_code=500, detail=str(exc)) from exc

    @app.get("/logs")
    async def get_logs(
        limit: int = Query(default=150, ge=1, le=400),
        after_id: int = Query(default=0, ge=0),
    ) -> dict[str, object]:
        return {
            "ok": True,
            "logs": log_buffer.list_entries(limit=limit, after_id=after_id),
        }

    @app.delete("/logs")
    async def clear_logs() -> dict[str, object]:
        log_buffer.clear()
        logger.info("Worker log tamponu temizlendi.")
        return {"ok": True}

    @app.get("/jobs", response_model=list[WorkerJobState])
    async def list_jobs() -> list[WorkerJobState]:
        return job_manager.list_jobs()

    @app.get("/jobs/{job_id}", response_model=WorkerJobState)
    async def get_job(job_id: str) -> WorkerJobState:
        state = job_manager.get_job(job_id)
        if state is None:
            raise HTTPException(status_code=404, detail="İş bulunamadı.")
        return state

    @app.post("/scan-list", response_model=JobDispatchResponse)
    async def scan_list(req: ScanListRequest) -> JobDispatchResponse:
        state = job_manager.enqueue_list_scan(req)
        return JobDispatchResponse(
            accepted=True,
            worker_job_id=state.worker_job_id,
            message=state.status_message or "Liste taraması başlatıldı.",
        )

    @app.post("/scan-details", response_model=JobDispatchResponse)
    async def scan_details(req: ScanDetailsRequest) -> JobDispatchResponse:
        state = job_manager.enqueue_detail_scan(req)
        return JobDispatchResponse(
            accepted=True,
            worker_job_id=state.worker_job_id,
            message=state.status_message or "Detay taraması başlatıldı.",
        )

    @app.post("/jobs/{job_id}/resume", response_model=WorkerJobState)
    async def resume_job(job_id: str) -> WorkerJobState:
        state = job_manager.resume_job(job_id)
        if state is None:
            raise HTTPException(status_code=404, detail="Devam ettirilecek iş bulunamadı.")
        return state

    @app.post("/jobs/{job_id}/cancel", response_model=WorkerJobState)
    async def cancel_job(job_id: str) -> WorkerJobState:
        state = job_manager.cancel_job(job_id)
        if state is None:
            raise HTTPException(status_code=404, detail="İptal edilecek iş bulunamadı.")
        return state

    return app


app = create_app()
