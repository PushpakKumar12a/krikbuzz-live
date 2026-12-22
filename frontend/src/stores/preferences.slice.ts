import { createSlice } from "@reduxjs/toolkit";

interface PreferencesState {
  theme: "light" | "dark";
}

const initialState: PreferencesState = { theme: "light" };

const preferencesSlice = createSlice({
  name: "preferences",
  initialState,
  reducers: {
    setTheme(state, action: { payload: PreferencesState["theme"] }) {
      state.theme = action.payload;
    },
    toggleTheme(state) {
      state.theme = state.theme === "light" ? "dark" : "light";
    },
  },
});

export const { setTheme, toggleTheme } = preferencesSlice.actions;
export default preferencesSlice.reducer;
