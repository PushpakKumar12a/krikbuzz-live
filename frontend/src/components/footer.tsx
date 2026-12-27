import { ArrowUp, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { LogoMark } from "@/components/logo-mark";
import { finals, icc } from "@/features/dashboard/archive";
import { cn } from "@/lib/utils";

type FooterLink = { label: string; href: string; external?: boolean };

const columns: { title: string; links: FooterLink[] }[] = [
  {
    title: "Match Centre",
    links: [
      { label: "Home", href: "/" },
      { label: "Live Demo Match", href: "/matches/demo" },
      { label: "Schedule & Results", href: "/matches" },
      { label: "Teams & Squads", href: "/teams" },
      { label: "Match Archive", href: "/archive" },
    ],
  },
  {
    title: "Explore",
    links: [
      { label: "Match Coverage", href: "/#featured" },
      { label: "Cricket News", href: "/news" },
      { label: "Video Highlights", href: "/videos" },
      { label: "By the Numbers", href: "/#numbers" },
      { label: "Account Settings", href: "/settings" },
    ],
  },
  {
    title: "ICC & Finals",
    links: [
      { label: "Champions Trophy 2025", href: finals[0].report, external: true },
      { label: "T20 World Cup 2024", href: finals[2].report, external: true },
      { label: "ICC Rankings", href: icc + "/rankings", external: true },
      { label: "ICC News", href: icc + "/news", external: true },
      { label: "ICC Videos", href: icc + "/videos", external: true },
    ],
  },
];

const linkClass =
  "inline-flex items-center gap-1 rounded-sm text-sm text-white/80 transition-colors hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight";

export function Footer({ reserveFabSpace = false }: { reserveFabSpace?: boolean }) {
  const year = new Date().getFullYear();

  return (
    <footer
      aria-label="Site footer"
      className="border-t border-white/10 bg-[#00372f] pb-[calc(4.25rem+env(safe-area-inset-bottom))] text-white md:pb-0 dark:border-border dark:bg-[#081210]"
    >
      <div className="mx-auto w-[92%] max-w-[1360px] pt-12 pb-10">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))]">
          <div className="min-w-0 max-w-sm">
            <Link
              href="/"
              className="inline-flex items-center rounded-sm font-sport text-[28px] leading-none font-extrabold tracking-[-.03em] italic focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-highlight"
            >
              <LogoMark onLight={false} className="mr-1.5 h-[1em] w-[1.4em]" />
              Krikbuzz{" "}<span className="ml-1.5 inline-flex -skew-x-[14deg] items-center rounded-[3px] bg-highlight px-[0.34em] py-[0.12em] not-italic"><span className="skew-x-[14deg] font-sans text-[0.52em] leading-none font-black tracking-[0.06em] text-[#052620] uppercase">Live</span></span>
            </Link>
            <p className="mt-3 text-sm leading-relaxed text-white/75">
              Real-time cricket match centre with live scores, over predictions,
              fan chat, and grounded AI.
            </p>
            <ul className="mt-4 flex flex-wrap gap-2 text-[11px] font-semibold text-white/85" aria-label="Highlights">
              {["Live Demo", "Grounded AI"].map(tag => (
                <li
                  key={tag}
                  className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1"
                >
                  {tag}
                </li>
              ))}
            </ul>
          </div>

          {columns.map(column => (
            <div key={column.title} className="min-w-0">
              <h2 className="text-xs font-extrabold tracking-widest text-highlight uppercase">
                {column.title}
              </h2>
              <ul className="mt-4 space-y-2.5">
                {column.links.map(link => (
                  <li key={link.label}>
                    {link.external ? (
                      <a
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={linkClass}
                      >
                        <span>{link.label}</span>
                        <ArrowUpRight size={13} aria-hidden className="shrink-0 opacity-75" />
                        <span className="sr-only"> (opens in new tab)</span>
                      </a>
                    ) : (
                      <Link href={link.href} className={linkClass}>
                        {link.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <div className="border-t border-white/10">
        <div
          className={cn(
            "mx-auto flex w-[92%] max-w-[1360px] flex-col gap-3 py-5 text-xs text-white/70 sm:flex-row sm:items-center sm:justify-between",
            reserveFabSpace && "pb-20 sm:pr-16 sm:pb-5",
          )}
        >
          <div className="space-y-1">
            <p className="font-semibold text-white/85">© {year} Krikbuzz Live</p>
            <p className="text-white/65">
              Historical final reports &amp; videos link to ICC. Spatial shot and pitch layouts are simulated.
            </p>
          </div>
          <a
            href="#top"
            className="inline-flex w-fit items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 font-semibold text-white/85 transition-colors hover:border-highlight/60 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight"
          >
            Back to top
            <ArrowUp size={13} aria-hidden />
          </a>
        </div>
      </div>
    </footer>
  );
}
