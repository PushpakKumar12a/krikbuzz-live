"use client";

import { CalendarDays, Users } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useOnlineStatus } from "@/components/pwa-register";
import { Card } from "@/components/ui/card";
import { finals } from "@/features/dashboard/archive";
import { Videos } from "@/features/dashboard/videos";
import { loadCachedMatch, type CachedMatchEntry } from "@/lib/offline/scorecard-cache";
import { PlayerAvatar } from "@/features/scorecard/player-avatar";
import { cn } from "@/lib/utils";
import { matchFormat, useMatches, useTeams, type Match } from "./data";
import { CachedMatchView, MatchFeed } from "./match-feed";
import { Crest, DataView, MatchStatus, SectionTitle } from "./shared";

export function Lineups({ match }: { match?: Match }) {
  const query = useTeams();
  const [selected, setSelected] = useState(0);
  return (
    <DataView query={query} label="teams">
      {teams => {
        const sides = match ? [match.home_team, match.away_team].map(name =>
          teams.find(team => team.name === name)) : teams;
        const showToggle = Boolean(match) && sides.length === 2;
        return (
          <>
            {showToggle && (
              <div
                role="group"
                aria-label="Select team lineup"
                className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-muted p-1 min-[761px]:hidden"
              >
                {sides.map((team, index) => {
                  const label = team ? team.name : index === 0 ? match!.home_team : match!.away_team;
                  const active = selected === index;
                  return (
                    <button
                      key={team?.code ?? index}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelected(index)}
                      className={cn(
                        "flex min-w-0 items-center justify-center gap-2 rounded-lg px-2.5 py-2 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                        active
                          ? "bg-card text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <Crest name={label} className="w-6 shrink-0" />
                      <span className="truncate">{label}</span>
                    </button>
                  );
                })}
              </div>
            )}
            <div className={cn("grid grid-cols-1 gap-6 min-[761px]:grid-cols-2", showToggle ? "mt-3 min-[761px]:mt-6" : "mt-6")}>
              {sides.map((team, index) => {
                const hiddenOnMobile = showToggle && selected !== index;
                return team ? (
                  <Card
                    id={team.code}
                    key={team.code}
                    className={cn(
                      "gap-0 rounded-[18px] border border-border p-[clamp(18px,2vw,30px)] text-base ring-0",
                      hiddenOnMobile && "hidden min-[761px]:flex",
                    )}
                  >
                    <h2 className="flex items-center gap-4 text-[clamp(19px,2vw,24px)] font-[750] tracking-[-.03em]"><Crest name={team.name} />{team.name}</h2>
                    {team.players.length ? <>
                      <h3 className="mt-6 mb-3 text-xs font-[750] tracking-[.12em] text-muted-foreground uppercase">Batting order</h3>
                      <ol>
                        {team.players.map((name, position) => (
                          <li key={position} className="flex items-center gap-3 border-t border-border py-2.5 font-[550]">
                            <span aria-hidden className="w-5 text-sm text-muted-foreground tabular-nums">{String(position + 1).padStart(2, "0")}</span>
                            <PlayerAvatar name={name} size={32} />
                            <span className="min-w-0 truncate">{name}</span>
                          </li>
                        ))}
                      </ol>
                    </> : <p>Lineup unavailable.</p>}
                  </Card>
                ) : (
                  <p key={index} className={cn(hiddenOnMobile && "hidden min-[761px]:block")}>Lineup unavailable.</p>
                );
              })}
              {!sides.length && <p>No teams are available yet.</p>}
            </div>
          </>
        );
      }}
    </DataView>
  );
}

export function MatchDetails({ id }: { id: string }) {
  const query = useMatches();
  const online = useOnlineStatus();
  const [cached, setCached] = useState<CachedMatchEntry | null>(null);

  useEffect(() => {
    if (query.data || (!query.isError && online)) return;
    let cancelled = false;
    void loadCachedMatch(id).then(entry => {
      if (!cancelled) setCached(entry);
    });
    return () => { cancelled = true; };
  }, [id, online, query.data, query.isError]);

  useEffect(() => {
    if (!query.isError) return;
    const onOnline = () => { void query.refetch(); };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [query]);

  const showCached = !query.data && (query.isError || !online) && cached;

  return (
    <div className="min-h-dvh bg-card pb-10 dark:bg-background">
      <div className="bg-[#27343a] text-white">
        <div className="mx-auto flex w-[92%] max-w-[1360px] overflow-x-auto text-[13px] font-semibold whitespace-nowrap [scrollbar-width:none]">
          <Link href="/matches" className="bg-black/20 px-4 py-3 uppercase hover:underline">All matches</Link>
          {finals.map(final => (
            <a key={final.date} href={final.report} className="px-4 py-3 hover:underline">
              {final.teams.map(team => team.name).join(" vs ")} · {final.date}
            </a>
          ))}
        </div>
      </div>
      <div className="mx-auto w-[92%] max-w-[1360px] pt-6">
        {showCached ? (
          <>
            <h1 className="text-[clamp(24px,2vw,30px)] leading-tight font-bold tracking-tight">
              {cached.match.home_team} vs {cached.match.away_team}
            </h1>
            <CachedMatchView entry={cached} onRetry={() => void query.refetch()} />
          </>
        ) : (
        <DataView query={query} label="match details">
          {matches => {
            const match = matches.find(item => item.id === id);
            if (!match) return <SectionTitle>Match not found</SectionTitle>;
            const live = match.status === "live";
            return <>
              <h1 className="text-[clamp(24px,2vw,30px)] leading-tight font-bold tracking-tight">
                {match.home_team} vs {match.away_team}
              </h1>
              {live ? <MatchFeed key={match.id} match={match} /> : <>
              <p className="mt-3 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                <MatchStatus status={match.status} />
                {matchFormat(match)} · {match.overs_limit} overs per side
              </p>
              <div className="mt-3 flex gap-6 overflow-x-auto border-b border-border font-semibold whitespace-nowrap">
                <a href="#squads" className="border-b-[3px] border-emerald-600 py-3 text-emerald-700 dark:text-emerald-300">Squads</a>
                <Link href="/matches" className="flex items-center gap-2 hover:underline"><CalendarDays size={16} />Schedule</Link>
                <Link href="/teams" className="flex items-center gap-2 hover:underline"><Users size={16} />All teams</Link>
                <a href="#videos" className="self-center hover:underline">Featured videos</a>
              </div>
              </>}
              <div className={live ? "hidden" : "grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(300px,1fr)]"}>
                <section id="squads" aria-label="Squads" className="scroll-mt-5">
                  <Lineups match={match} />
                </section>
                {!live && <aside className="pt-6 lg:border-l lg:border-border lg:pl-6"><Videos sidebar /></aside>}
              </div>
            </>;
          }}
        </DataView>
        )}
      </div>
    </div>
  );
}
