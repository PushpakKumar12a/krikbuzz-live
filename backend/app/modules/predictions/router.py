from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_session
from app.modules.auth.dependencies import current_user
from app.modules.auth.schemas import Profile
from app.modules.predictions.domain import Bucket, Window
from app.modules.predictions.repository import (
    InconsistentMatch,
    MatchNotFound,
    WindowClosed,
    open_window,
)
from app.modules.predictions.service import DuplicatePrediction, submit_prediction

router = APIRouter(prefix="/api/matches", tags=["predictions"])
Session = Annotated[AsyncSession, Depends(get_session)]


class PredictionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    innings: int = Field(strict=True, ge=1, le=2)
    over: int = Field(strict=True, ge=1, le=2**31 - 1)
    bucket: Bucket


class PredictionReceipt(PredictionRequest):
    cycle: int


@router.get("/{match_id}/prediction-window")
async def prediction_window(match_id: str, response: Response, session: Session) -> Window:
    """The next unstarted over. A submission rechecks this window under lock."""
    response.headers["Cache-Control"] = "no-store"
    try:
        return await open_window(session, match_id)
    except MatchNotFound:
        raise HTTPException(404, "Match not found") from None
    except WindowClosed:
        raise HTTPException(409, "Predictions are closed") from None
    except (InconsistentMatch, SQLAlchemyError, OSError):
        raise HTTPException(503, "Predictions unavailable") from None


@router.post("/{match_id}/predictions")
async def predict(
    match_id: str,
    body: PredictionRequest,
    response: Response,
    user: Annotated[Profile, Depends(current_user)],
    session: Session,
    cycle: Annotated[int | None, Query(ge=1, le=2**31 - 1)] = None,
) -> PredictionReceipt:
    """Submit once. Optionally pin the cycle to reject stale browser submissions."""
    response.headers["Cache-Control"] = "no-store"
    try:
        window = await submit_prediction(
            session,
            match_id,
            user.id,
            innings=body.innings,
            over=body.over,
            bucket=body.bucket,
            cycle=cycle,
        )
    except MatchNotFound:
        raise HTTPException(404, "Match not found") from None
    except WindowClosed:
        raise HTTPException(409, "This prediction window is not open") from None
    except DuplicatePrediction:
        raise HTTPException(409, "Prediction already submitted") from None
    except (InconsistentMatch, SQLAlchemyError, OSError):
        raise HTTPException(503, "Predictions unavailable") from None
    return PredictionReceipt(
        cycle=window.cycle, innings=window.innings, over=window.over, bucket=body.bucket
    )
