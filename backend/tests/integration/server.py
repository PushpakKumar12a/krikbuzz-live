import asyncio
import socket
from contextlib import asynccontextmanager

import pytest
import uvicorn

from app.main import create_app


@asynccontextmanager
async def serve():
    app = create_app()
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
        server = uvicorn.Server(uvicorn.Config(app, log_config=None, access_log=False))
        task = asyncio.create_task(server.serve(sockets=[listener]))
        try:
            async with asyncio.timeout(10):
                while not server.started:
                    if task.done():
                        await task
                        pytest.fail("Server exited before startup")
                    await asyncio.sleep(0.01)
            yield f"ws://127.0.0.1:{port}", app.state.hub
        finally:
            server.should_exit = True
            await asyncio.wait_for(task, 5)
