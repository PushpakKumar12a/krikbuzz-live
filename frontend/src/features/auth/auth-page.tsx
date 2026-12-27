import Image from "next/image";
import Link from "next/link";
import { LogoMark } from "@/components/logo-mark";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { AuthMode } from "./auth";
import { AuthForm } from "./auth-form";
import { RecoveryForm } from "./recovery-form";

function Wordmark({ stadium = false }: { stadium?: boolean }) {
  return (
    <Link href="/" className={cn(
      "flex w-fit items-center leading-none font-[1000] tracking-[-.055em]",
      stadium
        ? "-ml-[.2em] text-[1.89em] text-white max-[801px]:hidden"
        : "mx-auto text-[clamp(21px,6.3vw,26px)] text-[#002f2a] min-[801px]:text-[1.6em]",
    )}>
      <LogoMark onLight={!stadium} className="mr-[.24em] h-[1.57em] w-[2.42em]" />
      <span className="-skew-x-[9deg]">Krikbuzz</span>{" "}
      <strong className="ml-[.24em] inline-flex -skew-x-[14deg] items-center rounded-[3px] bg-highlight px-[.36em] py-[.14em] leading-none text-[#052620]"><span className="skew-x-[14deg] text-[.56em] font-black tracking-[.06em] uppercase">Live</span></strong>
      <span className="sr-only"> home</span>
    </Link>
  );
}

function Stadium() {
  return (
    <div data-testid="stadium" className="@container relative overflow-hidden bg-stadium text-white max-[801px]:h-[clamp(130px,19svh,175px)]">
      <Image src="/playerfigure.png" fill preload alt=""
        sizes="(max-width: 800px) min(92vw, 460px), (max-width: 1140px) 44vw, 490px"
        className="object-cover object-[center_60%] min-[801px]:translate-y-[1.55%] min-[801px]:object-[28%_45%]" />
      <div className="absolute inset-0 bg-linear-to-r from-transparent from-25% via-[#002e28a8] to-stadium/95 min-[801px]:hidden" />
      <div className={cn(
        "relative font-medium tracking-[.004em]",
        "max-[801px]:ml-auto max-[801px]:flex max-[801px]:h-full max-[801px]:w-[56%] max-[801px]:flex-col max-[801px]:justify-center max-[801px]:text-[2.54cqw]",
        "min-[801px]:mt-[8%] min-[801px]:ml-[9%] min-[801px]:text-[min(3.72cqw,17px)] short-desktop:text-[min(3.72cqw,16px)]",
      )}>
        <Wordmark stadium />
        <p className="text-[4.14em] leading-[.94] font-black tracking-[-.028em] min-[801px]:mt-[.58em]">Stay in<br />the game.</p>
        <svg className="mt-[.1em] mb-[.13em] ml-[.43em] w-[6.8em] text-highlight" viewBox="0 0 170 31" aria-hidden="true">
          <path fill="currentColor" d="M3 22Q84 -12 168 8Q173 10 165 9Q84 2 8 30C0 33 -3 26 3 22Z" />
        </svg>
        <span className="text-[#dae4e3] max-[801px]:hidden">Your match. Your predictions. Your community.</span>
      </div>
    </div>
  );
}

export function AuthPage({ mode, match }: {
  mode: AuthMode | "forgot-password" | "reset-password";
  match?: string | string[];
}) {
  const matchId = typeof match === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(match) ? match : undefined;
  return (
    <Card data-testid="auth-panel" className={cn(
      "grid w-full min-w-0 max-w-[460px] grid-cols-1 gap-0 rounded-[20px] bg-white py-0 text-base text-[#0a2027] [box-shadow:0_16px_48px_#0e263514,0_3px_8px_#0e263508]!",
      "min-[801px]:max-w-[1040px] min-[801px]:grid-cols-[47%_minmax(0,1fr)] min-[801px]:rounded-[26px]",
    )}>
      <Stadium />
      {/* Both routes reserve the same space. Long validation messages can scroll. */}
      <div data-testid="auth-side" className={cn(
        "h-[37.5rem] overflow-y-auto px-[clamp(18px,6vw,36px)] py-[1.65em] max-[356px]:py-[1.1em]",
        "min-[801px]:h-[43rem] min-[801px]:px-[7%] min-[801px]:py-[2.65rem] min-[1051px]:px-[10%] short-desktop:h-[41rem] short-desktop:py-8",
      )}>
        <section className="flex min-h-full flex-col justify-center text-center">
          <Wordmark />
          {mode === "login" || mode === "signup"
            ? <AuthForm mode={mode} matchId={matchId} />
            : <RecoveryForm reset={mode === "reset-password"} />}
        </section>
      </div>
    </Card>
  );
}
