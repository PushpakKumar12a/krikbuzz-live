from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.modules.matches.models import Match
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
