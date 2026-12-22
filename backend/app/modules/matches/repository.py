from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.modules.matches.models import Match
from app.modules.players.models import Player
from app.modules.scoring.models import Ball
from app.modules.teams.models import Team


async def list_matches(session: AsyncSession):
    home = aliased(Team)
    away = aliased(Team)
    query = (
        select(
            Match.id,
            Match.status,
            home.name.label("home_team"),
            away.name.label("away_team"),
            Match.overs_limit,
            Match.last_seq,
        )
        .join(home, home.code == Match.home_code)
        .join(away, away.code == Match.away_code)
        .order_by(Match.id)
    )
    return (await session.execute(query)).mappings().all()


async def balls_since(session: AsyncSession, match_id: str, since: int) -> list[dict] | None:
    query = select(Ball).where(Ball.match_id == match_id, Ball.seq > since).order_by(Ball.seq)
    events = [ball.event() for ball in await session.scalars(query)]
    if not events and await session.scalar(select(Match.id).where(Match.id == match_id)) is None:
        return None
    return events


async def scorecard(session: AsyncSession, match_id: str, cycle: int) -> dict | None:
    """Bound the initial scorecard to one simulation cycle, including its first innings."""
    statement = (
        select(Ball).where(Ball.match_id == match_id, Ball.cycle == cycle).order_by(Ball.seq)
    )
    balls = [ball.event() for ball in await session.scalars(statement)]
    if not balls:
        return None
    roster = (
        select(Team.code, Team.name, Player.id, Player.name)
        .join(Player, Player.team_code == Team.code)
        .join(Match, (Match.home_code == Team.code) | (Match.away_code == Team.code))
        .where(Match.id == match_id)
        .order_by(Team.code, Player.batting_order)
    )
    teams = {}
    for code, team, player_id, name in await session.execute(roster):
        side = teams.setdefault(code, {"code": code, "name": team, "players": []})
        side["players"].append({"id": player_id, "name": name})
    return {"teams": list(teams.values()), "balls": balls}
