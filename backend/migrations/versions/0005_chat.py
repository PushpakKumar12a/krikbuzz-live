"""Per-match chat cursors and approved messages."""

import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"


def upgrade() -> None:
    op.create_table(
        "chat_rooms",
        sa.Column(
            "match_id", sa.String(64), sa.ForeignKey("krikbuzz.matches.id"), primary_key=True
        ),
        sa.Column("last_seq", sa.BigInteger(), nullable=False),
        sa.CheckConstraint("last_seq > 0", name="chat_cursor_positive"),
        schema="krikbuzz",
    )
    op.create_table(
        "chat_messages",
        sa.Column(
            "match_id",
            sa.String(64),
            sa.ForeignKey("krikbuzz.chat_rooms.match_id"),
            primary_key=True,
        ),
        sa.Column("seq", sa.BigInteger(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("krikbuzz.users.id"), nullable=False),
        sa.Column("text", sa.String(400), nullable=False),
        sa.Column(
            "sent_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.statement_timestamp(),
        ),
        sa.CheckConstraint("seq > 0", name="chat_sequence_positive"),
        sa.CheckConstraint("btrim(text) <> ''", name="chat_text_present"),
        schema="krikbuzz",
    )


def downgrade() -> None:
    op.drop_table("chat_messages", schema="krikbuzz")
    op.drop_table("chat_rooms", schema="krikbuzz")
