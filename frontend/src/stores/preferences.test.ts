import { describe, expect, test } from "bun:test";
import { toggleTheme } from "./preferences.slice";
import { makeStore } from "./store";

describe("preferences", () => {
  test("switches themes without affecting other store instances", () => {
    const store = makeStore();
    const otherStore = makeStore();

    store.dispatch(toggleTheme());
    expect(store.getState().preferences.theme).toBe("dark");
    expect(otherStore.getState().preferences.theme).toBe("light");

    store.dispatch(toggleTheme());
    expect(store.getState().preferences.theme).toBe("light");
  });
});
