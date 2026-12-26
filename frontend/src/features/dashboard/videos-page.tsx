"use client";

import { ArrowUpRight, Play } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { finals, icc } from "./archive";

const posterUrl = (poster: string) =>
  "https://images.icc-cricket.com/image/upload/t_ratio16_9-size20-webp/" + poster;

const formats = [
  ["all", "All"],
  ["T20", "T20"],
  ["ODI", "ODI"],
] as const;

type FormatFilter = (typeof formats)[number][0];

export function VideosPage() {
  const [format, setFormat] = useState<FormatFilter>("all");
  const filtered = finals.filter(final => format === "all" || final.format === format);
  const [featured, ...rest] = filtered;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Cricket Videos</h1>
          <p className="mt-1.5 text-sm text-muted-foreground sm:text-base">
            Curated ICC final highlights and match moments. External links open on icc-cricket.com.
          </p>
        </div>
        <a
          href={icc + "/videos"}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-sm font-bold text-primary transition-colors hover:border-primary/40 hover:bg-muted dark:text-highlight"
        >
          ICC videos
          <ArrowUpRight size={15} aria-hidden />
          <span className="sr-only"> (opens in new tab)</span>
        </a>
      </div>

      <div className="flex items-center gap-2" role="group" aria-label="Filter videos by format">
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

      {featured && (
        <article className="grid overflow-hidden rounded-[20px] border border-border bg-card md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <a
            href={featured.video}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Watch highlights: ${featured.headline}`}
            className="group relative block aspect-video bg-stadium md:aspect-auto md:min-h-[280px]"
          >
            <Image
              src={posterUrl(featured.poster)}
              alt=""
              fill
              unoptimized
              loading="eager"
              className="object-cover transition-transform duration-300 group-hover:scale-105"
            />
            <span className="absolute bottom-4 left-4 inline-flex items-center gap-2 rounded-full bg-black/75 px-3.5 py-2 text-xs font-bold text-white ring-1 ring-white/40">
              <Play size={14} fill="white" aria-hidden />
              Featured highlights
            </span>
          </a>

          <div className="flex flex-col justify-between p-5 sm:p-7">
            <div>
              <p className="text-xs font-extrabold tracking-wider text-primary uppercase dark:text-highlight">
                {featured.series} · {featured.format}
              </p>
              <h2 className="mt-2 text-2xl leading-tight font-extrabold tracking-tight text-balance">
                <a
                  href={featured.video}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:underline"
                >
                  {featured.headline}
                </a>
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {featured.date} · {featured.venue}
              </p>

              <div className="mt-4 space-y-1.5 rounded-xl bg-muted/60 p-3.5 text-sm">
                {featured.teams.map(team => (
                  <div key={team.name} className="flex items-center justify-between gap-3">
                    <span className="font-semibold">{team.name}</span>
                    <span className="font-extrabold tabular-nums">
                      {team.score}{" "}
                      <span className="text-xs font-normal text-muted-foreground">
                        ({team.overs} ov)
                      </span>
                    </span>
                  </div>
                ))}
                <p className="pt-1 text-xs font-bold text-foreground">{featured.result}</p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <a
                href={featured.video}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90"
              >
                <Play size={14} fill="currentColor" aria-hidden />
                Watch highlights
                <span className="sr-only"> (opens in new tab)</span>
              </a>
              <a
                href={featured.report}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 items-center gap-1 rounded-full border border-border px-4 text-sm font-bold hover:bg-muted"
              >
                Match report
                <ArrowUpRight size={14} aria-hidden />
                <span className="sr-only"> (opens in new tab)</span>
              </a>
            </div>
          </div>
        </article>
      )}

      {rest.length > 0 && (
        <section aria-label="More highlights">
          <h2 className="mb-4 text-xl font-extrabold tracking-tight">More Highlights</h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {rest.map(final => (
              <article
                key={final.date}
                className="flex flex-col overflow-hidden rounded-[20px] border border-border bg-card"
              >
                <a
                  href={final.video}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group relative block aspect-video bg-stadium"
                  aria-label={`Watch highlights: ${final.headline}`}
                >
                  <Image
                    src={posterUrl(final.poster)}
                    alt=""
                    fill
                    unoptimized
                    loading="lazy"
                    className="object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <span className="absolute bottom-2.5 left-2.5 grid size-9 place-items-center rounded-full bg-black/75 text-white ring-1 ring-white/50">
                    <Play size={15} fill="white" aria-hidden />
                  </span>
                  <span className="absolute top-2.5 right-2.5 rounded-full bg-black/70 px-2.5 py-0.5 text-[11px] font-bold text-white">
                    {final.format}
                  </span>
                </a>
                <div className="flex flex-1 flex-col p-4">
                  <p className="text-xs font-medium text-muted-foreground">
                    {final.date} · {final.venue} · {final.series}
                  </p>
                  <h3 className="mt-1.5 text-base leading-snug font-bold tracking-tight">
                    <a
                      href={final.video}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:underline"
                    >
                      {final.headline}
                    </a>
                  </h3>
                  <p className="mt-1 text-xs font-semibold text-muted-foreground">{final.result}</p>
                  <div className="mt-auto flex items-center gap-4 border-t border-border/70 pt-3 text-xs font-bold">
                    <a
                      href={final.video}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-primary hover:underline dark:text-highlight"
                    >
                      <Play size={12} fill="currentColor" aria-hidden />
                      Watch
                    </a>
                    <a
                      href={final.report}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground hover:underline"
                    >
                      Report
                      <ArrowUpRight size={12} aria-hidden />
                    </a>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[20px] border border-border bg-card p-5 sm:p-6">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight">Looking for live ball-by-ball action?</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Open the always-live demo match centre for real-time scoring, commentary, and Live Stats.
          </p>
        </div>
        <Link
          href="/matches/demo"
          className="inline-flex h-10 shrink-0 items-center rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground hover:bg-primary/90"
        >
          Open live demo
        </Link>
      </div>
    </div>
  );
}
