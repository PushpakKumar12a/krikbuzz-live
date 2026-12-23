from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    SmallInteger,
    String,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base
from app.modules.matches.models import Match
from app.modules.scoring.models import Ball
from app.modules.users.models import User


class Prediction(Base):
    __tablename__ = "predictions"
    __table_args__ = (
        CheckConstraint(
            "cycle > 0 AND innings IN (1, 2) AND over_number > 0", name="prediction_position"
        ),
        CheckConstraint("bucket IN ('0-5', '6-10', '11+')", name="prediction_bucket"),
        CheckConstraint(
            "(actual_runs IS NULL AND points IS NULL) OR "
            "(settled_seq IS NOT NULL AND actual_runs IS NOT NULL AND actual_runs >= 0 "
            "AND points IS NOT NULL AND points IN (0, 3, 10))",
            name="prediction_outcome",
        ),
        ForeignKeyConstraint(["match_id", "settled_seq"], [Ball.match_id, Ball.seq]),
        Index("ix_predictions_cycle_user", "match_id", "cycle", "user_id"),
    )

    match_id: Mapped[str] = mapped_column(ForeignKey(Match.id), primary_key=True)
    cycle: Mapped[int] = mapped_column(primary_key=True)
    innings: Mapped[int] = mapped_column(primary_key=True)
    over_number: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[UUID] = mapped_column(ForeignKey(User.id), primary_key=True)
    bucket: Mapped[str] = mapped_column(String(5))
    submitted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.statement_timestamp()
    )
    # A terminal sequence with no points is a void, distinct from a scored miss (zero).
    settled_seq: Mapped[int | None] = mapped_column(BigInteger)
    actual_runs: Mapped[int | None]
    points: Mapped[int | None] = mapped_column(SmallInteger)
