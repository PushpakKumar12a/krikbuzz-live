"use client";

import { useState } from "react";
import { useMatches, type Match } from "@/features/matches/data";
import { DataView, MatchNotice } from "@/features/matches/shared";
import { useMatchFeed } from "@/features/matches/use-match-feed";
import { finals } from "./archive";
import {
  MatchCoverageHome,
  MostRead,
  OnThisDay,
  SidebarQuickLinks,
  TopStories,
  TrendingPlayers,
} from "./home-sections";
import { ScoreStrip } from "./score-strip";
import { Videos } from "./videos";

const wrap = "mx-auto w-[92%] max-w-[1360px]";
const heading = "mb-4 text-[22px] font-extrabold tracking-tight";

function LiveObserver({ match }: { match: Match }) {
  useMatchFeed(match);
  return null;
}

function Stats() {
  const [index, setIndex] = useState(0);
  const current = finals[index];
  return (
    <section id="numbers" className="scroll-mt-6">
      <h2 className={heading}>By the numbers</h2>
      <a
        href={current.report}
        aria-live="polite"
        className="flex min-h-44 flex-col items-center justify-center rounded-2xl bg-[#d5f5eb] p-5 text-center text-sm leading-snug font-semibold text-[#053f36] hover:bg-[#c3efe1] dark:bg-[#103e36] dark:text-emerald-50 dark:hover:bg-[#124b40]"
      >
        <strong className="mb-2 text-[60px] leading-none font-[750] tracking-tighter text-emerald-700 dark:text-emerald-300">
          {current.stat}
        </strong>
        {current.fact}
      </a>
      <div className="mt-1 flex justify-center">
        {finals.map((final, i) => (
          <button
            key={final.date}
            aria-label={"Stat for " + final.series}
            aria-pressed={index === i}
            className="group grid h-10 w-6 place-items-center"
            onClick={() => setIndex(i)}
          >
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
  const featured =
    matches.find(m => m.status === "live") ??
    matches.find(m => m.status === "scheduled") ??
    matches[0];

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
        <div className="grid gap-7 pt-4 lg:grid-cols-[minmax(0,3fr)_minmax(290px,1fr)]">
          <div className="min-w-0 space-y-8 divide-y divide-border [&>section]:pb-8 [&>section:last-child]:pb-0">
            {matches.length ? (
              <MatchCoverageHome matches={matches} />
            ) : (
              query.data && <MatchNotice>No matches are available yet.</MatchNotice>
            )}
            <TopStories />
            <TrendingPlayers />
            <Videos />
          </div>

          <aside className="min-w-0 border-t border-border pt-6 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-7">
            <Stats />
            <OnThisDay />
            <SidebarQuickLinks />
            <MostRead />
          </aside>
        </div>
      </div>
    </div>
  );
}
