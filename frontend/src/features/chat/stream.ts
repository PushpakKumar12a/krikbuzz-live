import { retryDelay, socketOrigin, socketUrl } from "@/lib/realtime/websocket-client";
import { message, type Message } from "./data";

export type ChatStatus = "Connecting" | "Live" | "Reconnecting" | "Offline";

export function watchChat(
  id: string, since: number, receive: (event: Message) => void, status: (value: ChatStatus) => void,
) {
  let active: WebSocket | undefined;
  let stopped = false;
  let failures = 0;
  let retry: number | undefined;
  let heartbeat: number | undefined;
  let deadline: number | undefined;

  function close() {
    window.clearTimeout(retry);
    window.clearTimeout(deadline);
    window.clearInterval(heartbeat);
    const socket = active;
    active = undefined;
    socket?.close();
  }

  function reconnect() {
    close();
    if (stopped) return;
    if (!navigator.onLine) return status("Offline");
    status("Reconnecting");
    retry = window.setTimeout(connect, retryDelay(failures++));
  }

  function connect() {
    if (stopped || active) return;
    if (!navigator.onLine) return status("Offline");
    window.clearTimeout(retry);
    let socket: WebSocket;
    try {
      socket = new WebSocket(socketUrl(socketOrigin(), id, since) + "&feed=chat");
    } catch {
      reconnect();
      return;
    }
    active = socket;
    const fail = () => { if (active === socket) reconnect(); };
    function refresh() {
      window.clearTimeout(deadline);
      deadline = window.setTimeout(fail, 25000);
    }
    deadline = window.setTimeout(fail, 12000);
    socket.onopen = () => {
      if (active !== socket) return;
      status("Live");
      refresh();
      heartbeat = window.setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) socket.send("ping");
      }, 10000);
    };
    socket.onmessage = e => {
      if (active !== socket) return;
      try {
        const raw = JSON.parse(e.data);
        if (raw?.type !== "pong") {
          const event = message.parse(raw);
          if (event.match_id !== id || event.seq > since + 1) return fail();
          if (event.seq > since) {
            receive(event);
            since = event.seq;
          }
        }
        failures = 0;
        refresh();
      } catch {
        fail();
      }
    };
    socket.onclose = fail;
    socket.onerror = fail;
  }

  function pause() {
    close();
    status("Offline");
  }
  window.addEventListener("online", connect);
  window.addEventListener("offline", pause);
  window.addEventListener("pageshow", connect);
  window.addEventListener("pagehide", pause);
  connect();
  return () => {
    stopped = true;
    close();
    window.removeEventListener("online", connect);
    window.removeEventListener("offline", pause);
    window.removeEventListener("pageshow", connect);
    window.removeEventListener("pagehide", pause);
  };
}
