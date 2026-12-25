"use client";

import "./globals.css";

export default function GlobalError({
  error,
  reset,
  retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  retry?: () => void;
}) {
  return (
    <html lang="en">
      <body className="grid min-h-dvh place-items-center bg-background p-4 font-sans text-foreground">
        <main className="w-full max-w-xl rounded-[20px] border border-border bg-card p-6 text-center shadow-sm sm:p-10">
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
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
            Stumps rattled — something went wrong
          </h1>
          <p className="mx-auto mt-2.5 max-w-md text-sm text-muted-foreground">
            The match centre ran into an unexpected error. Refresh to get back in the game.
          </p>
          {error.digest && (
            <p className="mt-3 font-mono text-xs text-muted-foreground">
              Reference: {error.digest}
            </p>
          )}
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => (retry ? retry() : reset())}
              className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              Try again
            </button>
            {/* Full navigation cleanly reloads the app after a root layout error. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/matches/demo"
              className="inline-flex h-10 items-center justify-center rounded-xl border border-border bg-card px-5 text-sm font-bold text-foreground transition hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              Watch live demo
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
