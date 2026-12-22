"""Durable match checkpoint and ordered deliveries."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0002"
down_revision = "0001"


def upgrade() -> None:
    op.add_column("matches", sa.Column("simulation", JSONB()), schema="krikbuzz")
    op.add_column(
        "matches", sa.Column("last_ball_at", sa.DateTime(timezone=True)), schema="krikbuzz"
    )
    op.create_table(
        "balls",
        sa.Column("match_id", sa.String(64), sa.ForeignKey("krikbuzz.matches.id"), nullable=False),
        sa.Column("seq", sa.BigInteger(), nullable=False),
        sa.Column("cycle", sa.Integer(), nullable=False),
        sa.Column("innings", sa.Integer(), nullable=False),
        sa.Column("over_number", sa.Integer(), nullable=False),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("details", JSONB(), nullable=False),
        sa.PrimaryKeyConstraint("match_id", "seq"),
        sa.CheckConstraint(
            "seq > 0 AND cycle > 0 AND over_number > 0", name="positive_ball_position"
        ),
        sa.CheckConstraint("innings IN (1, 2)", name="valid_innings"),
        schema="krikbuzz",
    )
    op.create_index(
        "ix_ball_over",
        "balls",
        ["match_id", "cycle", "innings", "over_number", "seq"],
        schema="krikbuzz",
    )


def downgrade() -> None:
    op.drop_table("balls", schema="krikbuzz")
    op.drop_column("matches", "last_ball_at", schema="krikbuzz")
    op.drop_column("matches", "simulation", schema="krikbuzz")
