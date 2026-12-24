"""Store one team vote per match cycle and one emoji per over."""

import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"


def upgrade() -> None:
    op.create_table(
        "fan_votes",
        sa.Column(
            "match_id",
            sa.String(64),
            sa.ForeignKey("krikbuzz.matches.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("cycle", sa.Integer(), primary_key=True),
        sa.Column("innings", sa.Integer(), primary_key=True),
        sa.Column("over_number", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("krikbuzz.users.id"), primary_key=True),
        sa.Column("choice", sa.String(5), nullable=False),
        sa.CheckConstraint(
            "cycle > 0 AND ((innings = 0 AND over_number = 0 AND choice IN ('home','away')) "
            "OR (innings IN (1,2) AND over_number > 0 "
            "AND choice IN ('fire','clap','wow','heart')))",
            name="valid_fan_choice",
        ),
        schema="krikbuzz",
    )
    op.create_index(
        "ix_fan_votes_user", "fan_votes", ["match_id", "cycle", "user_id"], schema="krikbuzz"
    )


def downgrade() -> None:
    op.drop_table("fan_votes", schema="krikbuzz")
