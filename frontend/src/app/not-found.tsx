import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Page not found | Krikbuzz Live",
};

export default function NotFoundPage() {
  return (
    <section
      aria-labelledby="error-404-title"
      className="mx-auto my-10 max-w-xl rounded-[20px] border border-border bg-card p-6 text-center shadow-sm sm:my-14 sm:p-10"
    >
      <div className="mx-auto mb-5 w-fit rounded-2xl bg-white p-2 dark:ring-1 dark:ring-white/10">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/error-404.jpg"
          alt="Cricket ball soaring past the boundary rope"
          width={288}
          height={216}
          className="h-44 w-60 rounded-xl object-contain sm:h-52 sm:w-72"
        />
      </div>
      <span className="inline-flex items-center rounded-full bg-emerald-500/12 px-3 py-1 text-xs font-extrabold tracking-wide text-primary uppercase dark:text-highlight">
        404 · Lost ball
      </span>
      <h1
        id="error-404-title"
        className="mt-3 text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl"
      >
        That ball went out of the ground
      </h1>
      <p className="mx-auto mt-2.5 max-w-md text-sm text-muted-foreground">
        We couldn&apos;t find the page you were looking for. It may have been moved, ended, or sailed right past the boundary.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Button asChild className="rounded-xl font-bold">
          <Link href="/matches/demo">Watch live demo</Link>
        </Button>
        <Button variant="outline" asChild className="rounded-xl font-bold">
          <Link href="/matches">Browse matches</Link>
        </Button>
        <Button variant="ghost" asChild className="rounded-xl font-bold">
          <Link href="/">Back home</Link>
        </Button>
      </div>
    </section>
  );
}
