"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";

export const chatReactions = [
  ["fire", "🔥", "Fire"],
  ["clap", "👏", "Applause"],
  ["wow", "😮", "Wow"],
  ["heart", "💚", "Love"],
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

const BUBBLES_PER_CLICK = 6;
const MAX_ACTIVE_BUBBLES = 48;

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
      const delay = i * 55 + Math.round(Math.random() * 35);
      const duration = 1400 + Math.round(Math.random() * 650);
      return {
        id,
        emoji,
        left: originX + (Math.random() - 0.5) * 26,
        bottom: originY,
        size: 20 + Math.round(Math.random() * 10),
        delay,
        duration,
        drift: Math.round((Math.random() - 0.5) * 56),
        rise: -(170 + Math.round(Math.random() * 90)),
        tilt: Math.round((Math.random() - 0.5) * 36),
      };
    });
    setBubbles(current => [...current, ...created].slice(-MAX_ACTIVE_BUBBLES));
    const maxLife = Math.max(...created.map(b => b.delay + b.duration)) + 250;
    const createdIds = new Set(created.map(b => b.id));
    const timer = window.setTimeout(() => {
      timers.current.delete(timer);
      setBubbles(current => current.filter(b => !createdIds.has(b.id)));
    }, maxLife);
    timers.current.add(timer);
  }, [containerRef]);

  return { bubbles, spawn, remove };
}

export function ReactionBar({ onReact }: { onReact: (emoji: string, button: HTMLButtonElement) => void }) {
  return (
    <div className="mb-2.5 flex items-center justify-between gap-2">
      <span className="text-[11px] font-semibold text-muted-foreground">React</span>
      <div role="group" aria-label="Chat reactions" className="flex items-center gap-1.5">
        {chatReactions.map(([key, emoji, label]) => (
          <button
            key={key}
            type="button"
            aria-label={`React with ${label}`}
            onClick={e => onReact(emoji, e.currentTarget)}
            className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full border border-border bg-muted/50 text-lg leading-none transition hover:scale-110 hover:border-accent hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-90"
          >
            <span aria-hidden>{emoji}</span>
          </button>
        ))}
      </div>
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
      className="pointer-events-none absolute inset-0 z-20 overflow-hidden select-none"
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
