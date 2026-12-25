import asyncio
from logging.config import fileConfig

from alembic import context
from sqlalchemy import Connection, text
from sqlalchemy.schema import CreateSchema

from app.core.config import get_settings
from app.database.base import SCHEMA, Base
from app.database.session import create_engine
from app.modules.chat.models import ChatMessage, ChatRoom  # noqa: F401
from app.modules.commentary.models import BallCommentary, InningsSummary  # noqa: F401
from app.modules.fan_votes.models import FanVote  # noqa: F401
from app.modules.matches.models import Match  # noqa: F401
from app.modules.notifications.models import (  # noqa: F401
    PushDelivery,
    PushPreference,
    PushSubscription,
)
from app.modules.players.models import Player  # noqa: F401
from app.modules.predictions.models import Prediction  # noqa: F401
from app.modules.scoring.models import Ball  # noqa: F401
from app.modules.users.models import User  # noqa: F401

if context.config.config_file_name:
    fileConfig(context.config.config_file_name)


def include_name(name, type_, parent_names):
    # Restrict reflection to application tables on shared Supabase databases.
    return type_ != "schema" or name == SCHEMA


def migrate(connection: Connection) -> None:
    connection.execute(text("SELECT pg_advisory_xact_lock(hashtext('krikbuzz:migrations'))"))
    connection.execute(CreateSchema(SCHEMA, if_not_exists=True))
    context.configure(
        connection=connection,
        target_metadata=Base.metadata,
        version_table_schema=SCHEMA,
        include_schemas=True,
        include_name=include_name,
    )
    context.run_migrations()


async def run_online() -> None:
    engine = create_engine(get_settings())
    try:
        async with engine.begin() as connection:
            await connection.run_sync(migrate)
    finally:
        await engine.dispose()


if context.is_offline_mode():
    context.configure(dialect_name="postgresql", literal_binds=True, version_table_schema=SCHEMA)
    with context.begin_transaction():
        context.execute(CreateSchema(SCHEMA, if_not_exists=True))
        context.run_migrations()
else:
    asyncio.run(run_online())
