"use client";

import { ChevronLeft, ChevronRight, Play } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { matchFormat, matchPath, statusLabel, type Match } from "@/features/matches/data";
import { Crest, MatchNotice } from "@/features/matches/shared";
import { feedLabels } from "@/features/matches/use-match-feed";
import { matchSummary } from "@/features/scorecard/scorecard";
import { useAppSelector } from "@/stores/hooks";
import { cn } from "@/lib/utils";
import { finals, type Final } from "./archive";

const card = "flex min-w-0 flex-col rounded-2xl border border-border/70 bg-card px-4 pt-3.5 shadow-[0_3px_10px_#1325230d] transition-colors hover:border-emerald-600/60";
const cardTop = "mb-3 flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground";
const actions = "mt-auto flex items-center gap-5 border-t border-border/70 text-[13px] font-bold [&_a]:flex [&_a]:h-10 [&_a]:items-center [&_a]:gap-1.5 [&_a:hover]:underline";

export function ResultCard({ final }: { final: Final }) {
  return (
    <article className={card}>
      <div className={cardTop}>
        <span className="text-[10.5px] font-extrabold tracking-widest text-emerald-700 uppercase dark:text-emerald-300">Archive</span>
        <span className="truncate">{final.series} · Final</span>
      </div>
      <div className="space-y-2">
        {final.teams.map(team => (
          <div key={team.flag} className="flex h-7 items-center gap-2.5 font-bold tracking-tight">
            <Image src={"/" + team.flag + ".png"} alt="" width={24} height={16} className="h-4 w-6 rounded-[2px] object-cover ring-1 ring-black/5" />
            <span className="truncate">{team.name}</span>
            <span className="ml-auto text-xs font-medium text-muted-foreground">({team.overs} ov)</span>
            <span className="tabular-nums">{team.score}</span>
          </div>
        ))}
      </div>
      <p className="mt-3 mb-2.5 flex flex-wrap items-center justify-between gap-x-1 text-[13px] font-medium">
        {final.result}<span className="text-xs text-muted-foreground">{final.date}</span>
      </p>
      <div className={actions}>
        <a href={final.report}>Match report</a>
        <a href={final.video}><Play size={12} fill="currentColor" aria-hidden />Highlights</a>
      </div>
    </article>
  );
}

function FixtureCard({ match }: { match: Match }) {
  const feed = useAppSelector(state => match.status === "live" && state.realtime.matchId === match.id ? state.realtime : null);
  const ball = feed?.latest;
  const cardData = feed?.card;
  return (
    <article className={card}>
      <Link href={matchPath(match)}>
        <div className={cardTop}>
          <span className={cn("flex items-center gap-1.5 text-[10.5px] font-extrabold tracking-widest uppercase",
            { live: "text-destructive", scheduled: "text-blue-700 dark:text-blue-300", completed: "text-muted-foreground" }[match.status])}>
            {match.status === "live" && <span className="size-2 rounded-full bg-current" />}
            {feed && ball ? feedLabels[feed.status] : statusLabel[match.status]}
          </span>
          <span>{matchFormat(match)}{match.id === "demo" && " · Demo match"}</span>
        </div>
        <div className="space-y-2">
          {[match.home_team, match.away_team].map(name => {
            const code = cardData?.teams.find(t => t.name === name)?.code;
            const score = cardData?.innings.find(i => i.team === code)?.deliveries.at(-1)?.score;
            return <div key={name} className="flex h-7 items-center gap-2 font-bold tracking-tight">
              <Crest name={name} className="w-7" /><span className="truncate">{name}</span>
              {score && <span className="ml-auto shrink-0 tabular-nums">
                <span className="text-xs font-medium text-muted-foreground">({score.overs})</span> {score.runs}/{score.wickets}
              </span>}
            </div>;
          })}
        </div>
        <p className="mt-3 mb-2.5 text-[13px] font-medium">{ball ?
          (feed.status === "connected" ? matchSummary(ball, match.overs_limit) : "Last known score") :
          match.overs_limit + " overs per side"}</p>
      </Link>
      <div className={actions}>
        <Link href={matchPath(match)}>View match<ChevronRight size={14} aria-hidden /></Link>
        <Link href={matchPath(match) + "#squads"}>Squads</Link>
      </div>
    </article>
  );
}

const filters = { all: "Matches", live: "Live", scheduled: "Upcoming", completed: "Results", T20: "T20", ODI: "ODI" };

export function ScoreStrip({ matches }: { matches: Match[] }) {
  const [filter, setFilter] = useState<keyof typeof filters>("all");
  const rail = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  const cards = [
    ...matches.map(match => ({
      key: "match-" + match.id, status: match.status, format: matchFormat(match),
      card: <FixtureCard match={match} />,
    })),
    ...finals.map(final => ({
      key: final.date, status: "completed", format: final.format, card: <ResultCard final={final} />,
    })),
  ];
  const visible = cards.filter(item => filter === "all" || item.status === filter || item.format === filter);

  useEffect(() => {
    const node = rail.current;
    if (!node) return;
    function update() {
      if (node) setEdges({ start: node.scrollLeft < 1, end: node.scrollWidth - node.clientWidth - node.scrollLeft < 1 });
    }
    const observer = new ResizeObserver(update);
    observer.observe(node);
    node.addEventListener("scroll", update);
    return () => {
      observer.disconnect();
      node.removeEventListener("scroll", update);
    };
  }, [visible.length]);

  function move(direction: number) {
    const node = rail.current;
    if (!node?.firstElementChild) return;
    node.scrollBy({ left: direction * (node.firstElementChild.clientWidth + 12), behavior: "smooth" });
  }

  return (
    <section aria-label="Match centre">
      <div className="flex items-center justify-between gap-3">
        <div className="flex gap-2 overflow-x-auto py-1 [scrollbar-width:none]" role="group" aria-label="Match filters">
          {Object.entries(filters).map(([value, label]) => (
            <button key={value} aria-pressed={filter === value}
              className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border/75 bg-card px-3.5 text-sm font-semibold text-muted-foreground hover:border-emerald-600 focus-visible:-outline-offset-2 aria-pressed:border-emerald-700 aria-pressed:bg-emerald-700 aria-pressed:text-white"
              onClick={() => { setFilter(value as keyof typeof filters); rail.current?.scrollTo(0, 0); }}>
              {value === "live" && <span className="size-2 rounded-full bg-rose-500" />}
              {label}{value === "all" && " (" + cards.length + ")"}
            </button>
          ))}
        </div>
        <div className="hidden gap-2 sm:flex">
          {[-1, 1].map(dir => (
            <button key={dir} className="grid size-9 place-items-center rounded-full border border-border bg-card enabled:hover:border-emerald-600 disabled:opacity-40"
              aria-label={dir < 0 ? "Previous matches" : "Next matches"}
              disabled={!visible.length || (dir < 0 ? edges.start : edges.end)} onClick={() => move(dir)}>
              {dir < 0 ? <ChevronLeft size={18} /> : <ChevronRight size={18} />}
            </button>
          ))}
        </div>
      </div>
      {visible.length ? (
        <div ref={rail} className="grid snap-x snap-mandatory auto-cols-[min(90%,330px)] grid-flow-col gap-3 overflow-x-auto pt-2 pb-4 [scrollbar-width:none] min-[640px]:auto-cols-[calc((100%-12px)/2)] min-[990px]:auto-cols-[calc((100%-24px)/3)] min-[1300px]:auto-cols-[calc((100%-36px)/4)]">
          {visible.map(item => <div key={item.key} className="grid min-w-0 snap-start focus-within:[&_a]:-outline-offset-2">{item.card}</div>)}
        </div>
      ) : (
        <div className="py-3">
          <MatchNotice>
            {filter === "live" ? "No matches are live right now." : "No upcoming matches right now."}
            <button className="font-bold text-accent" onClick={() => setFilter("all")}>Show all matches</button>
          </MatchNotice>
        </div>
      )}
    </section>
  );
}
