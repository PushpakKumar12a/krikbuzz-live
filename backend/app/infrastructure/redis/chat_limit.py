import asyncio
from uuid import UUID, uuid4

from redis.asyncio import Redis
from redis.exceptions import RedisError

# Redis time keeps replicas on the same clock. Equal timestamps still need unique members.
_WINDOW = """
local t = redis.call('TIME')
local now = tonumber(t[1]) * 1000000 + tonumber(t[2])
local window = 10000000
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
if redis.call('ZCARD', KEYS[1]) >= 5 then
    local first = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
    return math.ceil((tonumber(first[2]) + window - now) / 1000000)
end
redis.call('ZADD', KEYS[1], now, ARGV[1])
redis.call('PEXPIRE', KEYS[1], 10001)
return 0
"""


class LimitUnavailable(Exception):
    pass


class TooManyMessages(Exception):
    def __init__(self, retry_after: int):
        self.retry_after = retry_after


async def limit_chat(redis: Redis | None, user_id: UUID) -> None:
    if redis is None:
        raise LimitUnavailable
    try:
        async with asyncio.timeout(3):
            retry = await redis.eval(_WINDOW, 1, f"krikbuzz:chat:limit:{user_id}", uuid4().hex)
    except (RedisError, OSError):
        raise LimitUnavailable from None
    if type(retry) is not int or retry < 0:
        raise LimitUnavailable
    if retry:
        raise TooManyMessages(retry)
