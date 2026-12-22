"use client";

import { ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { matchFormat, matchPath, useMatches, type Match } from "./data";
import { Crest, DataView, MatchNotice, MatchStatus, SectionTitle } from "./shared";

const filters = { all: "All matches", live: "Live", scheduled: "Upcoming", completed: "Results" };

function Opponent({ name, home }: { name: string; home?: boolean }) {
  return (
    <span className={cn(
      "flex flex-1 items-center gap-2 leading-[1.2] font-[750] tracking-tight max-[761px]:flex-col max-[761px]:text-center min-[761px]:text-[clamp(17px,1.45vw,22px)] min-[971px]:gap-4",
      home && "min-[761px]:flex-row-reverse min-[761px]:text-right",
    )}>
      <Crest name={name} />{name}
    </span>
  );
}

function MatchRow({ match }: { match: Match }) {
  return (
    <Link href={matchPath(match)} className={cn(
      "group mb-4 grid grid-cols-[1fr_auto] items-center gap-x-1 gap-y-4 rounded-[18px] border border-border bg-card px-[18px] py-4 transition-colors hover:border-accent",
      "min-[761px]:grid-cols-[auto_1fr_auto] min-[761px]:gap-[18px] min-[761px]:px-[3%] min-[761px]:py-[30px] min-[971px]:grid-cols-[1fr_4fr_1fr]",
    )}>
      <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground min-[761px]:flex-col min-[761px]:items-start">
        <MatchStatus status={match.status} />
        <span className="ml-1">{matchFormat(match)}</span>
      </div>
      <div className="flex items-center justify-center gap-3 max-[761px]:col-span-2 max-[761px]:row-start-2 min-[761px]:gap-[clamp(16px,2.3vw,42px)]">
        <Opponent name={match.home_team} home />
        <b className="font-sport text-[23px] leading-none font-extrabold text-muted-foreground italic">VS</b>
        <Opponent name={match.away_team} />
      </div>
      <span className="flex items-center gap-1 self-center justify-self-end text-[13px] font-[650] whitespace-nowrap text-muted-foreground group-hover:text-accent min-[761px]:text-sm">
        <span className="max-[381px]:sr-only min-[761px]:max-[971px]:sr-only">Match details</span>
        <ChevronRight size={17} />
      </span>
    </Link>
  );
}

export function MatchList() {
  const query = useMatches();
  const [filter, setFilter] = useState<keyof typeof filters>("all");
  const [search, setSearch] = useState("");
  return (
    <DataView query={query} label="matches">
      {matches => {
        const visible = matches.filter(m => (filter === "all" || m.status === filter) &&
          [m.home_team, m.away_team].some(name => name.toLowerCase().includes(search.trim().toLowerCase())));
        return (
          <section aria-label="Match list">
            <div className="mb-4 flex flex-wrap items-center gap-4 min-[761px]:mb-[22px] min-[761px]:gap-5">
              <SectionTitle>Schedule</SectionTitle>
              <label className="relative w-full min-[761px]:w-[230px]">
                <Search className="pointer-events-none absolute top-3 left-3 z-10 size-[18px] text-muted-foreground" />
                <Input className="h-[42px] border-border bg-card pl-10 dark:bg-card" aria-label="Search by team" type="search" placeholder="Search by team"
                  value={search} onChange={event => setSearch(event.target.value)} />
              </label>
              <div className="flex w-full rounded-xl border border-border bg-card p-1 min-[761px]:ml-auto min-[761px]:w-auto" role="group" aria-label="Match status">
                {Object.entries(filters).map(([value, label]) => (
                  <Button variant="ghost" key={value}
                    className="h-9 flex-auto gap-1.5 px-1 text-xs font-[650] text-muted-foreground aria-pressed:bg-accent/12 aria-pressed:text-accent min-[381px]:text-[13px] min-[761px]:px-4 min-[761px]:text-sm" aria-pressed={filter === value}
                    onClick={() => setFilter(value as keyof typeof filters)}>
                    {value === "live" && <i aria-hidden className="size-[7px] rounded-full bg-[#ff5d69]" />}{label}
                  </Button>
                ))}
              </div>
            </div>
            {visible.map(match => <MatchRow key={match.id} match={match} />)}
            {!visible.length && (
              <MatchNotice>
                {search.trim() ? "No matching teams in this view." : {
                  all: "No matches are available yet.",
                  scheduled: "No upcoming matches right now.",
                  live: "No matches are live right now.",
                  completed: "No completed matches yet.",
                }[filter]}
                {(filter !== "all" || search) && (
                  <Button variant="link" className="h-10 text-base font-bold text-accent" onClick={() => { setFilter("all"); setSearch(""); }}>Show all matches</Button>
                )}
              </MatchNotice>
            )}
          </section>
        );
      }}
    </DataView>
  );
}
