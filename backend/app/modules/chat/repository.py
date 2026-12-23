from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.schemas import Profile
from app.modules.chat.models import ChatMessage, ChatRoom
from app.modules.chat.schemas import ChatEvent, ChatHistory
from app.modules.matches.models import Match
from app.modules.users.models import User


async def cursor(session: AsyncSession, match_id: str) -> int | None:
    return await session.scalar(
        select(func.coalesce(ChatRoom.last_seq, 0))
        .select_from(Match)
        .outerjoin(ChatRoom, ChatRoom.match_id == Match.id)
        .where(Match.id == match_id)
    )


async def append(session: AsyncSession, match_id: str, user: Profile, text: str) -> ChatEvent:
    # The upsert serializes only this room. Both writes roll back together without a gap.
    seq = await session.scalar(
        insert(ChatRoom)
        .values(match_id=match_id, last_seq=1)
        .on_conflict_do_update(
            index_elements=[ChatRoom.match_id], set_={"last_seq": ChatRoom.last_seq + 1}
        )
        .returning(ChatRoom.last_seq)
    )
    message = ChatMessage(match_id=match_id, seq=seq, user_id=user.id, text=text)
    session.add(message)
    await session.flush()
    return ChatEvent(match_id=match_id, seq=seq, name=user.name, text=text, sent_at=message.sent_at)


async def messages(
    session: AsyncSession,
    match_id: str,
    limit: int,
    *,
    after: int = 0,
    through: int | None = None,
    newest: bool = False,
) -> list[ChatEvent]:
    query = (
        select(ChatMessage, User.name)
        .join(User, User.id == ChatMessage.user_id)
        .where(ChatMessage.match_id == match_id, ChatMessage.seq > after)
    )
    if through is not None:
        query = query.where(ChatMessage.seq <= through)
    order = ChatMessage.seq.desc() if newest else ChatMessage.seq
    rows = await session.execute(query.order_by(order).limit(limit))
    return [
        ChatEvent(match_id=match_id, seq=m.seq, name=name, text=m.text, sent_at=m.sent_at)
        for m, name in rows
    ]


async def history(
    session: AsyncSession, match_id: str, before: int | None, limit: int
) -> ChatHistory | None:
    high = await cursor(session, match_id)
    if high is None:
        return None
    through = min(high, before - 1) if before else high
    page = await messages(session, match_id, limit + 1, through=through, newest=True)
    more = page[limit - 1].seq if len(page) > limit else None
    return ChatHistory(messages=page[:limit][::-1], next_before=more)
