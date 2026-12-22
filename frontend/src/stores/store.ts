import { configureStore } from "@reduxjs/toolkit";
import preferencesReducer from "./preferences.slice";
import realtimeReducer from "./realtime.slice";

export const makeStore = () =>
  configureStore({
    reducer: { preferences: preferencesReducer, realtime: realtimeReducer },
  });

export type AppStore = ReturnType<typeof makeStore>;
export type RootState = ReturnType<AppStore["getState"]>;
export type AppDispatch = AppStore["dispatch"];
