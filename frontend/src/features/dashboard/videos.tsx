import { ChevronRight, Play } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { finals } from "./archive";

export function Videos({ sidebar = false }: { sidebar?: boolean }) {
  return (
    <section id="videos" className="scroll-mt-5">
      <div className={cn("flex items-center justify-between gap-3", sidebar ? "mb-3" : "mb-4")}>
        <h2 className={cn("font-bold tracking-tight", sidebar ? "text-lg font-extrabold" : "text-[22px]")}>
          {sidebar ? "Videos" : "Featured videos"}
        </h2>
        <Link
          className={cn(
            "flex items-center gap-0.5 font-bold hover:underline",
            sidebar
              ? "text-xs text-primary dark:text-highlight"
              : "text-sm text-emerald-700 dark:text-emerald-300",
          )}
          href="/videos"
        >
          See all <ChevronRight size={sidebar ? 14 : 15} aria-hidden />
        </Link>
      </div>
      <div className={cn("grid gap-5", !sidebar && "sm:grid-cols-3")}>
        {finals.slice(0, sidebar ? 2 : 3).map(final => (
          <a key={final.date} href={final.video} className="group">
            <div className="relative mb-2.5 aspect-video overflow-hidden rounded-xl bg-stadium">
              <Image alt="" fill unoptimized loading="lazy" className="object-cover transition-transform group-hover:scale-105"
                src={"https://images.icc-cricket.com/image/upload/t_ratio16_9-size20-webp/" + final.poster} />
              <div className="absolute bottom-2 left-2 grid size-9 place-items-center rounded-full bg-black/70 text-white ring-1 ring-white/60">
                <Play size={15} fill="white" aria-hidden />
              </div>
            </div>
            <p className="mb-1 text-xs font-medium text-muted-foreground">{final.date} · {final.venue}</p>
            <h3 className={cn("leading-snug font-bold tracking-tight group-hover:underline", sidebar && "text-sm")}>
              {final.headline}
            </h3>
          </a>
        ))}
      </div>
    </section>
  );
}
