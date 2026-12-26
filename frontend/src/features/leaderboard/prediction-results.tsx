"use client";

import { Award, ChevronDown, Flame, Target, Trophy } from "lucide-react";
import Link from "next/link";
import { memo, useState } from "react";
import { Button } from "@/components/ui/button";
import { useMatchLogin } from "@/features/auth/session";
import { progress } from "@/features/achievements/streaks";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useAppSelector } from "@/stores/hooks";
import { useHistory, useStandings, type MatchCycle, type Standings } from "./data";

const notice = "py-6 text-center text-sm text-muted-foreground";
const heading = "sticky top-0 bg-muted text-xs font-bold text-muted-foreground [&_th]:py-2";
const row = "border-t border-border text-sm tabular-nums [&_td]:py-3";

function Unavailable({ retry }: { retry: () => void }) {
  return <div role="status" className={notice}>
    Results unavailable. <Button variant="outline" onClick={retry}>Retry</Button>
  </div>;
}

function Rankings({ match, live }: { match: MatchCycle; live: Standings | null }) {
  const { data, retry, error } = useStandings(match, live);
  if (error && (!data || data.through_seq < match.settled)) {
    return <div className="grid h-80 place-items-center px-4"><Unavailable retry={retry} /></div>;
  }
  if (!data) {
    return <div className="grid h-80 place-items-center px-4"><p className={notice} role="status">Loading standings…</p></div>;
  }
  if (!data.entries.length) {
    return (
      <div className="flex h-80 flex-col items-center justify-center gap-2 px-4 py-4 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/empty-leaderboard.jpg"
          alt="No one on the leaderboard yet"
          width={192}
          height={144}
          className="h-36 w-48 rounded-2xl bg-white object-contain p-1 dark:ring-1 dark:ring-white/10"
        />
        <p className="text-sm font-bold text-foreground">No one is on the leaderboard yet</p>
        <p className="max-w-xs text-xs text-muted-foreground">
          Rankings appear after the first over with predictions is scored.
        </p>
      </div>
    );
  }
  return <div className="flex h-80 flex-col">
    <div className="min-h-0 flex-1 overflow-y-auto">
      <table aria-label="Prediction leaderboard" className="w-full table-fixed text-right">
        <thead className={heading}><tr>
          <th className="w-10 text-center sm:w-16">Rank</th><th className="pl-3 text-left">Fan</th>
          <th className="hidden w-24 sm:table-cell">Correct</th>
          <th className="w-16 sm:w-28">Accuracy</th><th className="w-16 pr-3 sm:w-28 sm:pr-6">Points</th>
        </tr></thead>
        <tbody>{data.entries.map(entry => <tr key={entry.rank} className={cn(row, entry.rank === 1 && "bg-secondary/10")}>
          <td className="text-center"><span className={cn("inline-grid size-6 place-items-center rounded-full font-bold",
            entry.rank === 1 ? "bg-highlight text-stadium" : "text-muted-foreground")}>{entry.rank}</span></td>
          <th scope="row" className="truncate pl-3 text-left font-bold" title={entry.name}>{entry.name}</th>
          <td className="hidden sm:table-cell">{entry.correct}/{entry.scored}</td>
          <td>{entry.accuracy}%</td>
          <td className="pr-3 font-extrabold text-accent sm:pr-6">{entry.points}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <p className="shrink-0 border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
      Top 50 this match · 10 points for an exact pick, 3 for the next closest range.
    </p>
  </div>;
}

function MyPicks({ match }: { match: MatchCycle }) {
  const login = useMatchLogin(match.id);
  const { signedIn, data, error, refetch } = useHistory(match);
  if (!signedIn || (error instanceof ApiError && error.status === 401)) return (
    <p className={notice}><Link {...login} className="font-bold text-accent underline">Log in</Link> to see your picks and accuracy.</p>
  );
  if (error) return <Unavailable retry={refetch} />;
  if (!data) return <p role="status" className={notice}>Loading your picks…</p>;
  if (!data.predictions.length) return <p className={notice}>You haven’t made a prediction in this match yet.</p>;
  const { current, best, badges } = progress(data.predictions);
  return <>
    <dl className="grid grid-cols-3 gap-2 divide-x divide-border py-4 text-center">
      {[["Points", data.points], ["Correct", data.correct + "/" + data.scored],
        ["Accuracy", data.accuracy === null ? "—" : data.accuracy + "%"]].map(([name, value]) =>
        <div key={name}><dt className="text-xs font-semibold text-muted-foreground">{name}</dt>
          <dd className="text-2xl font-extrabold tabular-nums">{value}</dd></div>)}
    </dl>
    <div className="mx-3 mb-4 rounded-xl bg-muted/60 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-bold">
        <span className="inline-flex items-center gap-1.5">
          <Flame aria-hidden className="size-4 text-orange-500" />Exact pick streak · {current}
        </span>
        <span className="text-xs text-muted-foreground">Best this match · {best}</span>
      </div>
      <ul aria-label="Achievements" className="mt-3 flex flex-wrap gap-2">
        {badges.map(badge => <li key={badge.name} className={cn("flex-1 rounded-lg border px-2 py-2 text-center text-xs",
          badge.earned ? "border-emerald-500/40 bg-emerald-100 text-emerald-950 dark:bg-emerald-950 dark:text-highlight" :
            "border-border text-muted-foreground")}>
          <span className="sr-only">{badge.earned ? "Earned" : "Locked"} </span>
          <span className="flex items-center justify-center gap-1 font-bold">
            <Award className="size-4 shrink-0" aria-hidden />{badge.name}
          </span>
          <span className="mt-1 block">{badge.rule}</span>
        </li>)}
      </ul>
    </div>
    <div className="max-h-72 overflow-y-auto">
      <table aria-label="Prediction history" className="w-full text-center">
        <thead className={heading}><tr><th>Innings</th><th>Over</th><th>Pick</th><th>Runs</th><th>Points</th></tr></thead>
        <tbody>{data.predictions.map(pick => <tr key={pick.innings + "-" + pick.over} className={row}>
          <td>{pick.innings === 1 ? "1st" : "2nd"}</td><td>{pick.over}</td>
          <td className="font-bold">{pick.bucket}</td><td>{pick.actual_runs ?? "—"}</td>
          <td className={cn("font-bold", pick.points === 10 && "text-accent")}>
            {pick.points ?? (pick.status === "void" ? "Void" : "Pending")}
          </td>
        </tr>)}</tbody>
      </table>
    </div>
    <p className="px-4 py-3 text-xs text-muted-foreground">Accuracy counts exact picks. Pending and void overs are excluded.</p>
  </>;
}

export const PredictionResults = memo(function PredictionResults({ id, cycle }: { id: string; cycle: number }) {
  const [open, setOpen] = useState<"board" | "mine" | null>("board");
  const standings = useAppSelector(state => state.realtime.standings);
  const settled = useAppSelector(state => state.realtime.settled);
  const status = useAppSelector(state => state.realtime.status);
  const live = standings?.cycle === cycle && standings.match_id === id ? standings : null;
  const leader = live?.entries[0];
  const match = { id, cycle, settled };
  return <section aria-label="Prediction results" className="min-w-0 border-t border-border">
    <div className="flex items-center justify-between gap-1 p-1.5">
      <Button variant="ghost" className="h-10 gap-2 px-2 font-bold sm:px-4" aria-expanded={open === "board"}
        onClick={() => setOpen(open === "board" ? null : "board")}>
        <Trophy className="text-upcoming" aria-hidden /> Leaderboard
        <ChevronDown aria-hidden className={cn(open === "board" && "rotate-180")} />
      </Button>
      {leader && <p className="hidden min-w-0 items-center gap-2 text-sm sm:flex">
        <span className="truncate font-bold">{leader.name}</span>
        <span className="shrink-0 text-accent">{leader.points} pts</span>
      </p>}
      <Button variant="ghost" className="h-10 gap-2 px-2 font-bold sm:px-4" aria-expanded={open === "mine"}
        onClick={() => setOpen(open === "mine" ? null : "mine")}>
        <Target aria-hidden className="text-accent" /> My picks
        <ChevronDown aria-hidden className={cn(open === "mine" && "rotate-180")} />
      </Button>
    </div>
    {open && <div className="overflow-hidden rounded-b-2xl border-t border-border">
      {status !== "connected" && <p role="status" className="bg-muted px-4 py-2 text-xs">
        {status === "offline" ? "Offline" : "Catching up"} · Results may be out of date
      </p>}
      {open === "board" ? <Rankings match={match} live={live} /> : <MyPicks match={match} />}
    </div>}
  </section>;
});
