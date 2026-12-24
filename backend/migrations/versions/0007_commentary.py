"""Queue and persist per-ball AI and fallback commentary."""

import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"


def upgrade() -> None:
    op.create_table(
        "ball_commentary",
        sa.Column("match_id", sa.String(64), primary_key=True),
        sa.Column("seq", sa.BigInteger(), primary_key=True),
        sa.Column("status", sa.String(12), nullable=False, server_default="pending"),
        sa.Column("source", sa.String(12), nullable=True),
        sa.Column("text", sa.String(280), nullable=True),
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
        sa.Column("pending_publish", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.ForeignKeyConstraint(
            ["match_id", "seq"],
            ["krikbuzz.balls.match_id", "krikbuzz.balls.seq"],
            ondelete="CASCADE",
        ),
        sa.CheckConstraint("seq > 0", name="commentary_seq_positive"),
        sa.CheckConstraint(
            "status IN ('pending', 'processing', 'complete', 'fallback')",
            name="commentary_status_valid",
        ),
        sa.CheckConstraint("attempts >= 0", name="commentary_attempts_nonnegative"),
        sa.CheckConstraint(
            "(text IS NULL AND source IS NULL) OR "
            "(text IS NOT NULL AND btrim(text) <> '' AND source IN ('ai', 'fallback'))",
            name="commentary_text_source_valid",
        ),
        schema="krikbuzz",
    )
    op.create_index(
        "ix_commentary_due",
        "ball_commentary",
        ["next_attempt_at", "match_id", "seq"],
        schema="krikbuzz",
        postgresql_where=sa.text("status IN ('pending', 'processing')"),
    )
    op.create_index(
        "ix_commentary_pending_publish",
        "ball_commentary",
        ["match_id", "seq"],
        schema="krikbuzz",
        postgresql_where=sa.text("pending_publish"),
    )


def downgrade() -> None:
    op.drop_table("ball_commentary", schema="krikbuzz")
