import { Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { supportsSpeechSynthesis } from "@/features/ask-match/voice";
import { formatHindiCommentary } from "@/features/commentary/hindi";
import { useCommentary } from "@/features/commentary/use-commentary";
import type { Ball } from "@/lib/realtime/balls";
import { cn } from "@/lib/utils";
import { outcome, type Innings, type Scorecard } from "./scorecard";

const noopSubscribe = () => () => {};

export function BallMark({ ball, dark = false }: { ball: Ball; dark?: boolean }) {
  const label = outcome(ball);
  return <span className={cn(
    "inline-grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold tabular-nums",
    dark ? "bg-white/15 text-white" : "bg-muted text-foreground",
    ball.bat_runs === 4 && "bg-sky-600 text-white",
    ball.bat_runs === 6 && "bg-violet-600 text-white",
    !!ball.wicket && "bg-rose-600 text-white",
    label.length > 1 && "text-[11px]",
  )}>{label}</span>;
}

function description(ball: Ball, names: Scorecard["names"]) {
  const { wides, no_balls, byes, leg_byes } = ball.extras;
  const parts = [];
  if (ball.wicket) parts.push(names[ball.dismissed_id!] + " " + ball.wicket.replace("_", " "));
  if (wides) parts.push(wides === 1 ? "Wide" : wides + " wides");
  if (no_balls) parts.push("No-ball");
  if (byes) parts.push(byes + (byes === 1 ? " bye" : " byes"));
  if (leg_byes) parts.push(leg_byes + (leg_byes === 1 ? " leg bye" : " leg byes"));
  if (ball.bat_runs) parts.push(ball.bat_runs === 6 ? "Six" : ball.bat_runs === 4 ? "Four" :
    ball.bat_runs + (ball.bat_runs === 1 ? " run" : " runs"));
  if (!parts.length) parts.push("Dot ball");
  if (ball.free_hit) parts.push("Free hit");
  return parts.join(" · ");
}

function speakLine(text: string, lang: "en" | "hi", onDone?: () => void) {
  if (!supportsSpeechSynthesis()) return;
  window.speechSynthesis.cancel();
  const utterance = new window.SpeechSynthesisUtterance(text);
  utterance.lang = lang === "hi" ? "hi-IN" : "en-US";
  if (onDone) {
    utterance.onend = onDone;
    utterance.onerror = onDone;
  }
  window.speechSynthesis.speak(utterance);
}

export function Deliveries({
  matchId,
  side,
  card,
}: {
  matchId: string;
  side: Innings;
  card: Scorecard;
}) {
  const [count, setCount] = useState(12);
  const [lang, setLang] = useState<"en" | "hi">("en");
  const [autoAudio, setAutoAudio] = useState(false);
  const [playingSeq, setPlayingSeq] = useState<number | null>(null);
  const lastAutoSeq = useRef<number | null>(null);
  const ttsSupported = useSyncExternalStore(noopSubscribe, supportsSpeechSynthesis, () => false);
  const firstSeq = side.deliveries[0]?.seq;
  const { commentary, isLoading, isError, retry } = useCommentary(matchId, firstSeq);
  const events = side.deliveries.slice(-count).reverse();
  const latest = events[0];

  useEffect(() => {
    return () => {
      if (supportsSpeechSynthesis()) window.speechSynthesis.cancel();
    };
  }, []);

  useEffect(() => {
    if (!autoAudio || !latest || !ttsSupported) return;
    if (lastAutoSeq.current === latest.seq) return;
    lastAutoSeq.current = latest.seq;
    const text =
      lang === "hi"
        ? formatHindiCommentary(latest, card.names)
        : commentary[latest.seq]?.text ?? description(latest, card.names);
    speakLine(text, lang);
  }, [autoAudio, latest, lang, commentary, card.names, ttsSupported]);

  return <Card className="gap-0 rounded-2xl border border-border py-0 ring-0">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2 sm:px-5">
      <div role="group" aria-label="Commentary language" className="flex rounded-lg bg-muted p-0.5 text-[11px] font-bold">
        <button
          type="button"
          aria-pressed={lang === "en"}
          onClick={() => setLang("en")}
          className="rounded-md px-2.5 py-1 text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs"
        >
          EN
        </button>
        <button
          type="button"
          aria-pressed={lang === "hi"}
          onClick={() => setLang("hi")}
          className="rounded-md px-2.5 py-1 text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs"
        >
          HI
        </button>
      </div>
      {ttsSupported && (
        <button
          type="button"
          aria-pressed={autoAudio}
          onClick={() => {
            if (autoAudio) {
              window.speechSynthesis.cancel();
              setPlayingSeq(null);
            }
            lastAutoSeq.current = latest?.seq ?? null;
            setAutoAudio(prev => !prev);
          }}
          className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-[11px] font-bold text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-pressed:border-primary aria-pressed:bg-emerald-100 aria-pressed:text-emerald-900 dark:aria-pressed:bg-emerald-950 dark:aria-pressed:text-highlight"
        >
          {autoAudio ? <Volume2 aria-hidden size={13} /> : <VolumeX aria-hidden size={13} />}
          {autoAudio ? "Audio on" : "Audio"}
        </button>
      )}
    </div>
    {(isLoading || isError) && lang === "en" && (
      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-2 text-xs text-muted-foreground"
      >
        <span>{isError ? "AI commentary unavailable right now." : "Loading commentary…"}</span>
        {isError && (
          <button type="button" className="font-bold text-accent underline" onClick={() => retry()}>
            Retry
          </button>
        )}
      </div>
    )}
    <ol aria-label="Ball-by-ball feed" className="divide-y divide-border">
      {events.map(ball => {
        const previous = ball.score.legal_balls - Number(ball.legal);
        const line = commentary[ball.seq];
        const hindiText = lang === "hi" ? formatHindiCommentary(ball, card.names) : null;
        const speechText = hindiText ?? line?.text ?? description(ball, card.names);
        const isPlaying = playingSeq === ball.seq;
        return <li key={ball.seq} className="flex items-start gap-3 px-3 py-3.5 sm:px-5">
          <span className="mt-1.5 w-7 shrink-0 text-xs font-bold text-muted-foreground tabular-nums">
            {ball.over - 1}.{previous % 6 + 1}
          </span>
          <BallMark ball={ball} />
          <div className="min-w-0 grow">
            <p className="text-[13px] font-semibold">{card.names[ball.bowler_id]} to {card.names[ball.striker_id]}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{description(ball, card.names)}</p>
            {hindiText ? (
              <p className="mt-1 flex flex-wrap items-baseline gap-1.5 text-xs leading-snug text-foreground">
                <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                  HI · Rule
                </span>
                <span className="wrap-anywhere">{hindiText}</span>
              </p>
            ) : line && (
              <p className="mt-1 flex flex-wrap items-baseline gap-1.5 text-xs leading-snug text-foreground">
                <span
                  className={cn(
                    "shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide",
                    line.source === "ai"
                      ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-highlight"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  {line.source === "ai" ? "AI" : "Fallback"}
                </span>
                <span className="wrap-anywhere">{line.text}</span>
              </p>
            )}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <span className="mt-1.5 text-xs font-bold tabular-nums">{ball.score.runs}/{ball.score.wickets}</span>
            {ttsSupported && (
              <button
                type="button"
                aria-label={isPlaying ? "Stop commentary" : "Play commentary"}
                aria-pressed={isPlaying}
                onClick={() => {
                  if (isPlaying) {
                    window.speechSynthesis.cancel();
                    setPlayingSeq(null);
                    return;
                  }
                  setPlayingSeq(ball.seq);
                  speakLine(speechText, lang, () => setPlayingSeq(c => (c === ball.seq ? null : c)));
                }}
                className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {isPlaying ? <VolumeX aria-hidden size={14} /> : <Volume2 aria-hidden size={14} />}
              </button>
            )}
          </div>
        </li>;
      })}
    </ol>
    {count < side.deliveries.length && <Button variant="ghost" className="h-12 rounded-none border-t border-border text-accent" onClick={() => setCount(n => n + 24)}>
      Show earlier balls
    </Button>}
  </Card>;
}
