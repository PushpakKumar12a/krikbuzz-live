import asyncio

import socketio
from sqlalchemy.exc import SQLAlchemyError

from app.realtime.match_rooms import FeedUnavailable, InvalidSubscription, MatchHub
from app.realtime.websocket import subscription


class SocketGateway:
    def __init__(self, hub: MatchHub, chat_hub: MatchHub, origins: list[str]):
        self.hub = hub
        self.chat_hub = chat_hub
        self.tasks: dict[str, asyncio.Task] = {}
        self.server = socketio.AsyncServer(
            async_mode="asgi",
            transports=["websocket"],
            cors_allowed_origins=origins,
            ping_interval=20,
            ping_timeout=10,
            max_http_buffer_size=4096,
        )
        self.server.on("connect", self.connect)
        self.server.on("disconnect", self.disconnect)
        self.app = socketio.ASGIApp(self.server, socketio_path=None)

    async def connect(self, sid, environ, auth=None):
        if not isinstance(auth, dict):
            return False
        try:
            match_id, since = subscription(auth.get("matchId"), auth.get("since", 0))
        except InvalidSubscription:
            return False
        hub = self.chat_hub if auth.get("feed") == "chat" else self.hub
        self.tasks[sid] = asyncio.create_task(
            self._send(
                sid,
                hub,
                match_id,
                since,
                auth.get("leaderboard") is True,
                auth.get("fans") is True,
                auth.get("commentary") is True,
            )
        )
        return True

    async def _send(
        self,
        sid: str,
        hub: MatchHub,
        match_id: str,
        since: int,
        leaderboard: bool,
        fans: bool,
        commentary: bool,
    ) -> None:
        try:
            async with hub.subscribe(
                match_id, since, leaderboard=leaderboard, fans=fans, commentary=commentary
            ) as events:
                async for event in events:
                    # One unacknowledged message per Socket.IO client bounds its transport queue.
                    await self.server.call(event["type"], event, to=sid, timeout=10)
        except (
            FeedUnavailable,
            InvalidSubscription,
            socketio.exceptions.TimeoutError,
            SQLAlchemyError,
            OSError,
        ):
            await self.server.disconnect(sid)

    async def disconnect(self, sid, reason=None):
        task = self.tasks.pop(sid, None)
        if task and task is not asyncio.current_task():
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)

    async def close(self):
        for sid in list(self.tasks):
            await self.disconnect(sid)
        await self.server.shutdown()
