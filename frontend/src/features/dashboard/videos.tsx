import { ArrowUpRight, Play } from "lucide-react";
import Image from "next/image";
import { cn } from "@/lib/utils";
import { finals, icc } from "./archive";

export function Videos({ sidebar = false }: { sidebar?: boolean }) {
  return (
    <section id="videos" className="scroll-mt-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-[22px] font-bold tracking-tight">Featured videos</h2>
        <a className="flex items-center gap-1 text-sm font-semibold text-emerald-700 hover:underline dark:text-emerald-300" href={icc + "/videos"}>
          ICC videos <ArrowUpRight size={15} aria-hidden />
        </a>
      </div>
      <div className={cn("grid gap-5", !sidebar && "sm:grid-cols-3")}>
        {finals.slice(0, 3).map(final => (
          <a key={final.date} href={final.video} className="group">
            <div className="relative mb-3 aspect-video overflow-hidden rounded-xl bg-stadium">
              <Image alt="" fill unoptimized loading="lazy" className="object-cover transition-transform group-hover:scale-105"
                src={"https://images.icc-cricket.com/image/upload/t_ratio16_9-size20-webp/" + final.poster} />
              <div className="absolute bottom-2 left-2 grid size-9 place-items-center rounded-full bg-black/70 text-white ring-1 ring-white/60">
                <Play size={15} fill="white" aria-hidden />
              </div>
            </div>
            <p className="mb-1 text-xs font-medium text-muted-foreground">{final.date} · {final.venue}</p>
            <h3 className="leading-snug font-bold tracking-tight group-hover:underline">{final.headline}</h3>
          </a>
        ))}
      </div>
    </section>
  );
}
