from datetime import datetime

from sqlalchemy import BigInteger, CheckConstraint, DateTime, ForeignKey, Index, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base
from app.modules.matches.models import Match


class Ball(Base):
    __tablename__ = "balls"
    __table_args__ = (
        CheckConstraint("seq > 0 AND cycle > 0 AND over_number > 0", name="positive_ball_position"),
        CheckConstraint("innings IN (1, 2)", name="valid_innings"),
        Index("ix_ball_over", "match_id", "cycle", "innings", "over_number", "seq"),
        Index("ix_pending_balls", "match_id", "seq", postgresql_where=text("pending_publish")),
    )

    match_id: Mapped[str] = mapped_column(ForeignKey(Match.id), primary_key=True)
    seq: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    cycle: Mapped[int]
    innings: Mapped[int]
    over_number: Mapped[int]
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    details: Mapped[dict] = mapped_column(JSONB)
    pending_publish: Mapped[bool] = mapped_column(server_default=text("true"))

    def event(self) -> dict:
        return {
            **self.details,
            "type": "ball",
            "match_id": self.match_id,
            "seq": self.seq,
            "cycle": self.cycle,
            "innings": self.innings,
            "over": self.over_number,
            "recorded_at": self.recorded_at.isoformat(),
        }
