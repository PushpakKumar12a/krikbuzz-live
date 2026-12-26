"use client";

import { SmilePlus } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";

export const chatReactions = [
  ["fire", "🔥", "Fire"],
  ["clap", "👏", "Applause"],
  ["wow", "😮", "Wow"],
  ["heart", "💚", "Love"],
  ["party", "🎉", "Celebrate"],
  ["bat", "🏏", "Cricket shot"],
  ["laugh", "😂", "Laugh"],
  ["hundred", "💯", "Hundred"],
] as const;

type Bubble = {
  id: number;
  emoji: string;
  left: number;
  bottom: number;
  size: number;
  delay: number;
  duration: number;
  drift: number;
  rise: number;
  tilt: number;
};

const BUBBLES_PER_CLICK = 7;
const MAX_ACTIVE_BUBBLES = 56;

export function useReactionBubbles(containerRef: RefObject<HTMLElement | null>) {
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const nextId = useRef(0);
  const timers = useRef(new Set<number>());

  useEffect(() => {
    const active = timers.current;
    return () => {
      active.forEach(timer => window.clearTimeout(timer));
      active.clear();
    };
  }, []);

  const remove = useCallback((id: number) => {
    setBubbles(current => current.some(b => b.id === id) ? current.filter(b => b.id !== id) : current);
  }, []);

  const spawn = useCallback((emoji: string, source: HTMLButtonElement) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const container = containerRef.current;
    if (!container) return;
    const host = container.getBoundingClientRect();
    const button = source.getBoundingClientRect();
    const originX = button.left + button.width / 2 - host.left;
    const originY = Math.max(0, host.bottom - button.top - 4);
    const created: Bubble[] = Array.from({ length: BUBBLES_PER_CLICK }, (_, i) => {
      const id = ++nextId.current;
      const delay = i * 75 + Math.round(Math.random() * 45);
      const duration = 2400 + Math.round(Math.random() * 1100);
      return {
        id,
        emoji,
        left: originX + (Math.random() - 0.5) * 32,
        bottom: originY,
        size: 22 + Math.round(Math.random() * 12),
        delay,
        duration,
        drift: Math.round((Math.random() - 0.5) * 88),
        rise: -(360 + Math.round(Math.random() * 200)),
        tilt: Math.round((Math.random() - 0.5) * 42),
      };
    });
    setBubbles(current => [...current, ...created].slice(-MAX_ACTIVE_BUBBLES));
    const maxLife = Math.max(...created.map(b => b.delay + b.duration)) + 300;
    const createdIds = new Set(created.map(b => b.id));
    const timer = window.setTimeout(() => {
      timers.current.delete(timer);
      setBubbles(current => current.filter(b => !createdIds.has(b.id)));
    }, maxLife);
    timers.current.add(timer);
  }, [containerRef]);

  return { bubbles, spawn, remove };
}

export function ReactionPickerButton({
  onReact,
  shiftForSend = false,
}: {
  onReact: (emoji: string, button: HTMLButtonElement) => void;
  shiftForSend?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative shrink-0">
      {open && (
        <div
          role="group"
          aria-label="Emoji reactions"
          className={`absolute bottom-full z-40 mb-3 flex w-max max-w-[calc(100vw-3rem)] items-center gap-0.5 rounded-full bg-white/95 p-1.5 shadow-[0_14px_36px_-8px_rgba(0,0,0,0.22),0_4px_12px_rgba(0,0,0,0.08)] ring-1 ring-black/8 backdrop-blur-xl duration-150 animate-in fade-in-0 zoom-in-95 slide-in-from-bottom-2 sm:gap-1 dark:bg-card/92 dark:shadow-[0_16px_40px_-8px_rgba(0,0,0,0.6)] dark:ring-white/12 ${shiftForSend ? "-right-12" : "right-0"}`}
        >
          {chatReactions.map(([key, emoji, label]) => (
            <button
              key={key}
              type="button"
              title={label}
              aria-label={`React with ${label}`}
              onClick={e => onReact(emoji, e.currentTarget)}
              className="grid size-8.5 shrink-0 cursor-pointer place-items-center rounded-full text-[20px] leading-none transition-all duration-150 ease-out hover:-translate-y-1 hover:scale-125 hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring active:translate-y-0 active:scale-95 motion-reduce:transition-none min-[360px]:size-9 min-[360px]:text-[21px] sm:size-10 sm:text-[22px] dark:hover:bg-highlight/15"
            >
              <span aria-hidden>{emoji}</span>
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        aria-label={open ? "Close reactions" : "Open reactions"}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen(current => !current)}
        className={
          open
            ? "grid size-10 cursor-pointer place-items-center rounded-xl border border-primary/20 bg-primary text-primary-foreground shadow-md shadow-primary/25 transition active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring dark:border-highlight/30 dark:bg-highlight dark:text-secondary-foreground dark:shadow-highlight/20"
            : "grid size-10 cursor-pointer place-items-center rounded-xl border border-border/80 bg-card text-muted-foreground shadow-xs transition hover:border-primary/40 hover:bg-primary/5 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-95 dark:hover:border-highlight/40 dark:hover:bg-highlight/10 dark:hover:text-highlight"
        }
      >
        <SmilePlus aria-hidden className="size-[19px] stroke-[2]" />
      </button>
    </div>
  );
}

export function ReactionBubbles({
  bubbles,
  onDone,
}: {
  bubbles: Bubble[];
  onDone: (id: number) => void;
}) {
  if (!bubbles.length) return null;
  return (
    <div
      aria-hidden="true"
      data-testid="reaction-bubbles"
      className="pointer-events-none absolute inset-0 z-50 overflow-visible select-none"
    >
      {bubbles.map(bubble => {
        const style = {
          left: `${bubble.left}px`,
          bottom: `${bubble.bottom}px`,
          fontSize: `${bubble.size}px`,
          animation: `krikbuzz-bubble ${bubble.duration}ms ease-out ${bubble.delay}ms both`,
          "--drift": `${bubble.drift}px`,
          "--rise": `${bubble.rise}px`,
          "--tilt": `${bubble.tilt}deg`,
        } as CSSProperties;
        return (
          <span
            key={bubble.id}
            data-reaction-bubble={bubble.emoji}
            onAnimationEnd={() => onDone(bubble.id)}
            style={style}
            className="absolute -translate-x-1/2 leading-none will-change-transform"
          >
            {bubble.emoji}
          </span>
        );
      })}
    </div>
  );
}
