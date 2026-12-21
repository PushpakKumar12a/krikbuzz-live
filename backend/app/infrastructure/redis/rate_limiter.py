import asyncio

from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.modules.auth.exceptions import AuthError, AuthUnavailable

# A single script prevents a worker crash between increment and expiry.
_AUTH_LIMIT = """
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
if count > tonumber(ARGV[2]) then return redis.call('TTL', KEYS[1]) end
return -1
"""


async def limit_auth_attempts(redis: Redis | None, address: str) -> None:
    if redis is None:
        raise AuthUnavailable()
    try:
        async with asyncio.timeout(3):
            retry = await redis.eval(_AUTH_LIMIT, 1, f"krikbuzz:auth:ip:{address}", 60, 10)
    except (RedisError, OSError):
        raise AuthUnavailable() from None
    if retry >= 0:
        raise AuthError(429, "Too many attempts. Try again later.", retry_after=max(1, retry))
