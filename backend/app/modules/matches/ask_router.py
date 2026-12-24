import unicodedata
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.exceptions import ProviderUnavailable
from app.ai.services.question_answering import answer_question
from app.ai.tools.match_stats import DeliveryRecord, MatchSnapshot, build_snapshot
from app.core.dependencies import get_session
from app.modules.auth.dependencies import current_user
from app.modules.auth.schemas import Profile
from app.modules.matches.models import Match
from app.modules.players.models import Player
from app.modules.scoring.domain import Team
from app.modules.scoring.models import Ball
from app.modules.teams.models import Team as TeamRow

router = APIRouter(prefix="/api/matches", tags=["ask"])
Session = Annotated[AsyncSession, Depends(get_session)]


class AskRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)

    question: str = Field(min_length=1, max_length=300, repr=False)

    @field_validator("question")
    @classmethod
    def clean_question(cls, value: str) -> str:
        if any(
            (unicodedata.category(c)[0] == "C" and c not in "\u200c\u200d")
            or unicodedata.category(c) in {"Zl", "Zp"}
            for c in value
        ):
            raise ValueError("Unsupported characters")
        text = unicodedata.normalize("NFC", value.strip())
        if not text.strip("\u200c\u200d ") or len(text) > 300:
            raise ValueError("Invalid question")
        return text


class AskResponse(BaseModel):
    answer: str


async def load_snapshot(
    session: AsyncSession, match_id: str, *, cycle: int | None = None
) -> MatchSnapshot | None:
    match = await session.get(Match, match_id)
    if match is None:
        return None
    team_rows = (
        await session.execute(
            select(TeamRow.code, TeamRow.name).where(
                TeamRow.code.in_([match.home_code, match.away_code])
            )
        )
    ).all()
    team_names = dict(team_rows)
    player_rows = (
        await session.execute(
            select(Player.team_code, Player.id, Player.name)
            .where(Player.team_code.in_([match.home_code, match.away_code]))
            .order_by(Player.batting_order)
        )
    ).all()
    player_names = {pid: name for _, pid, name in player_rows}
    home = Team(
        match.home_code, tuple(pid for code, pid, _ in player_rows if code == match.home_code)
    )
    away = Team(
        match.away_code, tuple(pid for code, pid, _ in player_rows if code == match.away_code)
    )

    if not match.last_seq:
        return build_snapshot(
            cycle=1,
            home=home,
            away=away,
            overs_limit=match.overs_limit,
            team_names=team_names,
            player_names=player_names,
            records=[],
        )

    if cycle is None:
        cycle = await session.scalar(
            select(Ball.cycle).where(Ball.match_id == match_id, Ball.seq == match.last_seq)
        )
        if cycle is None:
            raise ValueError("Missing latest delivery")
    balls = await session.scalars(
        select(Ball).where(Ball.match_id == match_id, Ball.cycle == cycle).order_by(Ball.seq)
    )
    records = [
        DeliveryRecord(
            innings=ball.innings,
            over_number=ball.over_number,
            batting_team=ball.details["batting_team"],
            bowler_id=ball.details["bowler_id"],
            bat_runs=ball.details["bat_runs"],
            wides=ball.details["extras"]["wides"],
            no_balls=ball.details["extras"]["no_balls"],
            byes=ball.details["extras"]["byes"],
            leg_byes=ball.details["extras"]["leg_byes"],
            wicket=ball.details.get("wicket"),
            dismissed_id=ball.details.get("dismissed_id"),
        )
        for ball in balls
    ]
    return build_snapshot(
        cycle=cycle,
        home=home,
        away=away,
        overs_limit=match.overs_limit,
        team_names=team_names,
        player_names=player_names,
        records=records,
    )


@router.post("/{match_id}/ask")
async def ask_match(
    match_id: str,
    body: AskRequest,
    request: Request,
    response: Response,
    _user: Annotated[Profile, Depends(current_user)],
    session: Session,
) -> AskResponse:
    response.headers["Cache-Control"] = "no-store"
    try:
        snapshot = await load_snapshot(session, match_id)
    except (SQLAlchemyError, OSError, ValueError):
        raise HTTPException(503, "Match data unavailable") from None
    finally:
        # Release the DB connection before waiting on the external AI provider.
        await session.close()
    if snapshot is None:
        raise HTTPException(404, "Match not found")
    try:
        answer = await answer_question(request.app.state.ai, snapshot, body.question)
    except ProviderUnavailable:
        raise HTTPException(503, "Match Q&A unavailable. Please try again later.") from None
    return AskResponse(answer=answer)
