from datetime import datetime, timezone
from typing import Any, Literal
from pydantic import BaseModel, Field, HttpUrl

JobType = Literal["LIST_SCAN", "DETAIL_SCAN"]
JobStatus = Literal[
    "QUEUED",
    "RUNNING",
    "PAUSED_CAPTCHA",
    "COMPLETED",
    "FAILED",
    "CANCELLED",
]


class ScanListRequest(BaseModel):
    job_id: str = Field(..., min_length=1)
    search_url: HttpUrl
    max_pages: int = Field(default=3, ge=1, le=20)
    callback_base_url: str | None = None


class DetailScanItem(BaseModel):
    listing_id: str = Field(..., min_length=1)
    url: HttpUrl


class ScanDetailsRequest(BaseModel):
    job_id: str = Field(..., min_length=1)
    items: list[DetailScanItem] = Field(..., min_length=1, max_length=30)
    callback_base_url: str | None = None


class JobDispatchResponse(BaseModel):
    accepted: bool = True
    worker_job_id: str
    message: str


class WorkerJobState(BaseModel):
    job_id: str
    worker_job_id: str
    type: JobType
    status: JobStatus = "QUEUED"
    current_page: int = 0
    total_pages: int = 0
    processed_items: int = 0
    total_items: int = 0
    status_message: str | None = None
    error_message: str | None = None
    paused_url: str | None = None
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class ParsedListing(BaseModel):
    externalId: str | None = None
    url: str
    title: str
    price: int
    currency: str = "TRY"
    year: int | None = None
    km: int | None = None
    location: str | None = None
    thumbnailUrl: str | None = None
    brand: str | None = None
    model: str | None = None


class ParsedDetails(BaseModel):
    boya_degisen: dict[str, Any] | str | None = None
    paintedCount: int | None = None
    replacedCount: int | None = None
    tramer: str | None = None
    tramerAmount: int | None = None
    yakit: str | None = None
    vites: str | None = None
    motor: str | None = None
    aciklama: str | None = None
    price: int | None = None
    rawDetails: dict[str, Any] | None = None
