import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from redis.exceptions import RedisError
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.core.config import get_settings
from app.database.session import create_engine
from app.infrastructure.redis.client import create_redis_client
from app.modules.matches.router import router as matches_router


def create_app() -> FastAPI:
    settings = get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        engine = create_engine(settings) if settings.database_url else None
        app.state.sessions = async_sessionmaker(engine, expire_on_commit=False) if engine else None
        redis = create_redis_client(settings)
        app.state.redis = redis
        try:
            yield
        finally:
            if engine is not None:
                await engine.dispose()
            if redis is not None:
                await redis.aclose()

    app = FastAPI(title="Krikbuzz Live", version="0.1.0", lifespan=lifespan)
    app.include_router(matches_router)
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
