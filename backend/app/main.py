import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from redis.exceptions import RedisError
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.ai.factory import create_provider
from app.core.config import get_settings
from app.database.session import create_engine
from app.infrastructure.redis.client import create_redis_client
from app.infrastructure.supabase import create_auth_client
from app.modules.admin.router import router as admin_router
from app.modules.auth.exceptions import AuthError
from app.modules.auth.router import router as auth_router
from app.modules.chat.router import router as chat_router
from app.modules.commentary.router import router as commentary_router
from app.modules.fan_votes.router import router as votes_router
from app.modules.leaderboard.router import router as leaderboard_router
from app.modules.matches.ask_router import router as ask_router
from app.modules.matches.router import router as matches_router
from app.modules.notifications.router import router as notifications_router
from app.modules.predictions.router import router as predictions_router
from app.modules.teams.router import router as teams_router
from app.realtime.match_rooms import MatchHub
from app.realtime.socketio_server import SocketGateway
from app.realtime.websocket import ConnectionLimit
from app.realtime.websocket import router as websocket_router
from app.simulator.router import router as simulator_router


def create_app() -> FastAPI:
    settings = get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        engine = create_engine(settings) if settings.database_url else None
        app.state.sessions = async_sessionmaker(engine, expire_on_commit=False) if engine else None
        redis = create_redis_client(settings)
        app.state.redis = redis
        auth_client = create_auth_client(settings)
        app.state.auth_client = auth_client
        moderator = create_provider(settings, model=settings.groq_moderation_model)
        ai = (
            moderator
            if settings.ai_model is None or settings.ai_model == settings.groq_moderation_model
            else create_provider(settings)
        )
        app.state.moderator = moderator
        app.state.ai = ai
        hub = MatchHub(app.state.sessions, redis)
        chat_hub = MatchHub(app.state.sessions, redis, chat=True)
        app.state.chat_hub = chat_hub
        gateway = SocketGateway(hub, chat_hub, settings.cors_origins)
        app.state.hub = hub
        app.state.socketio_app = gateway.app
        app.state.connection_limit = ConnectionLimit()
        try:
            yield
        finally:
            await gateway.close()
            await hub.close()
            await chat_hub.close()
            if ai is not None and ai is not moderator:
                await ai.aclose()
            if moderator is not None:
                await moderator.aclose()
            if auth_client is not None:
                await auth_client.aclose()
            if engine is not None:
                await engine.dispose()
            if redis is not None:
                await redis.aclose()

    app = FastAPI(title="Krikbuzz Live", version="0.1.0", lifespan=lifespan)
    app.state.frontend_origins = settings.cors_origins
    app.state.simulator_secret = settings.simulator_secret
    app.state.vapid_public_key = (
        settings.vapid_public_key
        if settings.vapid_public_key and settings.vapid_private_key and settings.vapid_subject
        else None
    )
    app.include_router(matches_router)
    app.include_router(ask_router)
    app.include_router(predictions_router)
    app.include_router(leaderboard_router)
    app.include_router(chat_router)
    app.include_router(commentary_router)
    app.include_router(notifications_router)
    app.include_router(votes_router)
    app.include_router(teams_router)
    app.include_router(auth_router)
    app.include_router(admin_router)
    app.include_router(simulator_router)
    app.include_router(websocket_router)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET", "POST"],
        allow_headers=["Authorization", "Content-Type"],
        expose_headers=["Retry-After"],
    )

    @app.exception_handler(AuthError)
    async def auth_error(request: Request, exc: AuthError) -> JSONResponse:
        headers = {"Cache-Control": "no-store"}
        if exc.status == 401:
            headers["WWW-Authenticate"] = "Bearer"
        if exc.retry_after:
            headers["Retry-After"] = str(exc.retry_after)
        return JSONResponse({"detail": exc.detail}, status_code=exc.status, headers=headers)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError):
        if request.url.path.endswith("/ask"):
            return JSONResponse(
                {"detail": "Invalid question input"},
                status_code=422,
                headers={"Cache-Control": "no-store"},
            )
        if request.url.path.endswith("/chat"):
            return JSONResponse(
                {"detail": "Invalid chat input"},
                status_code=422,
                headers={"Cache-Control": "no-store"},
            )
        if request.url.path.startswith("/api/auth/"):
            # FastAPI's default errors can include the submitted password or entire body.
            return JSONResponse(
                {"detail": "Invalid authentication input"},
                status_code=422,
                headers={"Cache-Control": "no-store"},
            )
        return await request_validation_exception_handler(request, exc)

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
