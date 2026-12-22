"use client";

import { CalendarDays, Users } from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { finals } from "@/features/dashboard/archive";
import { Videos } from "@/features/dashboard/videos";
import { matchFormat, useMatches, useTeams, type Match } from "./data";
import { MatchFeed } from "./match-feed";
import { Crest, DataView, MatchStatus, SectionTitle } from "./shared";

export function Lineups({ match }: { match?: Match }) {
  const query = useTeams();
  return (
    <DataView query={query} label="teams">
      {teams => {
        const sides = match ? [match.home_team, match.away_team].map(name =>
          teams.find(team => team.name === name)) : teams;
        return <div className="mt-6 grid grid-cols-1 gap-6 min-[761px]:grid-cols-2">
          {sides.map((team, index) => team ? (
            <Card id={team.code} key={team.code} className="gap-0 rounded-[18px] border border-border p-[clamp(18px,2vw,30px)] text-base ring-0">
              <h2 className="flex items-center gap-4 text-[clamp(19px,2vw,24px)] font-[750] tracking-[-.03em]"><Crest name={team.name} />{team.name}</h2>
              {team.players.length ? <>
                <h3 className="mt-6 mb-3 text-xs font-[750] tracking-[.12em] text-muted-foreground uppercase">Batting order</h3>
                <ol>
                  {team.players.map((name, position) => (
                    <li key={position} className="border-t border-border py-2.5 font-[550]">
                      <span aria-hidden className="mr-5 text-sm text-muted-foreground tabular-nums">{String(position + 1).padStart(2, "0")}</span>
                      {name}
                    </li>
                  ))}
                </ol>
              </> : <p>Lineup unavailable.</p>}
            </Card>
          ) : <p key={index}>Lineup unavailable.</p>)}
          {!sides.length && <p>No teams are available yet.</p>}
        </div>;
      }}
    </DataView>
  );
}

export function MatchDetails({ id }: { id: string }) {
  const query = useMatches();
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
              <div className={live ? "mt-8 border-t border-border pt-6" : "grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(300px,1fr)]"}>
                <section id="squads" aria-label="Squads" className="scroll-mt-5">
                  {live && <h2 className="text-xl font-bold">Squads</h2>}
                  <Lineups match={match} />
                </section>
                {!live && <aside className="pt-6 lg:border-l lg:border-border lg:pl-6"><Videos sidebar /></aside>}
              </div>
            </>;
          }}
        </DataView>
      </div>
    </div>
  );
}
