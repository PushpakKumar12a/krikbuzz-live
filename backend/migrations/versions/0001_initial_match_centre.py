"""initial match centre

Revision ID: 0001
Revises:
Create Date: 2026-12-21 18:55:34.626573

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0001"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "teams",
        sa.Column("code", sa.String(length=8), nullable=False),
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.CheckConstraint("btrim(name) <> ''", name="team_name_present"),
        sa.PrimaryKeyConstraint("code"),
        sa.UniqueConstraint("name"),
        schema="krikbuzz",
    )
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.Column("role", sa.String(length=16), server_default="fan", nullable=False),
        sa.CheckConstraint("btrim(name) <> ''", name="user_name_present"),
        sa.CheckConstraint("role IN ('fan', 'admin')", name="user_role"),
        sa.PrimaryKeyConstraint("id"),
        schema="krikbuzz",
    )
    op.create_table(
        "matches",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("home_code", sa.String(length=8), nullable=False),
        sa.Column("away_code", sa.String(length=8), nullable=False),
        sa.Column("overs_limit", sa.Integer(), nullable=False),
        sa.Column("last_seq", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column("status", sa.String(length=16), server_default="scheduled", nullable=False),
        sa.CheckConstraint("status IN ('scheduled', 'live', 'completed')", name="match_status"),
        sa.CheckConstraint("home_code <> away_code", name="distinct_opponents"),
        sa.CheckConstraint("last_seq >= 0", name="nonnegative_sequence"),
        sa.CheckConstraint("overs_limit > 0", name="positive_overs"),
        sa.ForeignKeyConstraint(
            ["away_code"],
            ["krikbuzz.teams.code"],
        ),
        sa.ForeignKeyConstraint(
            ["home_code"],
            ["krikbuzz.teams.code"],
        ),
        sa.PrimaryKeyConstraint("id"),
        schema="krikbuzz",
    )
    op.create_table(
        "players",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("team_code", sa.String(length=8), nullable=False),
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.Column("batting_order", sa.Integer(), nullable=False),
        sa.CheckConstraint("btrim(name) <> ''", name="player_name_present"),
        sa.CheckConstraint("batting_order BETWEEN 1 AND 11", name="valid_batting_order"),
        sa.ForeignKeyConstraint(
            ["team_code"],
            ["krikbuzz.teams.code"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("team_code", "batting_order", name="team_batting_order"),
        schema="krikbuzz",
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table("players", schema="krikbuzz")
    op.drop_table("matches", schema="krikbuzz")
    op.drop_table("users", schema="krikbuzz")
    op.drop_table("teams", schema="krikbuzz")
