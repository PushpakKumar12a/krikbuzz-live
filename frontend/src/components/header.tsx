"use client";

import { ArrowUpRight, ChevronDown, Menu as MenuIcon, Moon, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { LogoMark } from "@/components/logo-mark";
import { MobileMenuDrawer } from "@/components/mobile-nav";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AccountMenu } from "@/features/auth/account-menu";
import { useAccount } from "@/features/auth/session";
import { finals, icc } from "@/features/dashboard/archive";
import { useTeams } from "@/features/matches/data";
import { cn } from "@/lib/utils";
import { useAppDispatch, useAppSelector } from "@/stores/hooks";
import { toggleTheme } from "@/stores/preferences.slice";

type Destination = { label: string; href: string };

const navStyle = "flex h-11 shrink-0 items-center gap-1 rounded-md px-2.5 font-semibold hover:bg-black/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white data-[state=open]:bg-black/15 aria-[current=page]:bg-black/15";

function MenuLink({ label, href }: Destination) {
  return (
    <DropdownMenuItem asChild className="cursor-pointer justify-between gap-3 px-3 py-2.5 font-medium focus:bg-muted focus:text-foreground">
      {href.startsWith("https:") ? (
        <a href={href} target="_blank" rel="noopener noreferrer">{label}<ArrowUpRight aria-hidden /></a>
      ) : <Link href={href}>{label}</Link>}
    </DropdownMenuItem>
  );
}

function TeamLinks() {
  const { data, isPending } = useTeams();
  if (isPending) return <p role="status" className="px-3 py-2 text-sm text-muted-foreground">Loading teams…</p>;
  return data?.map(team => <MenuLink key={team.code} label={team.name} href={"/teams#" + encodeURIComponent(team.code)} />);
}

function Menu({ label, items }: { label: string; items: Destination[] }) {
  const dark = useAppSelector(state => state.preferences.theme === "dark");
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger className={cn(navStyle, "group")}>
        {label}<ChevronDown className="size-3.5 transition-transform group-data-[state=open]:rotate-180" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent sideOffset={7} collisionPadding={10}
        className={cn("w-64 rounded-xl border border-border bg-card p-1.5 font-sans text-foreground shadow-xl", dark && "dark")}>
        {items.map(item => <MenuLink key={item.href} {...item} />)}
        {label === "Team" && <TeamLinks />}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Navigation() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="order-last -mx-2.5 hidden w-[calc(100%+1.25rem)] items-center overflow-x-auto text-sm [scrollbar-width:none] md:flex min-[720px]:justify-between min-[1160px]:order-0 min-[1160px]:mx-0 min-[1160px]:w-auto min-[1160px]:flex-1 min-[1160px]:justify-evenly min-[1250px]:text-[15px]">
      <Menu label="Series" items={finals.map(final => ({
        label: final.series + " " + final.date.slice(-4), href: final.report,
      }))} />
      <Menu label="Team" items={[{ label: "All teams", href: "/teams" }]} />
      <Menu label="News" items={[
        { label: "All news & reports", href: "/news" },
        { label: "Featured", href: "/#featured" },
        { label: "Match reports", href: "/archive" },
        { label: "Latest ICC news", href: icc + "/news" },
      ]} />
      <Link className={navStyle} aria-current={pathname === "/matches" ? "page" : undefined} href="/matches">Schedule</Link>
      <Link className={navStyle} aria-current={pathname === "/archive" ? "page" : undefined} href="/archive">Archive</Link>
      <Menu label="Video" items={[
        { label: "All videos", href: "/videos" },
        { label: "Featured videos", href: "/#videos" },
        { label: "All ICC videos", href: icc + "/videos" },
      ]} />
      <Menu label="Rankings" items={[
        { label: "Men’s T20I teams", href: icc + "/rankings/team-rankings/mens/t20i" },
        { label: "Women’s T20I teams", href: icc + "/rankings/team-rankings/womens/t20i" },
        { label: "All ICC rankings", href: icc + "/rankings" },
      ]} />
      <Menu label="More" items={[
        { label: "Match centre", href: "/" },
        { label: "Squad directory", href: "/teams" },
        { label: "By the numbers", href: "/#numbers" },
      ]} />
    </nav>
  );
}

export function Header() {
  const dispatch = useAppDispatch();
  const dark = useAppSelector(state => state.preferences.theme === "dark");
  const { user } = useAccount();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuBtnRef = useRef<HTMLButtonElement>(null);

  function switchTheme() {
    dispatch(toggleTheme());
    try {
      localStorage.setItem("krikbuzz-theme", dark ? "light" : "dark");
    } catch { /* Storage may be blocked. The tab still switches themes. */ }
  }

  return (
    <header className="bg-[#007c63] text-white dark:bg-[#004c40]">
      <div className="mx-auto flex h-14 w-[92%] max-w-[1360px] items-center justify-between gap-x-2 md:h-auto md:flex-wrap md:pt-2 min-[1160px]:h-[68px] min-[1160px]:flex-nowrap min-[1160px]:gap-x-4 min-[1160px]:pt-0">
        <div className="flex min-w-0 items-center gap-1">
          <button
            ref={menuBtnRef}
            type="button"
            aria-label="Open menu"
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            onClick={() => setMenuOpen(true)}
            className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-black/15 focus-visible:outline-2 focus-visible:outline-white md:hidden"
          >
            <MenuIcon size={21} aria-hidden />
          </button>
          <Link href="/" className="flex h-11 items-center font-sport text-[clamp(20px,5.6vw,30px)] max-[370px]:text-[18px] leading-none font-extrabold tracking-[-.03em] italic whitespace-nowrap">
            <LogoMark onLight={false} className="mr-1 h-[1em] w-[1.4em]" />
            Krikbuzz{" "}<span className="ml-1.5 inline-flex -skew-x-[14deg] items-center rounded-[3px] bg-highlight px-[0.34em] py-[0.12em] not-italic"><span className="skew-x-[14deg] font-sans text-[0.52em] leading-none font-black tracking-[0.06em] text-[#052620] uppercase">Live</span></span><span className="sr-only"> home</span>
          </Link>
        </div>
        <Navigation />
        <div className="flex shrink-0 items-center gap-2 text-sm font-bold max-[370px]:gap-1.5 max-[370px]:text-xs sm:gap-4">
          <button className="grid size-8 place-items-center rounded-full hover:bg-black/15 sm:size-9" onClick={switchTheme}
            aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}>
            {dark ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          {user ? <AccountMenu /> : <>
            <Link
              className="rounded-full bg-white px-3.5 py-1.5 whitespace-nowrap text-[#00664f] hover:bg-emerald-50 md:rounded-none md:bg-transparent md:p-0 md:text-white md:hover:bg-transparent md:hover:underline"
              href="/login"
            >
              Log in
            </Link>
            <Link
              href="/signup"
              className="hidden rounded-full bg-white px-5 py-2 whitespace-nowrap text-[#00664f] hover:bg-emerald-50 md:inline-flex"
            >
              Sign up
            </Link>
          </>}
        </div>
      </div>
      <MobileMenuDrawer open={menuOpen} onClose={() => setMenuOpen(false)} triggerRef={menuBtnRef} />
    </header>
  );
}
