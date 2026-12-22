"use client";

import { ChevronRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { matchFormat, matchPath, useMatches, type Match } from "@/features/matches/data";
import { DataView, MatchNotice } from "@/features/matches/shared";
import { useMatchFeed } from "@/features/matches/use-match-feed";
import { matchSummary } from "@/features/scorecard/scorecard";
import { useAppSelector } from "@/stores/hooks";
import { finals, icc } from "./archive";
import { ScoreStrip } from "./score-strip";
import { Videos } from "./videos";

const wrap = "mx-auto w-[92%] max-w-[1360px]";
const heading = "mb-4 text-[22px] font-bold tracking-tight";
const shortcuts = [
  ["Match schedule", "/matches"], ["Team squads", "/teams"], ["Match archive", "/archive"],
  ["Video highlights", "#videos"], ["ICC rankings", icc + "/rankings"],
  ["Champions Trophy 2025", finals[0].report], ["T20 World Cup 2024", finals[2].report],
];

function LiveObserver({ match }: { match: Match }) {
  useMatchFeed(match);
  return null;
}

function FeaturedScore({ match }: { match: Match }) {
  const feed = useAppSelector(state => state.realtime.matchId === match.id ? state.realtime : null);
  const ball = feed?.latest;
  if (!ball) return null;
  return <Link href={matchPath(match)} className="mb-3 flex items-center justify-between gap-2 rounded-xl bg-stadium px-4 py-3 text-white">
    <div>
      <p className="text-lg font-bold tabular-nums">{ball.batting_team} {ball.score.runs}/{ball.score.wickets} <span className="text-sm font-medium">({ball.score.overs} ov)</span></p>
      <p className="text-xs font-medium text-highlight">{feed.status === "connected" ? matchSummary(ball, match.overs_limit) : "Last known score"}</p>
    </div>
    <ChevronRight aria-hidden size={18} />
  </Link>;
}

function Featured({ match }: { match: Match }) {
  const href = matchPath(match);
  return (
    <section id="featured" className="scroll-mt-6">
      <h2 className={heading}>Featured</h2>
      <div className="grid items-start gap-5 md:grid-cols-2">
        <Link href={href} className="relative aspect-video overflow-hidden rounded-xl bg-stadium" aria-label="Open featured match">
          <Image src="/faceoff.png" alt="" fill preload sizes="(min-width: 1024px) 34vw, (min-width: 768px) 45vw, 92vw" className="object-cover object-right" />
        </Link>
        <div>
          <p className="mb-1.5 text-xs font-bold tracking-widest text-emerald-700 uppercase dark:text-emerald-300">
            {matchFormat(match)} · {{ scheduled: "Match preview", live: "Live match", completed: "Match review" }[match.status]}
          </p>
          <h1 className="mb-3 text-[clamp(26px,2.3vw,36px)] leading-[1.13] font-[750] tracking-[-.035em] text-balance">
            <Link className="hover:underline" href={href}>{match.home_team} vs {match.away_team}</Link>
          </h1>
          {match.status === "live" && <FeaturedScore match={match} />}
          <ul className="divide-y divide-border text-[15px] font-medium">
            {[[href, "Match overview and format"], [href + "#squads", "Both squads and batting orders"]].map(([url, title]) => (
              <li key={url}>
                <Link className="flex items-center gap-3 py-3 hover:underline" href={url}>
                  <span className="size-1.5 shrink-0 rounded-full bg-emerald-600" />{title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Stats() {
  const [index, setIndex] = useState(0);
  const current = finals[index];
  return (
    <section id="numbers" className="scroll-mt-6">
      <h2 className={heading}>By the numbers</h2>
      <a href={current.report} aria-live="polite" className="flex min-h-44 flex-col items-center justify-center rounded-2xl bg-[#d5f5eb] p-5 text-center text-sm leading-snug font-semibold text-[#053f36] hover:bg-[#c3efe1] dark:bg-[#103e36] dark:text-emerald-50 dark:hover:bg-[#124b40]">
        <strong className="mb-2 text-[60px] leading-none font-[750] tracking-tighter text-emerald-700 dark:text-emerald-300">{current.stat}</strong>
        {current.fact}
      </a>
      <div className="mt-1 flex justify-center">
        {finals.map((final, i) => (
          <button key={final.date} aria-label={"Stat for " + final.series} aria-pressed={index === i}
            className="group grid h-10 w-6 place-items-center" onClick={() => setIndex(i)}>
            <span className="size-2.5 rounded-full bg-border group-aria-pressed:bg-emerald-600 dark:group-aria-pressed:bg-emerald-300" />
          </button>
        ))}
      </div>
    </section>
  );
}

export function Dashboard() {
  const query = useMatches();
  const matches = query.data ?? [];
  const featured = matches.find(m => m.status === "live") ?? matches.find(m => m.status === "scheduled") ?? matches[0];

  return (
    <div className="min-h-dvh bg-card pb-12 dark:bg-background">
      {featured?.status === "live" && <LiveObserver key={featured.id} match={featured} />}
      <div className="bg-linear-to-b from-[#edf1f3] to-card pt-4 dark:from-[#121e23] dark:to-background">
        <div className={wrap}>
          <DataView query={query} label="matches">
            {data => <ScoreStrip matches={data} />}
          </DataView>
        </div>
      </div>
      <div className={wrap}>
        <div className="flex gap-2.5 overflow-x-auto pt-1 pb-6 [scrollbar-width:none]" aria-label="Quick links" role="group">
          {shortcuts.map(([label, href]) => (
            <Link key={href} href={href} className="flex shrink-0 items-center justify-center gap-3 rounded-lg border border-border px-3.5 py-2 text-sm font-medium hover:bg-muted focus-visible:-outline-offset-2">
              {label}<ChevronRight size={14} aria-hidden />
            </Link>
          ))}
        </div>
        <div className="grid gap-7 lg:grid-cols-[minmax(0,3fr)_minmax(290px,1fr)]">
          <div className="space-y-8 divide-y divide-border pt-2 [&>section:first-child:not(:last-child)]:pb-8">
            {featured ? <Featured match={featured} /> : query.data && <MatchNotice>No matches are available yet.</MatchNotice>}
            <Videos />
          </div>
          <aside className="border-t border-border pt-5 lg:border-t-0 lg:border-l lg:pt-2 lg:pl-7">
            <Stats />
            <section className="mt-4 border-t border-border pt-6">
              <h2 className={heading}>From the archive</h2>
              <ul className="divide-y divide-border">
                {finals.map(final => (
                  <li key={final.date} className="py-3 first:pt-0">
                    <a href={final.report} className="group block">
                      <p className="mb-1 text-xs font-medium text-muted-foreground">{final.series} · {final.date.slice(-4)}</p>
                      <p className="font-bold group-hover:underline">{final.result}</p>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
