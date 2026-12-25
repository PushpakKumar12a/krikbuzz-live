"use client";

import "./globals.css";

export default function GlobalError() {
  return (
    <html lang="en">
      <body className="grid min-h-dvh place-items-center bg-background p-4 font-sans text-foreground">
        <main className="flex w-full max-w-md flex-col items-center rounded-[24px] border border-border bg-card px-6 py-8 text-center shadow-sm sm:px-10 sm:py-10">
          <div className="mb-3 rounded-2xl dark:bg-white dark:p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/error-500.jpg"
              alt="Cricket ball shattering the stumps with flying bails"
              width={256}
              height={192}
              className="h-40 w-56 rounded-xl object-contain sm:h-48 sm:w-64"
            />
          </div>
          <p
            aria-hidden="true"
            className="font-sport bg-linear-to-b from-rose-600 to-rose-400 bg-clip-text pr-2 text-8xl leading-none font-extrabold tracking-tight text-transparent italic select-none sm:text-9xl dark:from-rose-400 dark:to-rose-300"
          >
            500
          </p>
          <h1 className="mt-2 text-lg font-bold text-foreground">Something went wrong</h1>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {/* Full navigation cleanly reloads the app after a root layout error. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/"
              className="inline-flex h-10 items-center justify-center rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              Home
            </a>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/matches"
              className="inline-flex h-10 items-center justify-center rounded-xl border border-border bg-card px-5 text-sm font-bold text-foreground transition hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              Browse matches
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
