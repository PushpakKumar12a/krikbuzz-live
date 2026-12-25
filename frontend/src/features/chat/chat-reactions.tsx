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
}: {
  onReact: (emoji: string, button: HTMLButtonElement) => void;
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
          className="absolute right-0 bottom-full z-40 mb-2 grid w-max grid-cols-4 gap-1.5 rounded-2xl border border-border bg-card p-2 shadow-xl"
        >
          {chatReactions.map(([key, emoji, label]) => (
            <button
              key={key}
              type="button"
              aria-label={`React with ${label}`}
              onClick={e => onReact(emoji, e.currentTarget)}
              className="grid size-10 cursor-pointer place-items-center rounded-xl border border-transparent bg-muted/60 text-xl leading-none transition hover:scale-110 hover:border-accent hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-90"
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
        className="grid size-10 cursor-pointer place-items-center rounded-xl border border-border bg-muted/50 text-foreground transition hover:border-accent hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-95"
      >
        <SmilePlus aria-hidden className="size-5 text-accent" />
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
