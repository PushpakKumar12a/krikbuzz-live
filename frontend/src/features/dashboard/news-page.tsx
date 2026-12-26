"use client";

import { ArrowUpRight, ChevronRight, Play } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { matchFormat, matchPath, useMatches } from "@/features/matches/data";
import { Crest, MatchStatus } from "@/features/matches/shared";
import { cn } from "@/lib/utils";
import { finals, icc } from "./archive";
import { MostRead, SidebarQuickLinks, TrendingPlayers } from "./home-sections";

const posterUrl = (poster: string) =>
  "https://images.icc-cricket.com/image/upload/t_ratio16_9-size20-webp/" + poster;

const formats = [
  ["all", "All"],
  ["T20", "T20"],
  ["ODI", "ODI"],
] as const;

type FormatFilter = (typeof formats)[number][0];

export function NewsPage() {
  const [format, setFormat] = useState<FormatFilter>("all");
  const matchesQuery = useMatches();
  const matches = matchesQuery.data ?? [];
  const filtered = finals.filter(final => format === "all" || final.format === format);
  const [lead, ...others] = filtered;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            Cricket News &amp; Reports
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground sm:text-base">
            Curated ICC final match reports, live match coverage, and squad spotlights.
          </p>
        </div>
        <a
          href={icc + "/news"}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-sm font-bold text-primary transition-colors hover:border-primary/40 hover:bg-muted dark:text-highlight"
        >
          ICC news
          <ArrowUpRight size={15} aria-hidden />
          <span className="sr-only"> (opens in new tab)</span>
        </a>
      </div>

      <div className="flex items-center gap-2" role="group" aria-label="Filter reports by format">
        {formats.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={format === value}
            onClick={() => setFormat(value)}
            className={cn(
              "cursor-pointer rounded-full border px-4 py-1.5 text-sm font-bold transition-colors",
              format === value
                ? "border-primary bg-primary/10 text-primary dark:border-highlight dark:text-highlight"
                : "border-border bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_300px] xl:items-start">
        <div className="min-w-0 space-y-8">
          {lead && (
            <article className="overflow-hidden rounded-[20px] border border-border bg-card">
              <a
                href={lead.report}
                target="_blank"
                rel="noopener noreferrer"
                className="group relative block aspect-video bg-stadium"
              >
                <Image
                  src={posterUrl(lead.poster)}
                  alt=""
                  fill
                  unoptimized
                  loading="eager"
                  className="object-cover transition-transform duration-300 group-hover:scale-105"
                />
              </a>
              <div className="p-5 sm:p-7">
                <p className="text-xs font-extrabold tracking-wider text-primary uppercase dark:text-highlight">
                  {lead.series} · {lead.format} · {lead.date}
                </p>
                <h2 className="mt-2 text-2xl leading-tight font-extrabold tracking-tight text-balance sm:text-[28px]">
                  <a
                    href={lead.report}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:underline"
                  >
                    {lead.headline}
                  </a>
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground sm:text-base">
                  {lead.result} in {lead.venue}. <strong className="font-bold text-foreground">{lead.stat}</strong> — {lead.fact}
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <a
                    href={lead.report}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90"
                  >
                    Read match report
                    <ArrowUpRight size={14} aria-hidden />
                    <span className="sr-only"> (opens in new tab)</span>
                  </a>
                  <a
                    href={lead.video}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border px-4 text-sm font-bold hover:bg-muted"
                  >
                    <Play size={13} fill="currentColor" aria-hidden />
                    Watch highlights
                    <span className="sr-only"> (opens in new tab)</span>
                  </a>
                </div>
              </div>
            </article>
          )}

          {others.length > 0 && (
            <section aria-label="More match reports">
              <h2 className="mb-3 text-xl font-extrabold tracking-tight">More Reports</h2>
              <div className="divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-card">
                {others.map(final => (
                  <article
                    key={final.date}
                    className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:gap-5 sm:p-5"
                  >
                    <a
                      href={final.report}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group relative aspect-video w-full shrink-0 overflow-hidden rounded-xl bg-stadium sm:w-52"
                      aria-label={final.headline}
                    >
                      <Image
                        src={posterUrl(final.poster)}
                        alt=""
                        fill
                        unoptimized
                        loading="lazy"
                        className="object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    </a>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-primary dark:text-highlight">
                        {final.series} · {final.format}
                      </p>
                      <h3 className="mt-1 text-lg leading-snug font-extrabold tracking-tight">
                        <a
                          href={final.report}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:underline"
                        >
                          {final.headline}
                        </a>
                      </h3>
                      <p className="mt-1.5 text-sm text-muted-foreground">
                        {final.result}. <strong className="font-bold text-foreground">{final.stat}</strong> — {final.fact}
                      </p>
                      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-muted-foreground">
                        <span>
                          {final.date} · {final.venue}
                        </span>
                        <a
                          href={final.report}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 font-bold text-primary hover:underline dark:text-highlight"
                        >
                          Read report <ArrowUpRight size={12} aria-hidden />
                        </a>
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {matches.length > 0 && (
            <section aria-label="Live match coverage">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-xl font-extrabold tracking-tight">Live &amp; Upcoming Coverage</h2>
                <Link
                  href="/matches"
                  className="inline-flex items-center gap-0.5 text-sm font-bold text-primary hover:underline dark:text-highlight"
                >
                  Schedule <ChevronRight size={15} aria-hidden />
                </Link>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {matches.slice(0, 4).map(match => (
                  <Link
                    key={match.id}
                    href={matchPath(match)}
                    className="group rounded-[18px] border border-border bg-card p-4 transition-colors hover:border-primary/40"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-bold">
                      <MatchStatus status={match.status} />
                      <span className="text-muted-foreground">{matchFormat(match)}</span>
                    </div>
                    <div className="mt-3 space-y-1.5">
                      {[match.home_team, match.away_team].map(name => (
                        <div key={name} className="flex items-center gap-2.5 text-sm font-extrabold">
                          <Crest name={name} className="w-6 shrink-0" />
                          <span className="truncate">{name}</span>
                        </div>
                      ))}
                    </div>
                    <p className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-primary group-hover:underline dark:text-highlight">
                      Open match centre <ChevronRight size={13} aria-hidden />
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          )}

          <TrendingPlayers />
        </div>

        <aside className="min-w-0 border-t border-border pt-6 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-6">
          <SidebarQuickLinks className="mt-0 border-t-0 pt-0" />
          <MostRead />
        </aside>
      </div>
    </div>
  );
}
