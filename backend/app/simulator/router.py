from secrets import compare_digest
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.exc import SQLAlchemyError

from app.modules.auth.dependencies import get_token
from app.simulator.coordinator import MatchNotFound
from app.simulator.runner import run_demo
from app.workers.push_worker import create_sender_from_settings

router = APIRouter()
RUN_SECONDS = 75


@router.post("/api/internal/simulator", include_in_schema=False)
async def scheduled_demo(request: Request, token: Annotated[str, Depends(get_token)]):
    secret = request.app.state.simulator_secret
    if secret is None or not compare_digest(token.encode(), secret.get_secret_value().encode()):
        raise HTTPException(403, "Scheduler access required")
    sessions = request.app.state.sessions
    if sessions is None:
        raise HTTPException(503, "Database unavailable")
    push_sender = create_sender_from_settings()
    try:
        count = await run_demo(
            sessions,
            redis=request.app.state.redis,
            push_sender=push_sender,
            duration=RUN_SECONDS,
        )
    except (MatchNotFound, SQLAlchemyError, OSError, ValueError):
        raise HTTPException(503, "Simulation unavailable") from None
    return {"committed": count}
