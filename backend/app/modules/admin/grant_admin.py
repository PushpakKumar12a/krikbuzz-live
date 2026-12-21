"""Promote an existing profile by its verified Supabase user UUID."""

import argparse
import asyncio
from uuid import UUID

from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import get_settings
from app.database.session import create_engine
from app.modules.users.models import User


async def grant_admin(session: AsyncSession, user_id: UUID) -> None:
    statement = update(User).where(User.id == user_id).values(role="admin").returning(User.id)
    if await session.scalar(statement) is None:
        raise ValueError("No matching profile. The user must sign in first.")


async def main(user_id: UUID) -> None:
    engine = create_engine(get_settings())
    try:
        async with async_sessionmaker(engine).begin() as session:
            await grant_admin(session, user_id)
    finally:
        await engine.dispose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("user_id", type=UUID)
    args = parser.parse_args()
    try:
        asyncio.run(main(args.user_id))
    except ValueError as exc:
        parser.error(str(exc))
    print("Admin role assigned.")
