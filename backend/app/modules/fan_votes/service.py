from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.fan_votes.repository import Closed, record
from app.modules.fan_votes.schemas import Vote
from app.realtime.broadcaster import publish_votes
from app.realtime.match_rooms import MatchHub


async def cast_vote(
    session: AsyncSession, match_id: str, user_id: UUID, vote: Vote, hub: MatchHub
) -> None:
    async with session.begin():
        if not await record(session, match_id, user_id, vote):
            raise Closed
    hub.notify_votes(match_id)
    if hub.redis is not None:
        await publish_votes(hub.redis, match_id)
