"use client";

import { Award, ChevronRight, Flag, Flame, Zap } from "lucide-react";
import { memo, useMemo } from "react";
import { buildTimeline, type TimelineKind } from "@/features/analytics/utils/calculations";
import type { Scorecard } from "@/features/scorecard/scorecard";
import { cn } from "@/lib/utils";

function momentStyle(kind: TimelineKind) {
  switch (kind) {
    case "wicket":
      return {
        Icon: Flame,
        bg: "from-rose-700 via-rose-600 to-orange-500",
        label: "WKT",
      };
    case "milestone":
      return {
        Icon: Award,
        bg: "from-amber-600 via-amber-500 to-yellow-400",
        label: "50+",
      };
    case "turning-point":
      return {
        Icon: Zap,
        bg: "from-sky-700 via-sky-600 to-cyan-500",
        label: "BIG",
      };
    default:
      return {
        Icon: Flag,
        bg: "from-[#00362f] via-[#006b48] to-emerald-500",
        label: "END",
      };
  }
}

export const MatchCoverage = memo(function MatchCoverage({
  card,
  onSeeAll,
}: {
  card?: Scorecard | null;
  onSeeAll: () => void;
}) {
  const moments = useMemo(() => (card ? buildTimeline(card).slice(0, 5) : []), [card]);

  return (
    <section aria-label="Match Coverage" className="border-b border-border pb-6">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold tracking-tight text-foreground">Match Coverage</h2>
        <button
          type="button"
          onClick={onSeeAll}
          className="inline-flex cursor-pointer items-center gap-0.5 text-xs font-bold text-primary hover:underline dark:text-highlight"
        >
          See all <ChevronRight size={14} aria-hidden />
        </button>
      </div>

      {moments.length ? (
        <ul className="divide-y divide-border/70">
          {moments.map(event => {
            const { Icon, bg, label } = momentStyle(event.kind);
            return (
              <li key={event.id} className="flex items-start gap-3 py-3 first:pt-1 last:pb-0">
                <div
                  aria-hidden
                  className={cn(
                    "relative grid h-[52px] w-[72px] shrink-0 place-items-center overflow-hidden rounded-lg bg-linear-to-br text-white shadow-xs",
                    bg,
                  )}
                >
                  <Icon className="size-5 opacity-95" />
                  <span className="absolute right-1 bottom-0.5 text-[9px] font-extrabold tracking-wide opacity-90 tabular-nums">
                    {event.over}
                  </span>
                  <span className="absolute top-0.5 left-1 text-[8px] font-extrabold tracking-wider opacity-85">
                    {label}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-[13px] leading-snug font-bold text-foreground">
                    {event.title}
                  </p>
                  <p className="mt-1 line-clamp-1 text-[11px] text-muted-foreground">
                    {event.score} · {event.detail}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-xl border border-border bg-muted/30 px-3.5 py-5 text-center text-xs text-muted-foreground">
          Coverage updates appear as wickets and milestones happen.
        </p>
      )}
    </section>
  );
});
