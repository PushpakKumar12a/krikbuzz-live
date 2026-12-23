from datetime import datetime
from uuid import UUID

from sqlalchemy import BigInteger, CheckConstraint, DateTime, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base
from app.modules.matches.models import Match
from app.modules.users.models import User


class ChatRoom(Base):
    """A separate counter keeps chat writers off the simulator's match lock."""

    __tablename__ = "chat_rooms"
    __table_args__ = (CheckConstraint("last_seq > 0", name="chat_cursor_positive"),)

    match_id: Mapped[str] = mapped_column(ForeignKey(Match.id), primary_key=True)
    last_seq: Mapped[int] = mapped_column(BigInteger)


class ChatMessage(Base):
    __tablename__ = "chat_messages"
    __table_args__ = (
        CheckConstraint("seq > 0", name="chat_sequence_positive"),
        CheckConstraint("btrim(text) <> ''", name="chat_text_present"),
    )

    match_id: Mapped[str] = mapped_column(ForeignKey(ChatRoom.match_id), primary_key=True)
    seq: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    user_id: Mapped[UUID] = mapped_column(ForeignKey(User.id))
    text: Mapped[str] = mapped_column(String(400))
    sent_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.statement_timestamp()
    )
