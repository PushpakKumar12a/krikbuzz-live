"""Cycle-specific predictions and their atomic settlement."""

import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"


def upgrade() -> None:
    op.create_table(
        "predictions",
        sa.Column("match_id", sa.String(64), nullable=False),
        sa.Column("cycle", sa.Integer(), nullable=False),
        sa.Column("innings", sa.Integer(), nullable=False),
        sa.Column("over_number", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("bucket", sa.String(5), nullable=False),
        sa.Column(
            "submitted_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.statement_timestamp(),
            nullable=False,
        ),
        sa.Column("settled_seq", sa.BigInteger()),
        sa.Column("actual_runs", sa.Integer()),
        sa.Column("points", sa.SmallInteger()),
        sa.PrimaryKeyConstraint("match_id", "cycle", "innings", "over_number", "user_id"),
        sa.ForeignKeyConstraint(["match_id"], ["krikbuzz.matches.id"]),
        sa.ForeignKeyConstraint(["user_id"], ["krikbuzz.users.id"]),
        sa.ForeignKeyConstraint(
            ["match_id", "settled_seq"], ["krikbuzz.balls.match_id", "krikbuzz.balls.seq"]
        ),
        sa.CheckConstraint(
            "cycle > 0 AND innings IN (1, 2) AND over_number > 0", name="prediction_position"
        ),
        sa.CheckConstraint("bucket IN ('0-5', '6-10', '11+')", name="prediction_bucket"),
        sa.CheckConstraint(
            "(actual_runs IS NULL AND points IS NULL) OR "
            "(settled_seq IS NOT NULL AND actual_runs IS NOT NULL AND actual_runs >= 0 "
            "AND points IS NOT NULL AND points IN (0, 3, 10))",
            name="prediction_outcome",
        ),
        schema="krikbuzz",
    )
    op.create_index(
        "ix_predictions_cycle_user",
        "predictions",
        ["match_id", "cycle", "user_id"],
        schema="krikbuzz",
    )


def downgrade() -> None:
    op.drop_table("predictions", schema="krikbuzz")
