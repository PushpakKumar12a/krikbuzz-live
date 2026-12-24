"""Persist one three-highlight summary per completed innings and match cycle."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0008"
down_revision = "0007"


def upgrade() -> None:
    op.create_table(
        "innings_summaries",
        sa.Column(
            "match_id",
            sa.String(64),
            sa.ForeignKey("krikbuzz.matches.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("cycle", sa.Integer(), primary_key=True),
        sa.Column("innings", sa.Integer(), primary_key=True),
        sa.Column("completed_seq", sa.BigInteger(), nullable=False),
        sa.Column("status", sa.String(12), nullable=False, server_default="pending"),
        sa.Column("source", sa.String(12), nullable=True),
        sa.Column("highlights", JSONB(none_as_null=True), nullable=True),
        sa.Column("model", sa.String(80), nullable=True),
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
            ["match_id", "completed_seq"],
            ["krikbuzz.balls.match_id", "krikbuzz.balls.seq"],
            ondelete="CASCADE",
        ),
        sa.CheckConstraint("cycle > 0", name="summary_cycle_positive"),
        sa.CheckConstraint("innings IN (1, 2)", name="summary_innings_valid"),
        sa.CheckConstraint("completed_seq > 0", name="summary_seq_positive"),
        sa.CheckConstraint(
            "status IN ('pending', 'processing', 'complete', 'fallback')",
            name="summary_status_valid",
        ),
        sa.CheckConstraint("attempts >= 0", name="summary_attempts_nonnegative"),
        sa.CheckConstraint(
            "(highlights IS NULL AND source IS NULL) OR "
            "(highlights IS NOT NULL AND jsonb_typeof(highlights) = 'array' "
            "AND jsonb_array_length(highlights) = 3 AND source IN ('ai', 'fallback'))",
            name="summary_highlights_valid",
        ),
        schema="krikbuzz",
    )
    op.create_index(
        "ix_summaries_due",
        "innings_summaries",
        ["next_attempt_at", "match_id", "cycle", "innings"],
        schema="krikbuzz",
        postgresql_where=sa.text("status IN ('pending', 'processing')"),
    )


def downgrade() -> None:
    op.drop_table("innings_summaries", schema="krikbuzz")
