"use client";

import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function ErrorPage({
  error,
  reset,
  retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  retry?: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <section
      aria-labelledby="error-500-title"
      className="mx-auto my-10 max-w-xl rounded-[20px] border border-border bg-card p-6 text-center shadow-sm sm:my-14 sm:p-10"
    >
      <div className="mx-auto mb-5 w-fit rounded-2xl bg-white p-2 dark:ring-1 dark:ring-white/10">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/error-500.jpg"
          alt="Cricket ball shattering the stumps with flying bails"
          width={288}
          height={216}
          className="h-44 w-60 rounded-xl object-contain sm:h-52 sm:w-72"
        />
      </div>
      <span className="inline-flex items-center rounded-full bg-rose-500/12 px-3 py-1 text-xs font-extrabold tracking-wide text-rose-700 uppercase dark:text-rose-300">
        500 · Clean bowled
      </span>
      <h1
        id="error-500-title"
        className="mt-3 text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl"
      >
        Stumps rattled — something went wrong
      </h1>
      <p className="mx-auto mt-2.5 max-w-md text-sm text-muted-foreground">
        We hit an unexpected server error while loading this screen. Try again in a moment, or head back to the live match centre.
      </p>
      {error.digest && (
        <p className="mt-3 font-mono text-xs text-muted-foreground">
          Reference: {error.digest}
        </p>
      )}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Button onClick={() => (retry ? retry() : reset())} className="rounded-xl font-bold">
          <RefreshCw aria-hidden size={16} />
          Try again
        </Button>
        <Button variant="outline" asChild className="rounded-xl font-bold">
          <Link href="/matches/demo">Watch live demo</Link>
        </Button>
        <Button variant="ghost" asChild className="rounded-xl font-bold">
          <Link href="/">Back home</Link>
        </Button>
      </div>
    </section>
  );
}
