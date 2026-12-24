from datetime import datetime

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    String,
)
from sqlalchemy import text as sql_text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base
from app.modules.matches.models import Match


class BallCommentary(Base):
    __tablename__ = "ball_commentary"
    __table_args__ = (
        ForeignKeyConstraint(
            ["match_id", "seq"],
            ["krikbuzz.balls.match_id", "krikbuzz.balls.seq"],
            ondelete="CASCADE",
        ),
        CheckConstraint("seq > 0", name="commentary_seq_positive"),
        CheckConstraint(
            "status IN ('pending', 'processing', 'complete', 'fallback')",
            name="commentary_status_valid",
        ),
        CheckConstraint("attempts >= 0", name="commentary_attempts_nonnegative"),
        CheckConstraint(
            "(text IS NULL AND source IS NULL) OR "
            "(text IS NOT NULL AND btrim(text) <> '' AND source IN ('ai', 'fallback'))",
            name="commentary_text_source_valid",
        ),
        Index(
            "ix_commentary_due",
            "next_attempt_at",
            "match_id",
            "seq",
            postgresql_where=sql_text("status IN ('pending', 'processing')"),
        ),
        Index(
            "ix_commentary_pending_publish",
            "match_id",
            "seq",
            postgresql_where=sql_text("pending_publish"),
        ),
    )

    match_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    seq: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    status: Mapped[str] = mapped_column(String(12), server_default="pending")
    source: Mapped[str | None] = mapped_column(String(12))
    text: Mapped[str | None] = mapped_column(String(280))
    model: Mapped[str | None] = mapped_column(String(80))
    attempts: Mapped[int] = mapped_column(server_default="0")
    last_error: Mapped[str | None] = mapped_column(String(64))
    next_attempt_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=sql_text("statement_timestamp()")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=sql_text("statement_timestamp()")
    )
    pending_publish: Mapped[bool] = mapped_column(server_default=sql_text("false"))


class InningsSummary(Base):
    __tablename__ = "innings_summaries"
    __table_args__ = (
        ForeignKeyConstraint(
            ["match_id", "completed_seq"],
            ["krikbuzz.balls.match_id", "krikbuzz.balls.seq"],
            ondelete="CASCADE",
        ),
        CheckConstraint("cycle > 0", name="summary_cycle_positive"),
        CheckConstraint("innings IN (1, 2)", name="summary_innings_valid"),
        CheckConstraint("completed_seq > 0", name="summary_seq_positive"),
        CheckConstraint(
            "status IN ('pending', 'processing', 'complete', 'fallback')",
            name="summary_status_valid",
        ),
        CheckConstraint("attempts >= 0", name="summary_attempts_nonnegative"),
        CheckConstraint(
            "(highlights IS NULL AND source IS NULL) OR "
            "(highlights IS NOT NULL AND jsonb_typeof(highlights) = 'array' "
            "AND jsonb_array_length(highlights) = 3 AND source IN ('ai', 'fallback'))",
            name="summary_highlights_valid",
        ),
        Index(
            "ix_summaries_due",
            "next_attempt_at",
            "match_id",
            "cycle",
            "innings",
            postgresql_where=sql_text("status IN ('pending', 'processing')"),
        ),
    )

    match_id: Mapped[str] = mapped_column(
        String(64), ForeignKey(Match.id, ondelete="CASCADE"), primary_key=True
    )
    cycle: Mapped[int] = mapped_column(primary_key=True)
    innings: Mapped[int] = mapped_column(primary_key=True)
    completed_seq: Mapped[int] = mapped_column(BigInteger)
    status: Mapped[str] = mapped_column(String(12), server_default="pending")
    source: Mapped[str | None] = mapped_column(String(12))
    highlights: Mapped[list[str] | None] = mapped_column(JSONB(none_as_null=True))
    model: Mapped[str | None] = mapped_column(String(80))
    attempts: Mapped[int] = mapped_column(server_default="0")
    last_error: Mapped[str | None] = mapped_column(String(64))
    next_attempt_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=sql_text("statement_timestamp()")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=sql_text("statement_timestamp()")
    )
