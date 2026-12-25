"use client";

import { useMutation } from "@tanstack/react-query";
import { MessageSquareQuote, Mic, MicOff, Send, Sparkles, Volume2, VolumeX } from "lucide-react";
import Link from "next/link";
import { memo, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccount, useMatchLogin } from "@/features/auth/session";
import { ApiError } from "@/lib/api";
import { askError, askMatch, maxQuestionLength, suggestedQuestions } from "./data";
import {
  collectTranscript,
  getSpeechRecognition,
  speechErrorMessage,
  supportsSpeechSynthesis,
  type SpeechRecognitionLike,
} from "./voice";

interface QAEntry {
  id: number;
  question: string;
  answer: string;
}

const noopSubscribe = () => () => {};

function useVoiceCapabilities() {
  const speechSupported = useSyncExternalStore(
    noopSubscribe,
    () => getSpeechRecognition() !== null,
    () => false,
  );
  const ttsSupported = useSyncExternalStore(noopSubscribe, supportsSpeechSynthesis, () => false);
  return { speechSupported, ttsSupported };
}

export const AskPanel = memo(function AskPanel({ id }: { id: string }) {
  const { user, token } = useAccount();
  const login = useMatchLogin(id);
  const { speechSupported, ttsSupported } = useVoiceCapabilities();
  const [draft, setDraft] = useState("");
  const [entries, setEntries] = useState<QAEntry[]>([]);
  const [nextId, setNextId] = useState(1);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [speakingId, setSpeakingId] = useState<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  function stopSpeaking() {
    if (supportsSpeechSynthesis()) window.speechSynthesis.cancel();
    setSpeakingId(null);
  }

  function speakAnswer(entryId: number, text: string) {
    if (!supportsSpeechSynthesis()) return;
    window.speechSynthesis.cancel();
    const utterance = new window.SpeechSynthesisUtterance(text);
    utterance.onend = () => setSpeakingId(current => (current === entryId ? null : current));
    utterance.onerror = () => setSpeakingId(current => (current === entryId ? null : current));
    setSpeakingId(entryId);
    window.speechSynthesis.speak(utterance);
  }

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
      recognitionRef.current = null;
      if (supportsSpeechSynthesis()) window.speechSynthesis.cancel();
    };
  }, []);

  const submit = useMutation({
    mutationFn: async (question: string) => {
      if (!token) throw new ApiError(401);
      const result = await askMatch(id, token, question);
      return { question, answer: result.answer };
    },
    networkMode: "always",
    retry: false,
    gcTime: 0,
    onSuccess: ({ question, answer }) => {
      const entryId = nextId;
      setEntries((prev) => [{ id: entryId, question, answer }, ...prev].slice(0, 6));
      setNextId((n) => n + 1);
      setDraft("");
      setVoiceNote(null);
      if (autoSpeak && supportsSpeechSynthesis()) speakAnswer(entryId, answer);
    },
  });

  const trimmed = draft.trim();
  const length = [...draft].length;
  const expired = submit.error instanceof ApiError && submit.error.status === 401;
  const canSend = !!trimmed && length <= maxQuestionLength && !submit.isPending;

  function stopListening() {
    recognitionRef.current?.stop();
    setListening(false);
  }

  function toggleVoiceInput() {
    if (listening) {
      stopListening();
      return;
    }
    const Recognition = getSpeechRecognition();
    if (!Recognition) {
      setVoiceNote("Voice input isn’t supported in this browser. Type your question instead.");
      return;
    }
    if (submit.error) submit.reset();
    setVoiceNote("Listening… speak your question, then review and send.");
    const recognition = new Recognition();
    recognition.lang = navigator.language || "en-US";
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.onresult = event => {
      const transcript = collectTranscript(event);
      if (transcript) setDraft(transcript);
    };
    recognition.onerror = event => {
      const message = speechErrorMessage(event.error);
      setVoiceNote(message || null);
      setListening(false);
      recognitionRef.current = null;
    };
    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
      setVoiceNote(current =>
        current === "Listening… speak your question, then review and send."
          ? "Review or edit your transcript, then press Ask."
          : current,
      );
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
    } catch {
      recognitionRef.current = null;
      setListening(false);
      setVoiceNote("Could not start the microphone. Type your question instead.");
    }
  }

  function send(question: string) {
    const clean = question.trim();
    if (!clean || !token || submit.isPending) return;
    if (listening) stopListening();
    setDraft(clean);
    setVoiceNote(null);
    submit.mutate(clean);
  }

  return (
    <section
      aria-label="Ask the match"
      className="mt-4 rounded-[18px] border border-border bg-card p-4 sm:px-5"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
          <Sparkles aria-hidden className="size-5 text-accent" />
          Ask the match
        </h2>
        <div className="flex items-center gap-2">
          {ttsSupported && user && token && !expired && (
            <button
              type="button"
              aria-pressed={autoSpeak}
              onClick={() => {
                if (autoSpeak) stopSpeaking();
                setAutoSpeak(prev => !prev);
              }}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 px-2.5 py-0.5 text-xs font-semibold text-foreground aria-pressed:border-primary aria-pressed:bg-emerald-100 aria-pressed:text-emerald-900 dark:aria-pressed:bg-emerald-950 dark:aria-pressed:text-highlight"
            >
              {autoSpeak ? <Volume2 aria-hidden size={13} /> : <VolumeX aria-hidden size={13} />}
              {autoSpeak ? "Auto-speak on" : "Auto-speak"}
            </button>
          )}
          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-900 dark:bg-emerald-950 dark:text-highlight">
            Grounded stats only
          </span>
        </div>
      </div>

      {!user || !token || expired ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/50 px-3.5 py-3 text-sm">
          <p className="text-muted-foreground">
            {expired
              ? "Your session expired. Log in again to keep asking."
              : "Sign in to ask grounded questions about scores, players, overs, and chase targets."}
          </p>
          <Button asChild className="h-9 rounded-xl font-bold">
            <Link {...login}>Log in to ask</Link>
          </Button>
        </div>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Sample questions">
            {suggestedQuestions.map((q) => (
              <button
                key={q}
                type="button"
                disabled={submit.isPending}
                onClick={() => send(q)}
                className="rounded-full border border-border bg-muted/50 px-3 py-1 text-xs font-semibold text-foreground transition-colors enabled:hover:border-accent enabled:hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring dark:enabled:hover:bg-emerald-950"
              >
                {q}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (canSend) {
                if (listening) stopListening();
                setVoiceNote(null);
                submit.mutate(trimmed);
              }
            }}
          >
            <div className="flex items-center gap-2">
              <Input
                aria-label="Match question"
                aria-describedby="ask-feedback"
                readOnly={submit.isPending}
                autoComplete="off"
                placeholder="e.g. Who is the top scorer?"
                value={draft}
                onChange={(e) => {
                  if (submit.error) submit.reset();
                  if (voiceNote && !listening) setVoiceNote(null);
                  setDraft(e.target.value);
                }}
                className="h-10 flex-1 rounded-xl bg-muted/40 px-3"
              />
              {speechSupported && (
                <Button
                  type="button"
                  variant={listening ? "destructive" : "outline"}
                  disabled={submit.isPending}
                  aria-label={listening ? "Stop voice input" : "Ask by voice"}
                  aria-pressed={listening}
                  onClick={toggleVoiceInput}
                  className="size-10 rounded-xl"
                >
                  {listening ? <MicOff aria-hidden /> : <Mic aria-hidden />}
                </Button>
              )}
              <Button
                type="submit"
                disabled={!canSend}
                aria-label="Ask question"
                className="size-10 rounded-xl"
              >
                <Send aria-hidden />
              </Button>
            </div>
            <div
              id="ask-feedback"
              role="status"
              className="mt-1.5 flex items-center justify-between gap-2 text-xs empty:hidden"
            >
              <span className={submit.error ? "text-destructive" : "text-muted-foreground"}>
                {submit.isPending
                  ? "Checking verified match stats…"
                  : submit.error
                    ? askError(submit.error)
                    : voiceNote ??
                      (!speechSupported
                        ? "Voice input isn’t supported in this browser; type your question instead."
                        : null)}
              </span>
              {length > 220 && (
                <span className={length > maxQuestionLength ? "text-destructive" : "text-muted-foreground"}>
                  {length}/{maxQuestionLength}
                </span>
              )}
            </div>
          </form>
        </>
      )}

      {entries.length > 0 && (
        <ul aria-label="Answers" className="mt-4 space-y-2.5 border-t border-border pt-3">
          {entries.map((entry) => {
            const isSpeaking = speakingId === entry.id;
            return (
              <li
                key={entry.id}
                className="rounded-xl border border-border bg-muted/30 p-3 text-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="flex items-start gap-1.5 text-xs font-bold text-muted-foreground">
                    <MessageSquareQuote aria-hidden className="mt-0.5 size-3.5 shrink-0 text-accent" />
                    <span>{entry.question}</span>
                  </p>
                  {ttsSupported && (
                    <button
                      type="button"
                      aria-label={isSpeaking ? "Stop reading answer" : "Read answer aloud"}
                      aria-pressed={isSpeaking}
                      onClick={() => (isSpeaking ? stopSpeaking() : speakAnswer(entry.id, entry.answer))}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      {isSpeaking ? <VolumeX aria-hidden size={14} /> : <Volume2 aria-hidden size={14} />}
                      <span className="hidden sm:inline">{isSpeaking ? "Stop" : "Listen"}</span>
                    </button>
                  )}
                </div>
                <p className="mt-1 font-medium text-foreground wrap-anywhere">{entry.answer}</p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
});
