import os
import ssl

from sqlalchemy import URL, make_url
from sqlalchemy.exc import ArgumentError
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import Settings


def database_url(settings: Settings) -> URL:
    if not settings.database_url:
        raise ValueError("DATABASE_URL is required")
    try:
        url = make_url(settings.database_url.get_secret_value())
    except (ArgumentError, ValueError):
        raise ValueError("Invalid DATABASE_URL") from None
    if url.drivername not in {"postgres", "postgresql", "postgresql+asyncpg"} or not url.host:
        raise ValueError("Provide a PostgreSQL connection URI")
    if set(url.query) - {"sslmode", "ssl", "sslrootcert"}:
        raise ValueError("Only TLS options can be specified in DATABASE_URL")
    local = url.host in {"localhost", "127.0.0.1", "::1", "postgres"}
    tls = url.query.get("sslmode", url.query.get("ssl", "disable" if local else "require"))
    if tls not in ("require", "verify-ca", "verify-full") and not (local and tls == "disable"):
        raise ValueError("Remote PostgreSQL requires TLS")
    query = {"ssl": tls}
    if "sslrootcert" in url.query:
        certificate = url.query["sslrootcert"]
        if tls != "verify-full" or not isinstance(certificate, str) or not certificate:
            raise ValueError("Specify one sslrootcert path with sslmode=verify-full")
        query["sslrootcert"] = certificate
    return url.set(drivername="postgresql+asyncpg", query=query)


def create_engine(settings: Settings) -> AsyncEngine:
    url = database_url(settings)
    # asyncpg accepts a custom CA via an SSL context when using SQLAlchemy.
    tls = url.query["ssl"]
    if settings.database_ca_pem:
        if tls != "verify-full":
            raise ValueError("DATABASE_CA_PEM requires sslmode=verify-full")
        # Vercel environment variables can carry the CA in place of a local file.
        pem = settings.database_ca_pem.get_secret_value().replace("\\n", "\n")
        tls = ssl.create_default_context(cadata=pem)
    elif "sslrootcert" in url.query:
        tls = ssl.create_default_context(cafile=url.query["sslrootcert"])
    transaction_pooler = bool(url.host and url.host.endswith(".supabase.com") and url.port == 6543)
    serverless = bool(os.getenv("VERCEL"))
    connect_args: dict[str, object] = {
        "ssl": tls,
        "timeout": 5,
        "command_timeout": 15,
    }
    if transaction_pooler:
        # Supavisor transaction mode does not support asyncpg prepared statement caching.
        connect_args["statement_cache_size"] = 0
        connect_args["prepared_statement_cache_size"] = 0
    else:
        # Keep the schema explicit even when the PostgreSQL role is named krikbuzz.
        connect_args["server_settings"] = {"search_path": "public"}

    pool_kwargs: dict[str, object] = (
        {"poolclass": NullPool}
        if transaction_pooler or serverless
        else {"pool_size": 4, "max_overflow": 2, "pool_timeout": 5, "pool_pre_ping": True}
    )
    return create_async_engine(
        url.set(query={}),
        hide_parameters=True,
        connect_args=connect_args,
        **pool_kwargs,
    )
