import { commentaryItem } from "@/features/commentary/data";
import { standings } from "@/features/leaderboard/data";
import { tally } from "@/features/fan-polls/votes";
import { applyBall, loadCommentary, loadFanVotes, loadStandings, setFeedStatus, watchMatch, type FeedStatus } from "@/stores/realtime.slice";
import type { AppStore } from "@/stores/store";
import { frame, historySince, OrderedFeed } from "./balls";

export function socketUrl(origin: string, matchId: string, since: number, leaderboard = false) {
  const url = new URL("/ws", origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.searchParams.set("matchId", matchId);
  url.searchParams.set("since", String(since));
  if (leaderboard) url.searchParams.set("leaderboard", "1");
  return url.href;
}

export function retryDelay(failures: number) {
  const cap = Math.min(30_000, 500 * 2 ** failures);
  return Math.round(cap * (0.5 + Math.random() / 2));
}

export function socketOrigin() {
  return process.env.NEXT_PUBLIC_API_URL ||
    (process.env.NODE_ENV === "development" && location.port === "3000"
      ? "http://127.0.0.1:8000" : location.origin);
}

export function watchFeed(store: AppStore, id: string, lastSeq: number, leaderboard = false) {
  store.dispatch(watchMatch(id));
  // Each delivery contains the full score. On first visit request the latest snapshot.
  // All later connections use the last delivery actually committed to Redux.
  const firstCursor = Math.max(0, lastSeq - 1);
  const cursor = () => store.getState().realtime.latest?.seq ?? firstCursor;
  const status = (value: FeedStatus) => store.dispatch(setFeedStatus(value));
  const apiOrigin = socketOrigin();

  let target = lastSeq;
  let failures = 0;
  let retry: number | undefined;
  let active: WebSocket | undefined;
  let cancelAttempt: (() => void) | undefined;
  let recover: (() => void) | undefined;
  let suspended = false;

  function disconnect() {
    window.clearTimeout(retry);
    const socket = active;
    active = undefined;
    recover = undefined;
    cancelAttempt?.();
    cancelAttempt = undefined;
    socket?.close();
  }

  function reconnect() {
    disconnect();
    if (suspended || !navigator.onLine) {
      status("offline");
      return;
    }
    status("reconnecting");
    retry = window.setTimeout(connect, retryDelay(failures++));
  }

  function connect() {
    if (suspended || active) return;
    if (!navigator.onLine) return reconnect();
    window.clearTimeout(retry);
    const feed = new OrderedFeed(id, cursor(), ball => store.dispatch(applyBall(ball)));
    let socket: WebSocket;
    try {
      socket = new WebSocket(socketUrl(apiOrigin, id, feed.since, leaderboard) + (leaderboard ? "&fans=1&commentary=1" : ""));
    } catch {
      reconnect();
      return;
    }
    active = socket;
    const controller = new AbortController();
    const current = () => active === socket;
    const fail = () => { if (current()) reconnect(); };
    let deadline = window.setTimeout(fail, 12_000);
    let heartbeat: number | undefined;
    let repairing = false;

    cancelAttempt = () => {
      controller.abort();
      window.clearTimeout(deadline);
      window.clearInterval(heartbeat);
    };

    function updateStatus() {
      if (feed.hasGap || feed.since < target) {
        status("catchingUp");
      } else {
        status("connected");
      }
    }

    async function repair() {
      if (repairing || !current()) return;
      repairing = true;
      status("catchingUp");
      try {
        const missed = await historySince(id, feed.since, controller.signal);
        if (!current()) return;
        for (const event of missed) feed.receive(event);
        if (feed.hasGap || feed.since < target) {
          fail();
          return;
        }
        updateStatus();
      } catch {
        fail();
      } finally {
        repairing = false;
      }
    }

    socket.onopen = () => {
      if (!current()) return;
      recover = repair;
      // A completed handshake alone doesn't mean a cached score is current.
      if (store.getState().realtime.latest) {
        status("catchingUp");
        // Let replay fill known gaps before a pong can trigger another HTTP repair.
        if (feed.since >= target) socket.send("ping");
      } else updateStatus();
      window.clearTimeout(deadline);
      deadline = window.setTimeout(fail, 25_000);
      heartbeat = window.setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) socket.send("ping");
      }, 10_000);
    };

    socket.onmessage = message => {
      if (!current()) return;
      try {
        const raw = JSON.parse(message.data);
        if (raw?.type === "commentary") {
          if (!leaderboard || raw.match_id !== id || raw.version !== 1) return;
          const parsed = commentaryItem.safeParse(raw);
          if (parsed.success) store.dispatch(loadCommentary([parsed.data]));
          return;
        }
        if (raw?.type === "fans") {
          if (!leaderboard || raw.match_id !== id || raw.version !== 1) return;
          const totals = tally.safeParse(raw);
          if (totals.success) store.dispatch(loadFanVotes(totals.data));
          else if (raw.unavailable === true) store.dispatch(loadFanVotes(null));
          return;
        }
        if (raw?.type === "leaderboard") {
          // Optional snapshots never advance or interrupt the ordered ball feed.
          const board = standings.safeParse(raw);
          if (leaderboard && raw.version === 1 && board.success) store.dispatch(loadStandings(board.data));
          return;
        }
        const event = frame.parse(raw);
        window.clearTimeout(deadline);
        deadline = window.setTimeout(fail, 25_000);
        if (event.type === "pong") {
          if (feed.since < target) void repair();
          else updateStatus();
          return;
        }
        feed.receive(event);
        target = Math.max(target, event.seq);
        if (feed.hasGap) {
          void repair();
        } else {
          failures = 0;
          updateStatus();
        }
      } catch {
        fail();
      }
    };
    socket.onclose = fail;
    socket.onerror = fail;
  }

  function pause() {
    suspended = true;
    disconnect();
    status("offline");
  }

  function resume() {
    suspended = false;
    connect();
  }

  window.addEventListener("online", resume);
  window.addEventListener("offline", pause);
  window.addEventListener("pagehide", pause);
  window.addEventListener("pageshow", resume);
  connect();

  return {
    observe(seq: number) {
      // The existing match-list refresh can also reveal a missing final notification.
      if (seq <= target) return;
      target = seq;
      if (seq > cursor()) recover?.();
    },
    stop() {
      suspended = true;
      disconnect();
      window.removeEventListener("online", resume);
      window.removeEventListener("offline", pause);
      window.removeEventListener("pagehide", pause);
      window.removeEventListener("pageshow", resume);
    },
  };
}
