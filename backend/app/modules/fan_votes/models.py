from uuid import UUID

from sqlalchemy import CheckConstraint, ForeignKey, Index, String
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base
from app.modules.matches.models import Match
from app.modules.users.models import User


class FanVote(Base):
    __tablename__ = "fan_votes"
    __table_args__ = (
        CheckConstraint(
            "cycle > 0 AND ((innings = 0 AND over_number = 0 AND choice IN ('home','away')) "
            "OR (innings IN (1,2) AND over_number > 0 "
            "AND choice IN ('fire','clap','wow','heart')))",
            name="valid_fan_choice",
        ),
        Index("ix_fan_votes_user", "match_id", "cycle", "user_id"),
    )

    match_id: Mapped[str] = mapped_column(
        ForeignKey(Match.id, ondelete="CASCADE"), primary_key=True
    )
    cycle: Mapped[int] = mapped_column(primary_key=True)
    innings: Mapped[int] = mapped_column(primary_key=True)
    over_number: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[UUID] = mapped_column(ForeignKey(User.id), primary_key=True)
    choice: Mapped[str] = mapped_column(String(5))
