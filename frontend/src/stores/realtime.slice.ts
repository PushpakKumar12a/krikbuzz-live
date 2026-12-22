import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { Ball } from "@/lib/realtime/balls";

export type FeedStatus = "connecting" | "catchingUp" | "connected" | "reconnecting" | "offline";

interface RealtimeState {
  matchId: string | null;
  status: FeedStatus;
  latest: Ball | null;
}

const initialState: RealtimeState = { matchId: null, status: "connecting", latest: null };

const realtime = createSlice({
  name: "realtime",
  initialState,
  reducers: {
    watchMatch(state, { payload }: PayloadAction<string>) {
      if (payload !== state.matchId) state.latest = null;
      state.matchId = payload;
      state.status = "connecting";
    },
    setFeedStatus(state, { payload }: PayloadAction<FeedStatus>) {
      state.status = payload;
    },
    applyBall(state, { payload }: PayloadAction<Ball>) {
      if (state.matchId !== payload.match_id) return;
      if (state.latest && payload.seq !== state.latest.seq + 1) return;
      state.latest = payload;
    },
  },
});

export const { watchMatch, setFeedStatus, applyBall } = realtime.actions;
export default realtime.reducer;
