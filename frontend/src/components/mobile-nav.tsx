"use client";

import {
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  ChevronDown,
  Flag,
  Home,
  MoreHorizontal,
  Newspaper,
  Search,
  Trophy,
  Video,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAccount } from "@/features/auth/session";
import { finals, icc } from "@/features/dashboard/archive";
import { useTeams } from "@/features/matches/data";
import { cn } from "@/lib/utils";

type DrawerLink = { label: string; href: string; external?: boolean; meta?: string };
type DrawerSection = { id: string; label: string; icon: ReactNode; links: DrawerLink[] };

function CricketBallIcon({ active }: { active: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={active ? 2.1 : 1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="size-5"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M5.6 18.4c2.4-2.1 4.6-4.3 6.4-6.4s4.3-4 6.4-6.4" />
    </svg>
  );
}

const bottomItems = [
  { key: "home", label: "Home", href: "/" },
  { key: "matches", label: "Matches", href: "/matches" },
  { key: "series", label: "Series", href: "/archive" },
  { key: "videos", label: "Videos", href: "/videos" },
  { key: "news", label: "News", href: "/news" },
] as const;

export function MobileBottomNav() {
  const pathname = usePathname();

  function isActive(key: (typeof bottomItems)[number]["key"]) {
    if (key === "home") return pathname === "/";
    if (key === "matches") return pathname === "/matches" || pathname.startsWith("/matches/");
    if (key === "series") return pathname === "/archive";
    if (key === "videos") return pathname === "/videos";
    if (key === "news") return pathname === "/news";
    return false;
  }

  return (
    <nav
      aria-label="Mobile"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg md:hidden"
    >
      <div className="mx-auto grid h-16 max-w-lg grid-cols-5 items-stretch">
        {bottomItems.map(item => {
          const active = isActive(item.key);
          const icon =
            item.key === "home" ? (
              <Home size={20} strokeWidth={active ? 2.3 : 1.75} aria-hidden />
            ) : item.key === "matches" ? (
              <CricketBallIcon active={active} />
            ) : item.key === "series" ? (
              <Trophy size={20} strokeWidth={active ? 2.2 : 1.75} aria-hidden />
            ) : item.key === "videos" ? (
              <Video size={20} strokeWidth={active ? 2.2 : 1.75} aria-hidden />
            ) : (
              <Newspaper size={20} strokeWidth={active ? 2.2 : 1.75} aria-hidden />
            );

          return (
            <Link
              key={item.key}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex flex-col items-center justify-center gap-1 text-[11px] transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                active
                  ? "font-bold text-primary dark:text-highlight"
                  : "font-medium text-muted-foreground hover:text-foreground",
              )}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 h-0.5 w-8 rounded-full bg-primary dark:bg-highlight"
                />
              )}
              {icon}
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function DrawerRowLink({ link, onNavigate }: { link: DrawerLink; onNavigate: () => void }) {
  const className =
    "flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium text-foreground/90 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";

  if (link.external) {
    return (
      <a
        href={link.href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onNavigate}
        className={className}
      >
        <span className="min-w-0 truncate">
          {link.label}
          {link.meta && <span className="ml-1.5 text-xs text-muted-foreground">· {link.meta}</span>}
        </span>
        <ArrowUpRight size={14} aria-hidden className="shrink-0 text-muted-foreground" />
      </a>
    );
  }

  return (
    <Link href={link.href} onClick={onNavigate} className={className}>
      <span className="min-w-0 truncate">
        {link.label}
        {link.meta && <span className="ml-1.5 text-xs text-muted-foreground">· {link.meta}</span>}
      </span>
    </Link>
  );
}

export function MobileMenuDrawer({
  open,
  onClose,
  triggerRef,
}: {
  open: boolean;
  onClose: () => void;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
}) {
  const { data: teams, isPending } = useTeams();
  const { user } = useAccount();
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>("scores");
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      closeBtnRef.current?.focus();
      function onKeyDown(event: KeyboardEvent) {
        if (event.key === "Escape") onClose();
      }
      window.addEventListener("keydown", onKeyDown);
      return () => {
        document.body.style.overflow = prevOverflow;
        window.removeEventListener("keydown", onKeyDown);
      };
    }
    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      triggerRef.current?.focus();
    }
  }, [open, onClose, triggerRef]);

  function closeAndReset() {
    setQuery("");
    onClose();
  }

  const sections: DrawerSection[] = useMemo(
    () => [
      {
        id: "scores",
        label: "Live Scores",
        icon: <CalendarDays size={19} aria-hidden className="shrink-0 text-foreground/80" />,
        links: [
          { label: "Live Demo Match", href: "/matches/demo" },
          { label: "Schedule & Results", href: "/matches" },
          { label: "Match Archive", href: "/archive" },
        ],
      },
      {
        id: "teams",
        label: "Teams",
        icon: <Flag size={19} aria-hidden className="shrink-0 text-foreground/80" />,
        links: [
          { label: "All teams", href: "/teams" },
          ...(teams?.map(team => ({
            label: team.name,
            href: "/teams#" + encodeURIComponent(team.code),
          })) ?? []),
        ],
      },
      {
        id: "news",
        label: "News",
        icon: <Newspaper size={19} aria-hidden className="shrink-0 text-foreground/80" />,
        links: [
          { label: "All news & reports", href: "/news" },
          { label: "Match Coverage", href: "/#featured" },
          { label: "Match reports", href: "/archive" },
          { label: "Latest ICC news", href: icc + "/news", external: true },
        ],
      },
      {
        id: "series",
        label: "Series",
        icon: <Trophy size={19} aria-hidden className="shrink-0 text-foreground/80" />,
        links: finals.map(final => ({
          label: `${final.series} ${final.date.slice(-4)}`,
          href: final.report,
          external: true,
        })),
      },
      {
        id: "videos",
        label: "Videos",
        icon: <Video size={19} aria-hidden className="shrink-0 text-foreground/80" />,
        links: [
          { label: "All videos", href: "/videos" },
          { label: "Featured videos", href: "/#videos" },
          { label: "All ICC videos", href: icc + "/videos", external: true },
        ],
      },
      {
        id: "stats",
        label: "Stats",
        icon: <BarChart3 size={19} aria-hidden className="shrink-0 text-foreground/80" />,
        links: [
          { label: "By the numbers", href: "/#numbers" },
          { label: "Men’s T20I rankings", href: icc + "/rankings/team-rankings/mens/t20i", external: true },
          { label: "Women’s T20I rankings", href: icc + "/rankings/team-rankings/womens/t20i", external: true },
          { label: "All ICC rankings", href: icc + "/rankings", external: true },
        ],
      },
      {
        id: "others",
        label: "Others",
        icon: <MoreHorizontal size={19} aria-hidden className="shrink-0 text-foreground/80" />,
        links: [
          { label: "Match centre", href: "/" },
          { label: "Squad directory", href: "/teams" },
          { label: "Account settings", href: "/settings" },
        ],
      },
    ],
    [teams],
  );

  const searchResults = useMemo<DrawerLink[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const results: DrawerLink[] = [];
    const seen = new Set<string>();
    const add = (link: DrawerLink) => {
      const key = link.label + "|" + link.href;
      if (seen.has(key)) return;
      seen.add(key);
      results.push(link);
    };

    for (const team of teams ?? []) {
      if (team.name.toLowerCase().includes(q) || team.code.toLowerCase().includes(q)) {
        add({ label: team.name, href: "/teams#" + encodeURIComponent(team.code), meta: "Team" });
      }
      for (const player of team.players) {
        if (player.toLowerCase().includes(q)) {
          add({ label: player, href: "/teams#" + encodeURIComponent(team.code), meta: team.name });
        }
      }
    }
    for (const final of finals) {
      if (
        final.series.toLowerCase().includes(q) ||
        final.headline.toLowerCase().includes(q) ||
        final.teams.some(t => t.name.toLowerCase().includes(q))
      ) {
        add({ label: final.series + " " + final.date.slice(-4), href: final.report, external: true, meta: "Series" });
      }
    }
    for (const section of sections) {
      for (const link of section.links) {
        if (link.label.toLowerCase().includes(q)) add({ ...link, meta: section.label });
      }
    }
    return results.slice(0, 14);
  }, [query, teams, sections]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 md:hidden">
      <div
        aria-hidden="true"
        onClick={closeAndReset}
        className="absolute inset-0 bg-black/45 backdrop-blur-[2px] duration-150 animate-in fade-in-0"
      />
      <div
        id="mobile-menu"
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        className="absolute inset-y-0 left-0 flex w-[min(86vw,340px)] flex-col bg-card text-foreground shadow-2xl duration-200 animate-in slide-in-from-left"
      >
        <div className="flex items-center justify-between px-5 pt-5 pb-3">
          <h2 className="text-lg font-extrabold tracking-tight">Menu</h2>
          <button
            ref={closeBtnRef}
            type="button"
            aria-label="Close menu"
            onClick={closeAndReset}
            className="grid size-9 place-items-center rounded-full text-foreground/80 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <X size={21} aria-hidden />
          </button>
        </div>

        <div className="px-4 pb-3">
          <label className="relative block">
            <Search
              size={17}
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search players, teams or series"
              aria-label="Search players, teams or series"
              className="h-11 w-full rounded-xl border border-border bg-background pr-3 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ring"
            />
          </label>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-2 pb-6">
          {query.trim() ? (
            searchResults.length ? (
              <div className="space-y-0.5 px-1">
                {searchResults.map(result => (
                  <DrawerRowLink
                    key={result.label + result.href}
                    link={result}
                    onNavigate={closeAndReset}
                  />
                ))}
              </div>
            ) : (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">
                No matching players, teams or series.
              </p>
            )
          ) : (
            <div className="divide-y divide-border/50">
              {sections.map(section => {
                const isOpen = expanded === section.id;
                return (
                  <div key={section.id} className="py-0.5">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={`drawer-${section.id}`}
                      onClick={() => setExpanded(current => (current === section.id ? null : section.id))}
                      className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-3.5 text-left text-[15px] font-bold transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                    >
                      <span className="flex items-center gap-3.5">
                        {section.icon}
                        <span>{section.label}</span>
                      </span>
                      <ChevronDown
                        size={17}
                        aria-hidden
                        className={cn(
                          "shrink-0 text-muted-foreground transition-transform duration-150",
                          isOpen && "rotate-180",
                        )}
                      />
                    </button>
                    {isOpen && (
                      <div id={`drawer-${section.id}`} className="mb-2 space-y-0.5 pl-9 pr-2">
                        {section.id === "teams" && isPending && (
                          <p role="status" className="px-3 py-1.5 text-xs text-muted-foreground">
                            Loading teams…
                          </p>
                        )}
                        {section.links.map(link => (
                          <DrawerRowLink
                            key={link.label + link.href}
                            link={link}
                            onNavigate={closeAndReset}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        {!user && (
          <div className="grid grid-cols-2 gap-2.5 border-t border-border p-4">
            <Link
              href="/login"
              onClick={closeAndReset}
              className="flex h-10 items-center justify-center rounded-xl border border-border bg-card text-sm font-bold text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              Log in
            </Link>
            <Link
              href="/signup"
              onClick={closeAndReset}
              className="flex h-10 items-center justify-center rounded-xl bg-primary text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              Sign up
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
