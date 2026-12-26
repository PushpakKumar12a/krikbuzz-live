"use client";

import { ChevronRight, Plus } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { matchFormat, matchPath, useTeams, type Match } from "@/features/matches/data";
import { PlayerAvatar } from "@/features/scorecard/player-avatar";
import { matchSummary } from "@/features/scorecard/scorecard";
import { cn } from "@/lib/utils";
import { useAppSelector } from "@/stores/hooks";
import { finals, icc, type Final } from "./archive";

const heading = "text-[22px] font-extrabold tracking-tight text-foreground";
const iccPoster = (poster: string) =>
  "https://images.icc-cricket.com/image/upload/t_ratio16_9-size20-webp/" + poster;

function LiveMatchPill({ match }: { match: Match }) {
  const feed = useAppSelector(state => (state.realtime.matchId === match.id ? state.realtime : null));
  const ball = feed?.latest;
  return (
    <Link
      href={matchPath(match)}
      className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/60 px-4 py-3 transition-colors hover:border-accent"
    >
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-[11px] font-extrabold tracking-wide uppercase">
          <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
            <span aria-hidden className="size-1.5 rounded-full bg-current motion-safe:animate-pulse" />
            {match.status === "live" ? "Live" : match.status}
          </span>
          {ball && (
            <span className="text-muted-foreground">
              {ball.innings === 1 ? "1st Inn" : "2nd Inn"}
            </span>
          )}
        </p>
        <p className="mt-0.5 truncate text-sm font-extrabold tabular-nums sm:text-[15px]">
          {ball ? (
            <>
              {ball.batting_team} {ball.score.runs}/{ball.score.wickets}{" "}
              <span className="font-semibold text-muted-foreground">({ball.score.overs} ov)</span>
              <span className="ml-2 text-xs font-medium text-primary dark:text-highlight">
                {feed?.status === "connected"
                  ? matchSummary(ball, match.overs_limit)
                  : "Last known score"}
              </span>
            </>
          ) : (
            `${match.home_team} vs ${match.away_team}`
          )}
        </p>
      </div>
      <ChevronRight aria-hidden size={18} className="shrink-0 text-muted-foreground" />
    </Link>
  );
}

const teamCodes: Record<string, string> = {
  "Mumbai Breakers": "MBR",
  "Bengaluru Blaze": "BLZ",
  "New Zealand": "NZ",
  "South Africa": "SA",
  India: "IND",
  Australia: "AUS",
  England: "ENG",
  Pakistan: "PAK",
  "Sri Lanka": "SL",
  "West Indies": "WI",
};

function teamShort(name: string) {
  if (teamCodes[name]) return teamCodes[name];
  const words = name.trim().split(/\s+/);
  if (words.length >= 2) return (words[0][0] + words[1].slice(0, 2)).toUpperCase();
  return name.slice(0, 3).toUpperCase();
}

type CoverageTab =
  | { kind: "match"; id: string; short: string; sub: string; match: Match }
  | { kind: "final"; id: string; short: string; sub: string; final: Final };

export function MatchCoverageHome({ matches }: { matches: Match[] }) {
  const tabs: CoverageTab[] = [
    ...matches.slice(0, 3).map(match => ({
      kind: "match" as const,
      id: "m-" + match.id,
      short: `${teamShort(match.home_team)} vs ${teamShort(match.away_team)}`,
      sub: `${matchFormat(match)}${match.id === "demo" ? " · Demo" : ""}`,
      match,
    })),
    ...finals.slice(0, 4).map(final => ({
      kind: "final" as const,
      id: "f-" + final.date,
      short: final.teams.map(t => teamShort(t.name)).join(" vs "),
      sub: `${final.series} · ${final.date.slice(-4)}`,
      final,
    })),
  ];
  const [selectedId, setSelectedId] = useState<string>(tabs[0]?.id ?? "");
  const active = tabs.find(t => t.id === selectedId) ?? tabs[0];
  if (!active) return null;

  return (
    <section id="featured" aria-label="Match Coverage" className="scroll-mt-6">
      <h2 className={heading}>Match Coverage</h2>

      <div
        role="tablist"
        aria-label="Covered matches"
        className="mt-3 mb-5 flex gap-6 overflow-x-auto border-b border-border [scrollbar-width:none] sm:gap-8"
      >
        {tabs.map(tab => {
          const selected = tab.id === active.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setSelectedId(tab.id)}
              className={cn(
                "shrink-0 cursor-pointer border-b-[3px] pb-3 text-left transition-colors",
                selected
                  ? "border-primary dark:border-highlight"
                  : "border-transparent hover:border-border",
              )}
            >
              <span
                className={cn(
                  "block text-base font-extrabold tracking-tight whitespace-nowrap sm:text-[17px]",
                  selected ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {tab.short}
              </span>
              <span className="mt-0.5 block text-xs font-medium whitespace-nowrap text-muted-foreground sm:text-[13px]">
                {tab.sub}
              </span>
            </button>
          );
        })}
      </div>

      {active.kind === "match" ? (
        <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div>
            <Link
              href={matchPath(active.match)}
              className="relative block aspect-video overflow-hidden rounded-xl bg-stadium"
              aria-label="Open covered match"
            >
              <Image
                src="/faceoff.png"
                alt=""
                fill
                preload
                sizes="(min-width: 1024px) 38vw, (min-width: 768px) 50vw, 92vw"
                className="object-cover object-right"
              />
            </Link>
            <p className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-muted-foreground">
              <Link href="/matches" className="hover:text-foreground hover:underline">
                Fixtures &amp; results
              </Link>
              <span aria-hidden>·</span>
              <Link href={matchPath(active.match) + "#squads"} className="hover:text-foreground hover:underline">
                Squads
              </Link>
              <span aria-hidden>·</span>
              <Link href="/archive" className="hover:text-foreground hover:underline">
                Archive
              </Link>
            </p>
          </div>

          <div className="min-w-0">
            <h1 className="mb-3 text-[clamp(24px,2.2vw,32px)] leading-[1.15] font-extrabold tracking-tight text-balance">
              <Link className="hover:underline" href={matchPath(active.match)}>
                {active.match.status === "live" ? "Live · " : ""}
                {active.match.home_team} vs {active.match.away_team}
              </Link>
            </h1>
            <LiveMatchPill match={active.match} />
            <ul className="space-y-2.5 text-sm font-semibold">
              {[
                [matchPath(active.match), "Live scorecard & ball-by-ball updates"],
                [matchPath(active.match), "Live Stats, Spike Graph & Wagon Zone"],
                [matchPath(active.match), "Over predictions & live leaderboard"],
                [matchPath(active.match) + "#squads", "Both squads and batting orders"],
              ].map(([url, title]) => (
                <li key={title}>
                  <Link href={url} className="flex items-start gap-2.5 hover:text-primary hover:underline dark:hover:text-highlight">
                    <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-primary dark:bg-highlight" />
                    <span>{title}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : (
        <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div>
            <a
              href={active.final.report}
              className="relative block aspect-video overflow-hidden rounded-xl bg-stadium"
              aria-label={active.final.headline}
            >
              <Image
                src={iccPoster(active.final.poster)}
                alt=""
                fill
                unoptimized
                loading="lazy"
                className="object-cover"
              />
            </a>
            <p className="mt-2.5 flex flex-wrap items-center gap-x-2 text-xs font-semibold text-muted-foreground">
              <Link href="/archive" className="hover:text-foreground hover:underline">
                Full archive
              </Link>
              <span aria-hidden>·</span>
              <a href={active.final.video} className="hover:text-foreground hover:underline">
                Match highlights
              </a>
            </p>
          </div>
          <div className="min-w-0">
            <h2 className="mb-3 text-[clamp(22px,2vw,28px)] leading-[1.16] font-extrabold tracking-tight">
              <a href={active.final.report} className="hover:underline">
                {active.final.headline}
              </a>
            </h2>
            <a
              href={active.final.report}
              className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/60 px-4 py-3 hover:border-accent"
            >
              <div>
                <p className="text-[11px] font-extrabold tracking-wide text-muted-foreground uppercase">
                  Final · {active.final.venue}
                </p>
                <p className="mt-0.5 text-sm font-extrabold">{active.final.result}</p>
              </div>
              <ChevronRight aria-hidden size={18} className="shrink-0 text-muted-foreground" />
            </a>
            <p className="text-sm text-muted-foreground">{active.final.fact}</p>
          </div>
        </div>
      )}
    </section>
  );
}

export function TopStories() {
  return (
    <section aria-label="Top Stories">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className={heading}>Top Stories</h2>
        <Link
          href="/news"
          className="inline-flex items-center gap-0.5 text-sm font-bold text-primary hover:underline dark:text-highlight"
        >
          See all <ChevronRight size={15} aria-hidden />
        </Link>
      </div>
      <div className="grid border-t border-border/80 sm:grid-cols-2 sm:gap-x-8">
        {finals.map(final => (
          <a
            key={final.date}
            href={final.report}
            className="group flex items-start gap-4 border-b border-border/80 py-4 last:border-b-0 sm:[&:nth-last-child(-n+2)]:border-b-0"
          >
            <div className="relative h-[74px] w-[132px] shrink-0 overflow-hidden rounded-xl bg-stadium sm:h-[84px] sm:w-[150px]">
              <Image
                src={iccPoster(final.poster)}
                alt=""
                fill
                unoptimized
                loading="lazy"
                className="object-cover transition-transform group-hover:scale-105"
              />
            </div>
            <div className="min-w-0 flex-1 pt-0.5">
              <h3 className="line-clamp-2 text-[15px] leading-[1.35] font-bold tracking-tight text-foreground group-hover:underline sm:text-base">
                {final.headline}
              </h3>
              <p className="mt-1.5 text-xs font-normal text-muted-foreground">
                {final.date} · {final.series}
              </p>
            </div>
          </a>
        ))}
      </div>
    </section>
  );
}

export function TrendingPlayers() {
  const query = useTeams();
  const players = (query.data ?? []).flatMap(team =>
    team.players.slice(0, 5).map(name => ({ name, code: team.code, team: team.name })),
  );
  if (!players.length) return null;

  return (
    <section aria-label="Trending Players">
      <h2 className={cn(heading, "mb-3")}>Trending Players</h2>
      <div className="flex flex-wrap gap-2">
        {players.map(player => (
          <Link
            key={`${player.code}-${player.name}`}
            href={`/teams#${player.code}`}
            title={`${player.name} (${player.team})`}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-card py-1.5 pr-3 pl-2 text-sm font-semibold text-foreground transition-colors hover:border-accent hover:bg-muted/50"
          >
            <PlayerAvatar name={player.name} size={22} />
            <span>{player.name}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function OnThisDay() {
  const item = finals[0];
  return (
    <section aria-label="On This Day" className="mt-6 border-t border-border pt-6">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold tracking-tight">On This Day</h2>
        <Link
          href="/archive"
          className="inline-flex items-center gap-0.5 text-xs font-bold text-primary hover:underline dark:text-highlight"
        >
          See all <ChevronRight size={14} aria-hidden />
        </Link>
      </div>
      <a href={item.report} className="group block overflow-hidden rounded-2xl border border-border bg-stadium text-white">
        <div className="relative aspect-[16/10] w-full overflow-hidden">
          <Image
            src={iccPoster(item.poster)}
            alt=""
            fill
            unoptimized
            loading="lazy"
            className="object-cover transition-transform group-hover:scale-105"
          />
        </div>
        <div className="px-4 py-3">
          <p className="text-[10px] font-extrabold tracking-wider text-highlight uppercase">
            {item.date}
          </p>
          <p className="mt-0.5 text-sm font-bold leading-snug group-hover:underline">
            {item.series}: {item.result}
          </p>
        </div>
      </a>
    </section>
  );
}

const primaryQuickLinks = [
  ["Live Demo Match", "/matches/demo"],
  ["Match Schedule", "/matches"],
  ["Team Squads", "/teams"],
  ["Match Archive", "/archive"],
  ["Cricket News", "/news"],
  ["Video Highlights", "/videos"],
] as const;

const extraQuickLinks = [
  ["Account Settings", "/settings"],
  ["ICC Rankings", icc + "/rankings"],
  ["Champions Trophy 2025", finals[0].report],
  ["T20 World Cup 2024", finals[2].report],
] as const;

export function SidebarQuickLinks({ className }: { className?: string } = {}) {
  const [expanded, setExpanded] = useState(false);
  const items = expanded ? [...primaryQuickLinks, ...extraQuickLinks] : primaryQuickLinks;

  return (
    <section aria-label="Quick Links" className={cn("mt-6 border-t border-border pt-6", className)}>
      <h2 className="mb-3 text-lg font-extrabold tracking-tight">Quick Links</h2>
      <ul className="space-y-2.5 text-sm font-semibold">
        {items.map(([label, href]) => (
          <li key={label}>
            <Link
              href={href}
              className="flex items-center gap-2.5 text-foreground hover:text-primary hover:underline dark:hover:text-highlight"
            >
              <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-primary dark:bg-highlight" />
              <span>{label}</span>
            </Link>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => setExpanded(current => !current)}
        className="mt-3 inline-flex cursor-pointer items-center gap-1.5 text-xs font-bold text-primary hover:underline dark:text-highlight"
      >
        <Plus size={14} aria-hidden className={cn("transition-transform", expanded && "rotate-45")} />
        {expanded ? "Show Less" : "Show More"}
      </button>
    </section>
  );
}

export function MostRead() {
  return (
    <section aria-label="Most Read" className="mt-6 border-t border-border pt-6">
      <h2 className="mb-3 text-lg font-extrabold tracking-tight">Most Read</h2>
      <ul className="space-y-3 text-sm font-semibold">
        {finals.map(final => (
          <li key={final.date}>
            <a
              href={final.report}
              className="flex items-start gap-2.5 leading-snug text-foreground hover:text-primary hover:underline dark:hover:text-highlight"
            >
              <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-primary dark:bg-highlight" />
              <span>{final.headline} — {final.result}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
