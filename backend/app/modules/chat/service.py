from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.providers.base import Classifier
from app.ai.services.moderation import moderate
from app.infrastructure.redis.chat_limit import LimitUnavailable, limit_chat
from app.modules.auth.schemas import Profile
from app.modules.chat import repository
from app.modules.chat.schemas import ChatEvent
from app.realtime.broadcaster import publish_chat
from app.realtime.match_rooms import MatchHub


class MatchNotFound(Exception):
    pass


async def send_message(
    session: AsyncSession,
    match_id: str,
    user: Profile,
    text: str,
    *,
    redis: Redis | None,
    provider: Classifier | None,
    hub: MatchHub,
) -> ChatEvent:
    async with session.begin():
        if await repository.cursor(session, match_id) is None:
            raise MatchNotFound

    # Release the connection before either external request.
    if redis is None:
        raise LimitUnavailable
    await limit_chat(redis, user.id)
    await moderate(provider, text)

    async with session.begin():
        event = await repository.append(session, match_id, user, text)

    hub.notify(match_id, event.seq)
    await publish_chat(redis, match_id, event.seq)
    return event
