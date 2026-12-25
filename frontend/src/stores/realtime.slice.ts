import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { Ball } from "@/lib/realtime/balls";
import type { Standings } from "@/features/leaderboard/data";
import { mergeCommentary, type CommentaryItem } from "@/features/commentary/data";
import { comparePosition, type Tally } from "@/features/fan-polls/votes";
import { appendDelivery, buildCard, type Scorecard, type Snapshot } from "@/features/scorecard/scorecard";

export type FeedStatus = "connecting" | "catchingUp" | "connected" | "reconnecting" | "offline";

interface RealtimeState {
  matchId: string | null;
  status: FeedStatus;
  latest: Ball | null;
  card: Scorecard | null;
  pending: Ball[];
  standings: Standings | null;
  fans?: Tally | null;
  commentary: Record<number, CommentaryItem>;
  settled: number;
}

const initialState: RealtimeState = {
  matchId: null, status: "connecting", latest: null, card: null, pending: [],
  standings: null, commentary: {}, settled: 0,
};

const realtime = createSlice({
  name: "realtime",
  initialState,
  reducers: {
    watchMatch(state, { payload }: PayloadAction<string>) {
      if (payload !== state.matchId) return { ...initialState, matchId: payload };
      state.status = "connecting";
    },
    setFeedStatus(state, { payload }: PayloadAction<FeedStatus>) {
      state.status = payload;
      if (payload === "reconnecting" || payload === "offline") state.fans = undefined;
    },
    loadFanVotes(state, { payload }: PayloadAction<Tally | null>) {
      if (payload && (payload.match_id !== state.matchId ||
          (state.latest && comparePosition(payload, state.latest) < 0) ||
          (state.fans && comparePosition(payload, state.fans) < 0))) return;
      state.fans = payload;
    },
    loadCommentary(state, { payload }: PayloadAction<CommentaryItem[]>) {
      const relevant = payload.filter(item => item.match_id === state.matchId);
      if (!relevant.length) return;
      state.commentary = mergeCommentary(state.commentary, relevant);
    },
    loadStandings(state, { payload }: PayloadAction<Standings>) {
      if (payload.match_id !== state.matchId || payload.cycle < (state.latest?.cycle ?? 1)) return;
      if (state.standings && payload.through_seq <= state.standings.through_seq) return;
      state.standings = payload;
    },
    applyBall(state, { payload }: PayloadAction<Ball>) {
      if (state.matchId !== payload.match_id) return;
      if (state.latest && payload.seq !== state.latest.seq + 1) return;
      if (payload.cycle !== state.latest?.cycle) {
        state.card = null;
        state.pending = [];
        state.settled = 0;
        if (state.standings && state.standings.cycle < payload.cycle) state.standings = null;
        if (state.fans && state.fans.cycle < payload.cycle) state.fans = undefined;
      }
      if (payload.over_complete || payload.innings_complete) state.settled = payload.seq;
      state.latest = payload;
      if (state.card) appendDelivery(state.card, payload);
      else state.pending.push(payload);
    },
    loadCard(state, { payload }: PayloadAction<Snapshot>) {
      const first = payload.balls[0];
      if (state.card || !state.latest || first.match_id !== state.matchId ||
          first.cycle !== state.latest.cycle || first.seq > state.latest.seq) return;
      state.card = buildCard(payload, state.pending, state.latest.seq);
      state.pending = [];
    },
  },
});

export const {
  watchMatch,
  setFeedStatus,
  applyBall,
  loadCard,
  loadStandings,
  loadFanVotes,
  loadCommentary,
} = realtime.actions;
export default realtime.reducer;
