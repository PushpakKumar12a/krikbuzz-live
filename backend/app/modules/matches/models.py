from datetime import datetime

from sqlalchemy import BigInteger, CheckConstraint, DateTime, ForeignKey, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base
from app.modules.teams.models import Team


class Match(Base):
    __tablename__ = "matches"
    __table_args__ = (
        CheckConstraint("home_code <> away_code", name="distinct_opponents"),
        CheckConstraint("overs_limit > 0", name="positive_overs"),
        CheckConstraint("last_seq >= 0", name="nonnegative_sequence"),
        CheckConstraint("status IN ('scheduled', 'live', 'completed')", name="match_status"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    home_code: Mapped[str] = mapped_column(ForeignKey(Team.code))
    away_code: Mapped[str] = mapped_column(ForeignKey(Team.code))
    overs_limit: Mapped[int]
    last_seq: Mapped[int] = mapped_column(BigInteger, server_default="0")
    status: Mapped[str] = mapped_column(String(16), server_default="scheduled")
    simulation: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    last_ball_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
