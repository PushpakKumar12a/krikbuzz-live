import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from redis.exceptions import RedisError

from app.core.config import get_settings
from app.infrastructure.redis.client import create_redis_client


def create_app() -> FastAPI:
    settings = get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        redis = create_redis_client(settings)
        app.state.redis = redis
        try:
            yield
        finally:
            if redis is not None:
                await redis.aclose()

    app = FastAPI(title="Krikbuzz Live", version="0.1.0", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET", "POST"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @app.get("/api/health", tags=["health"])
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/api/ready/redis", tags=["health"])
    async def redis_readiness(request: Request) -> dict[str, str]:
        redis = request.app.state.redis
        if redis is not None:
            try:
                async with asyncio.timeout(3):
                    if await redis.ping():
                        return {"status": "ok"}
            except (RedisError, OSError):
                pass
        raise HTTPException(status_code=503, detail="Redis unavailable")

    return app


app = create_app()
