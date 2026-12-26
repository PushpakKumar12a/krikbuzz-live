"use client";

import { Radio, RefreshCw, WifiOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { LiveStats } from "@/features/analytics/components/live-stats";
import { MatchAnalytics } from "@/features/analytics/components/match-analytics";
import { AskPanel } from "@/features/ask-match/ask-panel";
import { FanChat } from "@/features/chat/fan-chat";
import { InningsSummaries } from "@/features/commentary/innings-summaries";
import { FanBar } from "@/features/fan-polls/fan-bar";
import { PredictionCard } from "@/features/predictions/prediction-card";
import { BallMark, Deliveries } from "@/features/scorecard/deliveries";
import { LiveCrease } from "@/features/scorecard/live-crease";
import { matchSummary, type Scorecard } from "@/features/scorecard/scorecard";
import { PlayerTables } from "@/features/scorecard/tables";
import {
  formatLastUpdated,
  loadCachedMatch,
  saveCachedMatch,
  type CachedMatchEntry,
} from "@/lib/offline/scorecard-cache";
import type { Ball } from "@/lib/realtime/balls";
import { cn } from "@/lib/utils";
import type { FeedStatus } from "@/stores/realtime.slice";
import { Videos } from "@/features/dashboard/videos";
import { Lineups } from "./lineups";
import { MatchCoverage } from "./match-coverage";
import { matchFormat, type Match } from "./data";
import { Crest, MatchNotice } from "./shared";
import { feedLabels, useMatchFeed } from "./use-match-feed";

function Connection({ status, cached, savedAt }: { status: FeedStatus; cached: boolean; savedAt: number | null }) {
  const connected = status === "connected";
  const Icon = connected ? Radio : status === "offline" ? WifiOff : RefreshCw;
  const stamp = !connected && cached && savedAt ? " · Updated " + formatLastUpdated(savedAt) : "";
  return <span role="status" className={cn("flex items-center gap-1.5 text-xs font-bold",
    connected ? "text-highlight" : "text-amber-200")}>
    <Icon aria-hidden size={16} className={cn(connected && "motion-safe:animate-pulse", !connected && status !== "offline" && "motion-safe:animate-spin")} />
    {feedLabels[status]}{!connected && cached && " · Last known score"}{stamp}
  </span>;
}

function Board({ match, ball, card }: { match: Match; ball: Ball; card?: Scorecard | null }) {
  const { score } = ball;
  const name = card?.teams.find(t => t.code === ball.batting_team)?.name;
  const first = ball.innings === 2 && card?.innings[0]?.deliveries.at(-1);
  const over = card?.innings[ball.innings - 1]?.deliveries.filter(b => b.over === ball.over);
  const slots = 6 - (score.legal_balls - (ball.over - 1) * 6);
  const rates = [
    ["Run rate", score.current_rate?.toFixed(2) ?? "—"],
    ...(score.target !== null ? [["Required", score.required_rate?.toFixed(2) ?? "—"], ["Target", score.target.toString()]] :
      [["Balls left", (match.overs_limit * 6 - score.legal_balls).toString()]]),
  ];

  return <>
    <div className="mt-5 grid items-center gap-5 md:grid-cols-[1fr_auto]">
      <div className="flex items-center gap-4 sm:gap-5">
        {name && <Crest name={name} className="w-16 drop-shadow-lg sm:w-24" />}
        <div>
          <p className="font-semibold tracking-tight text-emerald-50 sm:text-lg">{name ?? ball.batting_team}</p>
          <div className="flex items-baseline gap-3 tabular-nums">
            <strong className="font-sport text-[56px] leading-none tracking-tight sm:text-[72px]">{score.runs}/{score.wickets}</strong>
            <span className="text-sm font-semibold text-emerald-50 sm:text-base">{score.overs} overs</span>
          </div>
        </div>
      </div>
      <dl className="flex gap-6 divide-x divide-white/20 md:gap-8">
        {rates.map(([label, value]) => <div key={label} className="pr-6 last:pr-0 md:pr-8">
          <dt className="text-xs font-medium text-emerald-50/85 sm:text-sm">{label}</dt>
          <dd className="mt-0.5 text-xl font-bold tabular-nums sm:text-3xl">{value}</dd>
        </div>)}
      </dl>
    </div>
    <div className="mt-5 flex flex-wrap items-baseline justify-between gap-2">
      <p className="font-bold text-highlight">{matchSummary(ball, match.overs_limit)}</p>
      {first && <p className="text-sm font-semibold">{first.batting_team} {first.score.runs}/{first.score.wickets} ({first.score.overs} ov)</p>}
    </div>
    {over && <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-white/15 pt-4">
      <span className="text-sm font-semibold">Over {ball.over}</span>
      <div className="flex flex-wrap gap-1.5">
        {over.map(b => <BallMark key={b.seq} ball={b} dark />)}
        {!ball.innings_complete && Array.from({ length: slots }, (_, i) =>
          <span key={"slot" + i} aria-hidden className="size-8 rounded-full border border-dashed border-white/35" />)}
      </div>
      <span className="text-sm text-emerald-50">{ball.over_runs} {ball.over_runs === 1 ? "run" : "runs"}</span>
      {ball.extras.no_balls > 0 && !ball.innings_complete && <span className="text-xs font-bold text-highlight">Free hit next</span>}
    </div>}
  </>;
}

const matchTabs = [
  ["live", "Live"],
  ["scorecard", "Scorecard"],
  ["commentary", "Commentary"],
  ["stats", "Live Stats"],
  ["xi", "Playing XI"],
  ["analytics", "Analytics"],
] as const;

type MatchTab = (typeof matchTabs)[number][0];

function MatchTabBar({
  active,
  onSelect,
}: {
  active: MatchTab;
  onSelect: (tab: MatchTab) => void;
}) {
  return (
    <nav
      aria-label="Match views"
      className="mt-4 overflow-x-auto border-b border-border [scrollbar-width:none]"
    >
      <div className="flex min-w-max gap-5 sm:gap-7">
        {matchTabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={active === key}
            onClick={() => onSelect(key)}
            className={cn(
              "shrink-0 cursor-pointer border-b-[3px] border-transparent py-3 text-sm font-bold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:text-[15px]",
              active === key
                ? "border-primary text-primary dark:border-highlight dark:text-highlight"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>
    </nav>
  );
}

function InningsPicker({
  card,
  index,
  onSelect,
}: {
  card: Scorecard;
  index: number;
  onSelect: (index: number) => void;
}) {
  if (card.innings.length < 2) return null;
  return (
    <div role="group" aria-label="Innings" className="mt-4 flex w-fit rounded-xl bg-muted p-1">
      {card.innings.map((innings, i) => (
        <button
          key={innings.team}
          type="button"
          aria-pressed={index === i}
          onClick={() => onSelect(i)}
          className="rounded-lg px-3 py-1.5 text-sm font-semibold text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm"
        >
          {innings.team} · {i ? "2nd" : "1st"} innings
        </button>
      ))}
    </div>
  );
}

export function CachedMatchView({ entry, onRetry }: { entry: CachedMatchEntry; onRetry: () => void }) {
  const { match, ball, card, savedAt } = entry;
  const [tab, setTab] = useState<MatchTab>("live");
  const [pickedInnings, setPickedInnings] = useState<number | null>(null);
  const inningsIndex =
    pickedInnings !== null && card?.innings[pickedInnings]
      ? pickedInnings
      : (card?.innings.length ?? 1) - 1;
  const side = card?.innings[inningsIndex];
  return <>
    <section aria-label="Match updates" className="relative isolate mt-5 overflow-hidden rounded-[20px] bg-linear-to-br from-[#00362f] via-[#045a50] to-[#003b41] p-4 text-white sm:p-7">
      <div aria-hidden className="pointer-events-none absolute -top-40 -right-28 -z-10 size-[500px] rounded-full border-[50px] border-white/4 ring-1 ring-white/5 outline-80 outline-white/2" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold tracking-wider text-emerald-50/85 uppercase">
          {matchFormat(match)}{match.id === "demo" && " · Demo"} · Innings {ball.innings}
        </p>
        <Connection status="offline" cached savedAt={savedAt} />
      </div>
      <Board match={match} ball={ball} card={card} />
    </section>
    <MatchTabBar active={tab} onSelect={setTab} />
    <div className="mt-4">
      <MatchNotice>
        Offline cached scorecard from {formatLastUpdated(savedAt)}. Reconnect to resume updates.
        <Button variant="outline" onClick={onRetry}>Retry</Button>
      </MatchNotice>
    </div>
    {tab === "xi" ? (
      <section aria-label="Playing XI" className="mt-2"><Lineups match={match} /></section>
    ) : card && side && <>
      {tab !== "analytics" && (
        <InningsPicker card={card} index={inningsIndex} onSelect={setPickedInnings} />
      )}
      {tab === "live" && <LiveCrease card={card} side={side} />}
      {tab === "scorecard" && <div className="mt-4"><PlayerTables card={card} side={side} /></div>}
      {tab === "commentary" && <div className="mt-4"><Deliveries key={inningsIndex} matchId={match.id} side={side} card={card} /></div>}
      {tab === "stats" && <LiveStats card={card} side={side} />}
      {tab === "analytics" && <MatchAnalytics key={"analytics-" + ball.cycle} card={card} oversLimit={match.overs_limit} />}
    </>}
  </>;
}

export function MatchFeed({ match }: { match: Match }) {
  const { ball, card, status, error, retry } = useMatchFeed(match, true);
  const [tab, setTab] = useState<MatchTab>("live");
  const [pickedInnings, setPickedInnings] = useState<number | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [cachedFallback, setCachedFallback] = useState<CachedMatchEntry | null>(null);
  const lastSavedKey = useRef("");

  useEffect(() => {
    if (status !== "connected" || !ball) return;
    const count = card ? card.innings.reduce((total, side) => total + side.deliveries.length, 0) : 0;
    const key = `${ball.cycle}:${ball.seq}:${count}`;
    if (lastSavedKey.current === key) return;
    lastSavedKey.current = key;
    const timestamp = Date.now();
    let cancelled = false;
    void saveCachedMatch({ matchId: match.id, match, ball, card: card ?? null, savedAt: timestamp }).then(() => {
      if (!cancelled) setSavedAt(timestamp);
    });
    return () => { cancelled = true; };
  }, [status, match, ball, card]);

  useEffect(() => {
    if (ball || status !== "offline") return;
    let cancelled = false;
    void loadCachedMatch(match.id).then(entry => {
      if (!cancelled && entry) setCachedFallback(entry);
    });
    return () => { cancelled = true; };
  }, [ball, status, match.id]);

  if (!ball && status === "offline" && cachedFallback) {
    return <CachedMatchView entry={cachedFallback} onRetry={() => void retry()} />;
  }

  const inningsIndex =
    pickedInnings !== null && card?.innings[pickedInnings]
      ? pickedInnings
      : (card?.innings.length ?? 1) - 1;
  const side = card?.innings[inningsIndex];

  const loadingCard = (
    <div className="mt-5">{error ? <MatchNotice>
      Scorecard unavailable.
      <Button variant="outline" onClick={() => retry()}>Retry scorecard</Button>
    </MatchNotice> : <Card role="status" className="gap-3 rounded-[18px] border border-border p-5 ring-0">
      <span className="text-sm font-medium text-muted-foreground">Loading scorecard…</span>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(360px,1fr)]">
        <div className="space-y-2.5">
          <Skeleton className="h-8 w-full rounded-lg" />
          <Skeleton className="h-8 w-full rounded-lg" />
          <Skeleton className="h-8 w-3/4 rounded-lg" />
        </div>
        <div className="space-y-2.5">
          <Skeleton className="h-12 w-full rounded-xl" />
          <Skeleton className="h-12 w-full rounded-xl" />
        </div>
      </div>
    </Card>}</div>
  );

  return <div className="mt-5 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_288px] xl:items-start 2xl:grid-cols-[minmax(0,1fr)_312px]">
    <div className="min-w-0">
      <section aria-label="Match updates" className="relative isolate overflow-hidden rounded-[20px] bg-linear-to-br from-[#00362f] via-[#045a50] to-[#003b41] p-4 text-white sm:p-7">
        <div aria-hidden className="pointer-events-none absolute -top-40 -right-28 -z-10 size-[500px] rounded-full border-[50px] border-white/4 ring-1 ring-white/5 outline-80 outline-white/2" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold tracking-wider text-emerald-50/85 uppercase">
            {matchFormat(match)}{match.id === "demo" && " · Demo"}{ball && " · Innings " + ball.innings}
          </p>
          <Connection status={status} cached={!!ball} savedAt={savedAt} />
        </div>
        {ball ? <Board match={match} ball={ball} card={card} /> : <p className="py-8">Waiting for the score</p>}
      </section>

      <MatchTabBar active={tab} onSelect={setTab} />

      {tab === "live" && <>
        {card && side && <LiveCrease card={card} side={side} />}
        {!card && loadingCard}
        {ball && <InningsSummaries id={match.id} cycle={ball.cycle} inningsComplete={ball.innings_complete} />}
        <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1.5fr)_minmax(290px,1fr)] lg:gap-5">
          <div className="flex min-w-0 flex-col gap-4">
            {ball && <FanBar key={match.id + ":" + ball.cycle}
              id={match.id} cycle={ball.cycle} innings={ball.innings} over={ball.over}
              home={match.home_team} away={match.away_team} closed={!!ball.result} />}
            {ball ? <PredictionCard id={match.id} cycle={ball.cycle} innings={ball.innings} over={ball.over}
              connected={status === "connected"} endedEarly={ball.innings_complete && ball.over < match.overs_limit} /> :
              <MatchNotice>Waiting for the next prediction window…</MatchNotice>}
          </div>
          <FanChat id={match.id} />
        </div>
      </>}

      {tab === "scorecard" && (card && side ? <>
        <InningsPicker card={card} index={inningsIndex} onSelect={setPickedInnings} />
        <div className="mt-4"><PlayerTables card={card} side={side} /></div>
      </> : loadingCard)}

      {tab === "commentary" && (card && side ? <>
        <InningsPicker card={card} index={inningsIndex} onSelect={setPickedInnings} />
        <div className="mt-4"><Deliveries key={inningsIndex} matchId={match.id} side={side} card={card} /></div>
      </> : loadingCard)}

      {tab === "stats" && (card && side ? <>
        <InningsPicker card={card} index={inningsIndex} onSelect={setPickedInnings} />
        <LiveStats card={card} side={side} />
      </> : loadingCard)}

      {tab === "xi" && (
        <section id="squads" aria-label="Playing XI" className="mt-2">
          <Lineups match={match} />
        </section>
      )}

      {tab === "analytics" && (card && ball ? (
        <MatchAnalytics key={"analytics-" + ball.cycle} card={card} oversLimit={match.overs_limit} />
      ) : loadingCard)}
    </div>

    <aside
      aria-label="Coverage and videos"
      className="space-y-6 xl:border-l xl:border-border xl:pl-6"
    >
      <MatchCoverage card={card} onSeeAll={() => setTab("analytics")} />
      <Videos sidebar />
    </aside>

    {ball && <AskPanel id={match.id} />}
  </div>;
}
