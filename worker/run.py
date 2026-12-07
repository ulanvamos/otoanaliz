import asyncio
import sys
import uvicorn

from app.config import settings


def main() -> None:
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsProactorEventLoopPolicy())

    uvicorn.run(
        "app.main:app",
        host=settings.worker_host,
        port=settings.worker_port,
        loop="asyncio",
        reload=False,
    )


if __name__ == "__main__":
    main()
