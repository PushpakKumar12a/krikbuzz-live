"""Use the durable ball row as its own transactional outbox entry."""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"


def upgrade() -> None:
    # Earlier deliveries are already available for replay.
    op.add_column(
        "balls",
        sa.Column("pending_publish", sa.Boolean(), nullable=False, server_default=sa.false()),
        schema="krikbuzz",
    )
    op.alter_column("balls", "pending_publish", server_default=sa.true(), schema="krikbuzz")
    op.create_index(
        "ix_pending_balls",
        "balls",
        ["match_id", "seq"],
        schema="krikbuzz",
        postgresql_where=sa.text("pending_publish"),
    )


def downgrade() -> None:
    op.drop_index("ix_pending_balls", table_name="balls", schema="krikbuzz")
    op.drop_column("balls", "pending_publish", schema="krikbuzz")
