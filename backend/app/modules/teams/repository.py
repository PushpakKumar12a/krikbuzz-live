from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.players.models import Player
from app.modules.teams.models import Team


async def list_teams(session: AsyncSession):
    query = (
        select(Team.code, Team.name, Player.name.label("player"))
        .outerjoin(Player, Player.team_code == Team.code)
        .order_by(Team.name, Player.batting_order)
    )
    teams: dict[str, dict] = {}
    for code, name, player in await session.execute(query):
        team = teams.setdefault(code, {"code": code, "name": name, "players": []})
        if player is not None:
            team["players"].append(player)
    return list(teams.values())
