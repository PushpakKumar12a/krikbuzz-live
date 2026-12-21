import asyncio

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import get_settings
from app.database.session import create_engine
from app.modules.matches.models import Match
from app.modules.players.models import Player
from app.modules.teams.models import Team

TEAMS = [
    {"code": "MBR", "name": "Mumbai Breakers"},
    {"code": "BLZ", "name": "Bengaluru Blaze"},
]
LINEUPS = {
    "MBR": [
        "Kabir Rao",
        "Amar Nair",
        "Rishi Shah",
        "Arun Patel",
        "Vijay Roy",
        "Samir Desai",
        "Aman Malik",
        "Jay Bose",
        "Dev Rana",
        "Omar Khan",
        "Viren Sen",
    ],
    "BLZ": [
        "Ishan Varma",
        "Neil Menon",
        "Karan Das",
        "Raghav Jain",
        "Arjun Kapoor",
        "Sahil Rao",
        "Nikhil Anand",
        "Ravi Reddy",
        "Yash Joshi",
        "Adil Ali",
        "Akash Kumar",
    ],
}


async def seed_demo(session: AsyncSession) -> None:
    await session.execute(
        insert(Team).values(TEAMS).on_conflict_do_nothing(index_elements=["code"])
    )
    players = [
        {"team_code": code, "name": name, "batting_order": position}
        for code, names in LINEUPS.items()
        for position, name in enumerate(names, start=1)
    ]
    await session.execute(
        insert(Player).values(players).on_conflict_do_nothing(constraint="team_batting_order")
    )
    await session.execute(
        insert(Match)
        .values(id="demo", home_code="MBR", away_code="BLZ", overs_limit=20)
        .on_conflict_do_nothing(index_elements=["id"])
    )


async def main() -> None:
    engine = create_engine(get_settings())
    try:
        async with async_sessionmaker(engine).begin() as session:
            await seed_demo(session)
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
