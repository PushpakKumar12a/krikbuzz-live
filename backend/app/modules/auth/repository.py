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
