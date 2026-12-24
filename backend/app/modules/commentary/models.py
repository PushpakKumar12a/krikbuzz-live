from datetime import datetime

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKeyConstraint,
    Index,
    String,
)
from sqlalchemy import text as sql_text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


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
