"use client";

import { CalendarDays, ChevronRight, Play, Search } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { finals, type Final } from "@/features/dashboard/archive";
import { SidebarQuickLinks } from "@/features/dashboard/home-sections";
import { Videos } from "@/features/dashboard/videos";
import { cn } from "@/lib/utils";
import { matchFormat, matchPath, useMatches, type Match } from "./data";
import { Crest, DataView, MatchNotice, MatchStatus } from "./shared";

const topTabs = [
  ["live", "Live Cricket Score", "Live"],
  ["schedule", "Cricket Schedule", "Schedule"],
  ["results", "Match Results", "Results"],
] as const;

type TopTab = (typeof topTabs)[number][0];

const formatChips = [
  ["all", "All"],
  ["T20", "T20s"],
  ["ODI", "ODIs"],
  ["demo", "Demo"],
] as const;

type FormatChip = (typeof formatChips)[number][0];

function matchesFormat(match: Match, format: FormatChip) {
  if (format === "all") return true;
  if (format === "demo") return match.id === "demo";
  return matchFormat(match).toUpperCase().includes(format);
}

function finalMatchesFormat(final: Final, format: FormatChip) {
  if (format === "all") return true;
  if (format === "demo") return false;
  return final.format.toUpperCase().includes(format);
}

function toDateKey(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseDateKey(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function formatDatePill(key: string) {
  return parseDateKey(key).toLocaleDateString("en", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function buildDateStrip(anchorKey: string, direction: "forward" | "backward", count = 12) {
  const anchor = parseDateKey(anchorKey);
  return Array.from({ length: count }, (_, idx) => {
    const d = new Date(anchor);
    d.setDate(anchor.getDate() + (direction === "forward" ? idx : -idx));
    return {
      key: toDateKey(d),
      weekday: d.toLocaleDateString("en", { weekday: "short" }),
      day: String(d.getDate()).padStart(2, "0"),
      month: d.toLocaleDateString("en", { month: "short" }),
      showMonth: idx > 0 && d.getDate() === 1,
    };
  });
}

function LiveTile({ match }: { match: Match }) {
  return (
    <Link
      href={matchPath(match)}
      className="group flex flex-col justify-between p-5 transition-colors hover:bg-muted/35 sm:p-6"
    >
      <div>
        <div className="mb-3 flex flex-wrap items-center gap-2.5 text-xs font-bold">
          <MatchStatus status={match.status} />
          <span className="text-muted-foreground">
            {matchFormat(match)}
            {match.id === "demo" && " · Demo"} · {match.overs_limit} overs
          </span>
        </div>

        <div className="space-y-2.5 py-1">
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-3 text-[15px] font-extrabold tracking-tight sm:text-base">
              <Crest name={match.home_team} className="w-7 shrink-0" />
              <span className="truncate">{match.home_team}</span>
            </span>
            {match.status === "live" && (
              <span className="size-2.5 shrink-0 rounded-full bg-rose-500 motion-safe:animate-pulse" />
            )}
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-3 text-[15px] font-extrabold tracking-tight sm:text-base">
              <Crest name={match.away_team} className="w-7 shrink-0" />
              <span className="truncate">{match.away_team}</span>
            </span>
          </div>
        </div>

        <p className="mt-3 text-sm font-medium text-muted-foreground">
          {match.status === "live"
            ? "Live ball-by-ball updates active"
            : match.status === "completed"
              ? "Completed match"
              : "Scheduled fixture"}
        </p>
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-border/70 pt-3 text-[13px] font-bold text-foreground">
        <span className="group-hover:text-primary dark:group-hover:text-highlight">
          Match details
        </span>
        <span className="text-muted-foreground group-hover:text-primary dark:group-hover:text-highlight">
          Squads
        </span>
      </div>
    </Link>
  );
}

function FinalResultTile({ final }: { final: Final }) {
  return (
    <div className="flex flex-col justify-between p-5 sm:p-6">
      <div>
        <p className="text-xs font-extrabold tracking-wide text-muted-foreground uppercase">
          Result
        </p>
        <p className="mt-1 text-[13px] text-muted-foreground">
          {final.venue}, {final.date} · {final.series}
        </p>

        <div className="mt-3.5 space-y-2.5">
          {final.teams.map(team => (
            <div key={team.name} className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-3 text-[15px] font-bold sm:text-base">
                <Image
                  src={`/${team.flag}.png`}
                  alt=""
                  width={24}
                  height={16}
                  className="h-4 w-6 shrink-0 rounded-[2px] object-cover ring-1 ring-border"
                />
                <span className="truncate">{team.name}</span>
              </span>
              <span className="shrink-0 text-[15px] font-extrabold tabular-nums sm:text-base">
                <span className="mr-1.5 text-xs font-normal text-muted-foreground sm:text-[13px]">
                  ({team.overs} ov)
                </span>
                {team.score}
              </span>
            </div>
          ))}
        </div>

        <p className="mt-3 text-sm font-bold text-foreground">{final.result}</p>
      </div>

      <div className="mt-4 flex items-center gap-5 border-t border-border/70 pt-3 text-[13px] font-bold">
        <a href={final.report} className="hover:text-primary hover:underline dark:hover:text-highlight">
          Match report
        </a>
        <a
          href={final.video}
          className="inline-flex items-center gap-1.5 text-primary hover:underline dark:text-highlight"
        >
          <Play size={13} fill="currentColor" aria-hidden /> Highlights
        </a>
      </div>
    </div>
  );
}

function ScheduleRow({ match }: { match: Match }) {
  return (
    <Link
      href={matchPath(match)}
      className="group grid grid-cols-1 items-center gap-3 border-b border-border px-5 py-5 transition-colors last:border-b-0 hover:bg-muted/35 sm:grid-cols-[170px_1fr_auto] sm:gap-6 sm:px-6"
    >
      <div className="flex items-center gap-2.5 sm:flex-col sm:items-start sm:gap-1.5">
        <MatchStatus status={match.status} />
        <span className="text-xs font-medium text-muted-foreground">
          {match.overs_limit} overs per side
        </span>
      </div>
      <div className="min-w-0">
        <p className="text-base font-extrabold tracking-tight sm:text-[17px]">
          {match.home_team} vs {match.away_team}
        </p>
        <p className="mt-1 text-[13px] text-muted-foreground">
          {matchFormat(match)}
          {match.id === "demo" && " · Always-live Demo"}
        </p>
      </div>
      <span className="inline-flex items-center gap-1 text-[13px] font-bold whitespace-nowrap text-muted-foreground group-hover:text-primary dark:group-hover:text-highlight">
        <span>Match details</span>
        <ChevronRight size={16} aria-hidden />
      </span>
    </Link>
  );
}

export function MatchList() {
  const query = useMatches();
  const todayKey = useMemo(() => toDateKey(new Date()), []);
  const [tab, setTab] = useState<TopTab>("live");
  const [format, setFormat] = useState<FormatChip>("all");
  const [search, setSearch] = useState("");
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [anchorDate, setAnchorDate] = useState<string>(todayKey);
  const dateInputRef = useRef<HTMLInputElement>(null);

  const activeDays = useMemo(
    () => buildDateStrip(anchorDate, tab === "results" ? "backward" : "forward"),
    [anchorDate, tab],
  );

  function openCalendar() {
    const input = dateInputRef.current;
    if (!input) return;
    if (typeof input.showPicker === "function") {
      try {
        input.showPicker();
        return;
      } catch {
        /* Fallback below when browser blocks programmatic picker. */
      }
    }
    input.focus();
    input.click();
  }

  return (
    <DataView query={query} label="matches">
      {matches => {
        const needle = search.trim().toLowerCase();
        const filteredMatches = matches.filter(
          m =>
            matchesFormat(m, format) &&
            [m.home_team, m.away_team].some(name => name.toLowerCase().includes(needle)),
        );
        const filteredFinals = finals.filter(
          f =>
            finalMatchesFormat(f, format) &&
            [f.series, ...f.teams.map(t => t.name)].some(name =>
              name.toLowerCase().includes(needle),
            ),
        );

        const liveMatches = filteredMatches.filter(m => m.status === "live");
        const otherMatches = filteredMatches.filter(m => m.status !== "live");
        const completedMatches = filteredMatches.filter(m => m.status === "completed");

        return (
          <section aria-label="Match list" className="mx-auto max-w-[1360px] px-1 py-2 sm:py-4">
            <div className="grid grid-cols-1 gap-7 xl:grid-cols-[minmax(0,1fr)_288px] xl:items-start 2xl:grid-cols-[minmax(0,1fr)_312px]">
              <div className="min-w-0 space-y-6">
                <div className="flex flex-wrap items-center justify-end gap-4">
              <label className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute top-3 left-3.5 z-10 size-4 text-muted-foreground" />
                <Input
                  className="h-10 rounded-xl border-border bg-card pl-10 text-sm dark:bg-card"
                  aria-label="Search by team"
                  type="search"
                  placeholder="Search by team"
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                />
              </label>
            </div>

            <div className="overflow-hidden rounded-[20px] border border-border bg-card">
              <div
                role="tablist"
                aria-label="Match views"
                className="grid grid-cols-3 border-b border-border"
              >
                {topTabs.map(([key, label, shortLabel]) => {
                  const selected = tab === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-label={label}
                      aria-selected={selected}
                      onClick={() => {
                        setTab(key);
                        setAnchorDate(todayKey);
                        setSelectedDate(todayKey);
                      }}
                      className={cn(
                        "min-w-0 cursor-pointer border-b-[3px] px-2 py-3.5 text-center text-sm font-bold whitespace-nowrap transition-colors sm:px-5 sm:py-4 sm:text-base",
                        selected
                          ? "border-primary text-foreground dark:border-highlight"
                          : "border-transparent text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <span className="sm:hidden">{shortLabel}</span>
                      <span className="hidden sm:inline">{label}</span>
                    </button>
                  );
                })}
              </div>

              {(tab === "schedule" || tab === "results") && (
                <div className="flex items-center gap-3 overflow-x-auto border-b border-border px-4 py-3 [scrollbar-width:none] sm:px-5">
                  <div className="flex flex-1 items-center gap-1.5">
                    {activeDays.map(day => {
                      const active = selectedDate === day.key;
                      return (
                        <div key={day.key} className="flex shrink-0 items-center gap-1.5">
                          {day.showMonth && (
                            <span className="border-l border-border px-2.5 text-sm font-bold text-foreground">
                              {day.month}
                            </span>
                          )}
                          <button
                            type="button"
                            aria-pressed={active}
                            onClick={() => setSelectedDate(day.key)}
                            className={cn(
                              "flex min-w-14 cursor-pointer flex-col items-center rounded-xl px-2.5 py-2 text-center transition-colors",
                              active
                                ? "bg-muted font-extrabold text-foreground"
                                : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                            )}
                          >
                            <span className="text-xs font-medium">{day.weekday}</span>
                            <span className="mt-0.5 text-sm font-bold tabular-nums">{day.day}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      aria-label="Choose date"
                      title="Choose date"
                      onClick={openCalendar}
                      className="grid size-10 cursor-pointer place-items-center rounded-xl border border-border bg-card text-foreground transition-colors hover:border-accent hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      <CalendarDays size={18} aria-hidden />
                    </button>
                    <input
                      ref={dateInputRef}
                      type="date"
                      aria-label="Pick a date"
                      tabIndex={-1}
                      value={selectedDate}
                      onChange={event => {
                        const value = event.target.value;
                        if (!value) return;
                        setSelectedDate(value);
                        setAnchorDate(value);
                      }}
                      className="absolute inset-0 size-10 cursor-pointer opacity-0"
                    />
                  </div>
                </div>
              )}

              <div
                role="group"
                aria-label="Match format"
                className="flex items-center gap-2 overflow-x-auto px-3.5 py-3 [scrollbar-width:none] sm:flex-wrap sm:gap-2.5 sm:px-5 sm:py-3.5"
              >
                <button
                  type="button"
                  disabled={format === "all" && !search}
                  onClick={() => {
                    setFormat("all");
                    setSearch("");
                  }}
                  className="mr-0.5 shrink-0 cursor-pointer border-r border-border pr-3 text-xs font-bold whitespace-nowrap text-primary enabled:hover:underline disabled:cursor-default disabled:text-muted-foreground/60 sm:mr-1 sm:pr-3.5 sm:text-[13px] dark:text-highlight"
                >
                  Reset
                </button>
                {formatChips.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={format === value}
                    onClick={() => setFormat(value)}
                    className={cn(
                      "shrink-0 cursor-pointer rounded-full border px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-colors sm:px-4 sm:text-[13px]",
                      format === value
                        ? "border-primary bg-primary/10 text-primary dark:border-highlight dark:text-highlight"
                        : "border-border bg-card text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {tab === "live" && (
              <div className="space-y-6">
                <h1 className="text-2xl font-extrabold tracking-tight">Live Cricket Matches</h1>

                {filteredMatches.length === 0 ? (
                  <MatchNotice>
                    {needle ? "No matching teams in this view." : "No matches are available yet."}
                    {(format !== "all" || search) && (
                      <Button
                        variant="link"
                        className="h-10 text-sm font-bold text-accent"
                        onClick={() => {
                          setFormat("all");
                          setSearch("");
                        }}
                      >
                        Show all matches
                      </Button>
                    )}
                  </MatchNotice>
                ) : (
                  <>
                    {liveMatches.length > 0 && (
                      <div className="overflow-hidden rounded-[20px] border border-border bg-card">
                        <div className="flex items-center justify-between border-b border-border px-5 py-4 sm:px-6">
                          <h2 className="flex items-center gap-1.5 text-base font-extrabold sm:text-lg">
                            Krikbuzz Live Demo Series <ChevronRight size={18} aria-hidden />
                          </h2>
                          <Link
                            href="/matches/demo"
                            className="text-sm font-bold text-primary hover:underline dark:text-highlight"
                          >
                            See all
                          </Link>
                        </div>
                        <div className="grid divide-y divide-border md:grid-cols-2 md:divide-x md:divide-y-0">
                          {liveMatches.map(match => (
                            <LiveTile key={match.id} match={match} />
                          ))}
                        </div>
                      </div>
                    )}

                    {otherMatches.length > 0 && (
                      <div className="overflow-hidden rounded-[20px] border border-border bg-card">
                        <div className="flex items-center justify-between border-b border-border px-5 py-4 sm:px-6">
                          <h2 className="flex items-center gap-1.5 text-base font-extrabold sm:text-lg">
                            Upcoming &amp; Recent Fixtures <ChevronRight size={18} aria-hidden />
                          </h2>
                        </div>
                        <div className="grid divide-y divide-border md:grid-cols-2 md:divide-x md:divide-y-0">
                          {otherMatches.map(match => (
                            <LiveTile key={match.id} match={match} />
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {tab === "schedule" && (
              <div className="space-y-5">
                <div className="flex justify-center">
                  <span className="rounded-full bg-muted px-4 py-1.5 text-[13px] font-bold text-muted-foreground">
                    {formatDatePill(selectedDate)}
                  </span>
                </div>
                {filteredMatches.length ? (
                  <div className="overflow-hidden rounded-[20px] border border-border bg-card">
                    {filteredMatches.map(match => (
                      <ScheduleRow key={match.id} match={match} />
                    ))}
                  </div>
                ) : (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    No matches scheduled
                  </p>
                )}
              </div>
            )}

            {tab === "results" && (
              <div className="space-y-6">
                <div className="flex justify-center">
                  <span className="rounded-full bg-muted px-4 py-1.5 text-[13px] font-bold text-muted-foreground">
                    {selectedDate === todayKey
                      ? "Curated finals archive"
                      : formatDatePill(selectedDate)}
                  </span>
                </div>

                {completedMatches.length > 0 && (
                  <div className="overflow-hidden rounded-[20px] border border-border bg-card">
                    <div className="flex items-center justify-between border-b border-border px-5 py-4 sm:px-6">
                      <h2 className="flex items-center gap-1.5 text-base font-extrabold sm:text-lg">
                        Completed Matches <ChevronRight size={18} aria-hidden />
                      </h2>
                    </div>
                    <div className="grid divide-y divide-border md:grid-cols-2 md:divide-x md:divide-y-0">
                      {completedMatches.map(match => (
                        <LiveTile key={match.id} match={match} />
                      ))}
                    </div>
                  </div>
                )}

                {filteredFinals.length > 0 ? (
                  filteredFinals.map(final => (
                    <div
                      key={final.date}
                      className="overflow-hidden rounded-[20px] border border-border bg-card"
                    >
                      <div className="flex items-center justify-between border-b border-border px-5 py-4 sm:px-6">
                        <h2 className="flex items-center gap-1.5 text-base font-extrabold sm:text-lg">
                          {final.series} <ChevronRight size={18} aria-hidden />
                        </h2>
                        <Link
                          href="/archive"
                          className="text-sm font-bold text-primary hover:underline dark:text-highlight"
                        >
                          See all
                        </Link>
                      </div>
                      <div className="grid md:grid-cols-2">
                        <FinalResultTile final={final} />
                      </div>
                    </div>
                  ))
                ) : (
                  !completedMatches.length && (
                    <MatchNotice>
                      {needle ? "No matching teams in this view." : "No completed matches yet."}
                    </MatchNotice>
                  )
                )}
              </div>
            )}
              </div>

              <aside
                aria-label="Quick links and videos"
                className="space-y-6 border-t border-border pt-6 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-6"
              >
                <SidebarQuickLinks className="mt-0 border-t-0 pt-0" />
                <div className="border-t border-border pt-6">
                  <Videos sidebar />
                </div>
              </aside>
            </div>
          </section>
        );
      }}
    </DataView>
  );
}
