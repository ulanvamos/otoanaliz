import asyncio
import logging
from typing import Any
import httpx

logger = logging.getLogger(__name__)


class CallbackClient:
    """Next.js (`/web`) API rotalarına geri bildirim ve veri gönderir."""

    def __init__(self, default_base_url: str, timeout: float = 10.0) -> None:
        self.default_base_url = default_base_url.rstrip("/")
        self.timeout = timeout

    def _resolve_base(self, override: str | None) -> str:
        return (override or self.default_base_url).rstrip("/")

    async def _post_json(self, url: str, payload: dict[str, Any]) -> dict[str, Any] | None:
        for attempt in range(2):
            try:
                async with httpx.AsyncClient(timeout=self.timeout) as client:
                    res = await client.post(url, json=payload)
                    res.raise_for_status()
                    return res.json()
            except Exception as exc:
                logger.warning("POST %s başarısız (deneme %d/2): %s", url, attempt + 1, exc)
                if attempt == 0:
                    await asyncio.sleep(0.5)
        return None

    async def _patch_json(self, url: str, payload: dict[str, Any]) -> dict[str, Any] | None:
        for attempt in range(2):
            try:
                async with httpx.AsyncClient(timeout=self.timeout) as client:
                    res = await client.patch(url, json=payload)
                    res.raise_for_status()
                    return res.json()
            except Exception as exc:
                logger.warning("PATCH %s başarısız (deneme %d/2): %s", url, attempt + 1, exc)
                if attempt == 0:
                    await asyncio.sleep(0.5)
        return None

    async def send_list_batch(
        self,
        base_url: str | None,
        job_id: str,
        source_site: str,
        page: int,
        total_pages: int,
        listings: list[dict[str, Any]],
    ) -> dict[str, Any] | None:
        target = f"{self._resolve_base(base_url)}/api/listings/ingest"
        return await self._post_json(
            target,
            {
                "jobId": job_id,
                "sourceSite": source_site,
                "page": page,
                "totalPages": total_pages,
                "listings": listings,
            },
        )

    async def send_listing_details(
        self,
        base_url: str | None,
        listing_id: str,
        job_id: str,
        details: dict[str, Any],
    ) -> dict[str, Any] | None:
        target = f"{self._resolve_base(base_url)}/api/listings/{listing_id}/details"
        payload = {"jobId": job_id, **details}
        return await self._post_json(target, payload)

    async def update_job(
        self,
        base_url: str | None,
        job_id: str,
        payload: dict[str, Any],
    ) -> dict[str, Any] | None:
        target = f"{self._resolve_base(base_url)}/api/jobs/{job_id}"
        return await self._patch_json(target, payload)
