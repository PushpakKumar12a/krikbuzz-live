import asyncio
import logging
import re
from collections import Counter
from contextlib import suppress
from time import monotonic

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy.exc import SQLAlchemyError

from app.realtime.match_rooms import FeedUnavailable, InvalidSubscription

logger = logging.getLogger(__name__)
router = APIRouter()


class ConnectionLimit:
    """Limit upgrade bursts locally without making public access depend on Redis."""

    def __init__(self):
        self.started = monotonic()
        self.attempts = Counter()

    def allow(self, host: str) -> bool:
        if monotonic() - self.started >= 10:
            self.attempts.clear()
            self.started = monotonic()
        if host not in self.attempts and len(self.attempts) >= 10000:
            return False
        self.attempts[host] += 1
        return self.attempts[host] <= 120


def allowed(ws: WebSocket) -> bool:
    origins = ws.headers.getlist("origin")
    if origins and (len(origins) != 1 or origins[0] not in ws.app.state.frontend_origins):
        return False
    return ws.app.state.connection_limit.allow(ws.client.host if ws.client else "unknown")


def subscription(match_id: object, since: object) -> tuple[str, int]:
    if not isinstance(match_id, str) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,64}", match_id):
        raise InvalidSubscription
    cursor = str(since)
    if not re.fullmatch(r"[0-9]{1,19}", cursor) or int(cursor) > 2**63 - 1:
        raise InvalidSubscription
    return match_id, int(cursor)


async def receive(ws: WebSocket) -> None:
    # ASGI handles protocol pings. A browser can also explicitly check liveness.
    last_ping = -1.0
    while True:
        message = await ws.receive()
        if message["type"] == "websocket.disconnect":
            return
        if message.get("text") != "ping" or monotonic() - last_ping < 1:
            await ws.close(code=1008)
            return
        last_ping = monotonic()
        async with asyncio.timeout(5):
            await ws.send_json({"type": "pong"})


async def stream(ws: WebSocket, events) -> None:
    async for event in events:
        async with asyncio.timeout(5):
            await ws.send_json(event)


@router.websocket("/ws")
async def websocket(ws: WebSocket):
    if not allowed(ws):
        await ws.close(code=1008)
        return
    try:
        query = ws.query_params
        match_id, since = subscription(query.get("matchId"), query.get("since", "0"))
        hub = ws.app.state.chat_hub if query.get("feed") == "chat" else ws.app.state.hub
        async with hub.subscribe(
            match_id,
            since,
            leaderboard=query.get("leaderboard") == "1",
            fans=query.get("fans") == "1",
            commentary=query.get("commentary") == "1",
        ) as events:
            await ws.accept()
            tasks = [asyncio.create_task(receive(ws)), asyncio.create_task(stream(ws, events))]
            try:
                done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
                for task in done:
                    task.result()
            finally:
                for task in tasks:
                    task.cancel()
                await asyncio.gather(*tasks, return_exceptions=True)
    except InvalidSubscription:
        await ws.close(code=1008)
    except WebSocketDisconnect:
        pass
    except (FeedUnavailable, SQLAlchemyError, OSError):
        logger.warning("WebSocket feed unavailable")
        # A browser can leave while the database snapshot or handshake is in flight.
        with suppress(WebSocketDisconnect, OSError):
            await ws.close(code=1013)


@router.websocket("/api/socket.io/")
async def socketio(ws: WebSocket):
    if not allowed(ws):
        await ws.close(code=1008)
        return
    await ws.app.state.socketio_app(ws.scope, ws.receive, ws.send)
