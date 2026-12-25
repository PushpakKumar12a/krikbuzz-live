"""Store Web Push subscriptions, match alert preferences and wicket delivery queue."""

import sqlalchemy as sa
from alembic import op

revision = "0009"
down_revision = "0008"


def upgrade() -> None:
    op.create_table(
        "push_subscriptions",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("krikbuzz.users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("endpoint", sa.String(1024), nullable=False, unique=True),
        sa.Column("p256dh", sa.String(256), nullable=False),
        sa.Column("auth", sa.String(128), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("statement_timestamp()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("statement_timestamp()"),
        ),
        sa.CheckConstraint("endpoint LIKE 'https://%'", name="push_endpoint_https"),
        sa.CheckConstraint("btrim(p256dh) <> ''", name="push_p256dh_present"),
        sa.CheckConstraint("btrim(auth) <> ''", name="push_auth_present"),
        schema="krikbuzz",
    )
    op.create_index(
        "ix_push_subscriptions_user",
        "push_subscriptions",
        ["user_id"],
        schema="krikbuzz",
    )

    op.create_table(
        "push_preferences",
        sa.Column(
            "subscription_id",
            sa.BigInteger(),
            sa.ForeignKey("krikbuzz.push_subscriptions.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "match_id",
            sa.String(64),
            sa.ForeignKey("krikbuzz.matches.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("statement_timestamp()"),
        ),
        schema="krikbuzz",
    )
    op.create_index(
        "ix_push_preferences_match_enabled",
        "push_preferences",
        ["match_id", "subscription_id"],
        schema="krikbuzz",
        postgresql_where=sa.text("enabled"),
    )

    op.create_table(
        "push_deliveries",
        sa.Column(
            "subscription_id",
            sa.BigInteger(),
            sa.ForeignKey("krikbuzz.push_subscriptions.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("match_id", sa.String(64), primary_key=True),
        sa.Column("seq", sa.BigInteger(), primary_key=True),
        sa.Column("status", sa.String(12), nullable=False, server_default="pending"),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_error", sa.String(64), nullable=True),
        sa.Column(
            "next_attempt_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("statement_timestamp()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("statement_timestamp()"),
        ),
        sa.ForeignKeyConstraint(
            ["match_id", "seq"],
            ["krikbuzz.balls.match_id", "krikbuzz.balls.seq"],
            ondelete="CASCADE",
        ),
        sa.CheckConstraint("seq > 0", name="push_delivery_seq_positive"),
        sa.CheckConstraint(
            "status IN ('pending', 'processing', 'sent', 'failed')",
            name="push_delivery_status_valid",
        ),
        sa.CheckConstraint("attempts >= 0", name="push_delivery_attempts_nonnegative"),
        schema="krikbuzz",
    )
    op.create_index(
        "ix_push_deliveries_due",
        "push_deliveries",
        ["next_attempt_at", "match_id", "seq", "subscription_id"],
        schema="krikbuzz",
        postgresql_where=sa.text("status IN ('pending', 'processing')"),
    )


def downgrade() -> None:
    op.drop_table("push_deliveries", schema="krikbuzz")
    op.drop_table("push_preferences", schema="krikbuzz")
    op.drop_table("push_subscriptions", schema="krikbuzz")
