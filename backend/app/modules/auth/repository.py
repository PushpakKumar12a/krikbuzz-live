from uuid import UUID

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.users.models import User


async def get_or_create_user(session: AsyncSession, user_id: UUID, name: str) -> User:
    existing = await session.get(User, user_id)
    if existing is not None:
        return existing

    # A concurrent first login may already have inserted the profile.
    await session.execute(
        insert(User).values(id=user_id, name=name).on_conflict_do_nothing(index_elements=["id"])
    )
    return await session.get_one(User, user_id)


async def update_user_name(session: AsyncSession, user_id: UUID, name: str) -> User:
    existing = await session.get(User, user_id)
    if existing is None:
        return await get_or_create_user(session, user_id, name)
    existing.name = name
    await session.flush()
    return existing
