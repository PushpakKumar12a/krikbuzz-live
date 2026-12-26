"use client";

import { useMutation } from "@tanstack/react-query";
import { Mic, MicOff, Send, Sparkles, Volume2, VolumeX, X } from "lucide-react";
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
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [entries, setEntries] = useState<QAEntry[]>([]);
  const [nextId, setNextId] = useState(1);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [speakingId, setSpeakingId] = useState<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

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

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (!open || !scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [open, entries.length]);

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
      setEntries(prev => [...prev, { id: entryId, question, answer }].slice(-12));
      setNextId(n => n + 1);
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

  function closePopup() {
    if (listening) stopListening();
    stopSpeaking();
    setOpen(false);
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
    <>
      {open && (
        <section
          role="dialog"
          aria-label="Ask the match"
          aria-modal="false"
          className="fixed right-4 bottom-[calc(8.75rem+env(safe-area-inset-bottom))] z-50 flex max-h-[min(calc(100dvh-10rem),560px)] w-[min(calc(100vw-2rem),380px)] flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl md:bottom-20 md:max-h-[min(75dvh,560px)]"
        >
          <div className="flex items-center justify-between gap-2 bg-[#007c63] px-4 py-3 text-white dark:bg-[#004c40]">
            <div className="min-w-0">
              <h2 className="flex items-center gap-1.5 text-sm font-extrabold tracking-tight">
                <Sparkles aria-hidden className="size-4 text-highlight" />
                Ask the match
              </h2>
              <p className="text-[11px] font-medium text-emerald-50/90">Grounded stats only</p>
            </div>
            <div className="flex items-center gap-1.5">
              {ttsSupported && user && token && !expired && (
                <button
                  type="button"
                  aria-label={autoSpeak ? "Disable auto-speak" : "Enable auto-speak"}
                  aria-pressed={autoSpeak}
                  onClick={() => {
                    if (autoSpeak) stopSpeaking();
                    setAutoSpeak(prev => !prev);
                  }}
                  className="grid size-8 place-items-center rounded-full text-emerald-50 hover:bg-black/15 focus-visible:outline-2 focus-visible:outline-white aria-pressed:bg-white/20 aria-pressed:text-highlight"
                >
                  {autoSpeak ? <Volume2 aria-hidden size={16} /> : <VolumeX aria-hidden size={16} />}
                </button>
              )}
              <button
                type="button"
                aria-label="Close Ask AI"
                onClick={closePopup}
                className="grid size-8 place-items-center rounded-full text-white hover:bg-black/15 focus-visible:outline-2 focus-visible:outline-white"
              >
                <X aria-hidden size={18} />
              </button>
            </div>
          </div>

          {!user || !token || expired ? (
            <div className="flex flex-col items-center gap-3 p-6 text-center text-sm">
              <Sparkles aria-hidden className="size-7 text-accent" />
              <p className="text-muted-foreground">
                {expired
                  ? "Your session expired. Log in again to keep asking."
                  : "Sign in to ask grounded questions about scores, players, overs, and chase targets."}
              </p>
              <Button asChild className="h-9 rounded-xl px-5 font-bold">
                <Link {...login}>Log in to ask</Link>
              </Button>
            </div>
          ) : (
            <>
              <div
                ref={scrollRef}
                className="flex-1 space-y-3 overflow-y-auto bg-muted/20 p-3.5"
              >
                <div
                  className="flex flex-wrap gap-1.5"
                  role="group"
                  aria-label="Sample questions"
                >
                  {suggestedQuestions.map(q => (
                    <button
                      key={q}
                      type="button"
                      disabled={submit.isPending}
                      onClick={() => send(q)}
                      className="rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-semibold text-foreground transition-colors enabled:hover:border-accent enabled:hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring dark:enabled:hover:bg-emerald-950"
                    >
                      {q}
                    </button>
                  ))}
                </div>

                {entries.length === 0 ? (
                  <p className="pt-4 text-center text-xs text-muted-foreground">
                    Ask anything about this match&apos;s verified stats, or tap a prompt above.
                  </p>
                ) : (
                  <ul aria-label="Answers" className="space-y-3">
                    {entries.map(entry => {
                      const isSpeaking = speakingId === entry.id;
                      return (
                        <li key={entry.id} className="space-y-1.5 text-sm">
                          <div className="flex justify-end">
                            <p className="max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-xs font-medium text-primary-foreground wrap-anywhere">
                              {entry.question}
                            </p>
                          </div>
                          <div className="flex justify-start">
                            <div className="max-w-[90%] rounded-2xl rounded-bl-sm border border-border bg-card px-3 py-2 text-xs text-foreground shadow-xs">
                              <p className="leading-relaxed font-medium wrap-anywhere">
                                {entry.answer}
                              </p>
                              {ttsSupported && (
                                <button
                                  type="button"
                                  aria-label={
                                    isSpeaking ? "Stop reading answer" : "Read answer aloud"
                                  }
                                  aria-pressed={isSpeaking}
                                  onClick={() =>
                                    isSpeaking
                                      ? stopSpeaking()
                                      : speakAnswer(entry.id, entry.answer)
                                  }
                                  className="mt-1.5 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                                >
                                  {isSpeaking ? (
                                    <VolumeX aria-hidden size={12} />
                                  ) : (
                                    <Volume2 aria-hidden size={12} />
                                  )}
                                  {isSpeaking ? "Stop" : "Listen"}
                                </button>
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <form
                onSubmit={e => {
                  e.preventDefault();
                  if (canSend) {
                    if (listening) stopListening();
                    setVoiceNote(null);
                    submit.mutate(trimmed);
                  }
                }}
                className="border-t border-border bg-card p-3"
              >
                <div className="flex items-center gap-1.5">
                  <Input
                    aria-label="Match question"
                    aria-describedby="ask-feedback"
                    readOnly={submit.isPending}
                    autoComplete="off"
                    placeholder="Ask about scores, wickets…"
                    value={draft}
                    onChange={e => {
                      if (submit.error) submit.reset();
                      if (voiceNote && !listening) setVoiceNote(null);
                      setDraft(e.target.value);
                    }}
                    className="h-9 flex-1 rounded-xl bg-muted/40 px-3 text-xs"
                  />
                  {speechSupported && (
                    <Button
                      type="button"
                      variant={listening ? "destructive" : "outline"}
                      disabled={submit.isPending}
                      aria-label={listening ? "Stop voice input" : "Ask by voice"}
                      aria-pressed={listening}
                      onClick={toggleVoiceInput}
                      className="size-9 shrink-0 rounded-xl"
                    >
                      {listening ? <MicOff aria-hidden size={16} /> : <Mic aria-hidden size={16} />}
                    </Button>
                  )}
                  <Button
                    type="submit"
                    disabled={!canSend}
                    aria-label="Ask question"
                    className="size-9 shrink-0 rounded-xl"
                  >
                    <Send aria-hidden size={16} />
                  </Button>
                </div>
                <div
                  id="ask-feedback"
                  role="status"
                  className="mt-1.5 flex items-center justify-between gap-2 text-[11px] empty:hidden"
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
                    <span
                      className={
                        length > maxQuestionLength ? "text-destructive" : "text-muted-foreground"
                      }
                    >
                      {length}/{maxQuestionLength}
                    </span>
                  )}
                </div>
              </form>
            </>
          )}
        </section>
      )}

      <button
        type="button"
        aria-label={open ? "Close Ask AI" : "Ask AI"}
        aria-expanded={open}
        onClick={() => (open ? closePopup() : setOpen(true))}
        className="fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-50 grid size-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-xl ring-2 ring-white/20 transition-transform hover:scale-105 hover:bg-primary/95 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none md:bottom-4"
      >
        {open ? <X aria-hidden className="size-6" /> : <Sparkles aria-hidden className="size-6" />}
      </button>
    </>
  );
});
