import { describe, expect, test } from "bun:test";
import { clampTranscript, collectTranscript, speechErrorMessage } from "./voice";

describe("voice ask helpers", () => {
  test("clamps and normalizes transcripts to the question limit", () => {
    expect(clampTranscript("  Who   is   top scorer?  ")).toBe("Who is top scorer?");
    const longText = "a".repeat(340);
    expect([...clampTranscript(longText)].length).toBe(300);
  });

  test("combines speech recognition results into one editable transcript", () => {
    const event = {
      resultIndex: 0,
      results: {
        length: 2,
        0: { isFinal: true, length: 1, 0: { transcript: "Who is the" } },
        1: { isFinal: false, length: 1, 0: { transcript: "top scorer?" } },
      },
    };
    expect(collectTranscript(event)).toBe("Who is the top scorer?");
  });

  test("maps browser speech errors to actionable fallback copy", () => {
    expect(speechErrorMessage("not-allowed")).toContain("Microphone permission denied");
    expect(speechErrorMessage("no-speech")).toContain("No speech detected");
    expect(speechErrorMessage("audio-capture")).toContain("No microphone found");
    expect(speechErrorMessage("network")).toContain("network connection");
    expect(speechErrorMessage("aborted")).toBe("");
    expect(speechErrorMessage("unknown-code")).toContain("Type your question instead");
  });
});
