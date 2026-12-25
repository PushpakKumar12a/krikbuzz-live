from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Identity,
    Index,
    String,
)
from sqlalchemy import text as sql_text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base
from app.modules.matches.models import Match
from app.modules.users.models import User


class PushSubscription(Base):
    __tablename__ = "push_subscriptions"
    __table_args__ = (
        CheckConstraint("endpoint LIKE 'https://%'", name="push_endpoint_https"),
        CheckConstraint("btrim(p256dh) <> ''", name="push_p256dh_present"),
        CheckConstraint("btrim(auth) <> ''", name="push_auth_present"),
        Index("ix_push_subscriptions_user", "user_id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    user_id: Mapped[UUID] = mapped_column(ForeignKey(User.id, ondelete="CASCADE"))
    endpoint: Mapped[str] = mapped_column(String(1024), unique=True)
    p256dh: Mapped[str] = mapped_column(String(256))
    auth: Mapped[str] = mapped_column(String(128))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=sql_text("statement_timestamp()")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=sql_text("statement_timestamp()")
    )


class PushPreference(Base):
    __tablename__ = "push_preferences"
    __table_args__ = (
        Index(
            "ix_push_preferences_match_enabled",
            "match_id",
            "subscription_id",
            postgresql_where=sql_text("enabled"),
        ),
    )

    subscription_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey(PushSubscription.id, ondelete="CASCADE"), primary_key=True
    )
    match_id: Mapped[str] = mapped_column(
        String(64), ForeignKey(Match.id, ondelete="CASCADE"), primary_key=True
    )
    enabled: Mapped[bool] = mapped_column(Boolean, server_default=sql_text("true"))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=sql_text("statement_timestamp()")
    )


class PushDelivery(Base):
    __tablename__ = "push_deliveries"
    __table_args__ = (
        ForeignKeyConstraint(
            ["match_id", "seq"],
            ["krikbuzz.balls.match_id", "krikbuzz.balls.seq"],
            ondelete="CASCADE",
        ),
        CheckConstraint("seq > 0", name="push_delivery_seq_positive"),
        CheckConstraint(
            "status IN ('pending', 'processing', 'sent', 'failed')",
            name="push_delivery_status_valid",
        ),
        CheckConstraint("attempts >= 0", name="push_delivery_attempts_nonnegative"),
        Index(
            "ix_push_deliveries_due",
            "next_attempt_at",
            "match_id",
            "seq",
            "subscription_id",
            postgresql_where=sql_text("status IN ('pending', 'processing')"),
        ),
    )

    subscription_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey(PushSubscription.id, ondelete="CASCADE"), primary_key=True
    )
    match_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    seq: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    status: Mapped[str] = mapped_column(String(12), server_default="pending")
    attempts: Mapped[int] = mapped_column(server_default="0")
    last_error: Mapped[str | None] = mapped_column(String(64))
    next_attempt_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=sql_text("statement_timestamp()")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=sql_text("statement_timestamp()")
    )
