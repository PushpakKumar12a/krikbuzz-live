"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex min-h-[65dvh] items-center justify-center px-4 py-10">
      <section
        aria-labelledby="error-500-title"
        className="flex w-full max-w-md flex-col items-center rounded-[24px] border border-border bg-card px-6 py-8 text-center shadow-sm sm:px-10 sm:py-10"
      >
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
        <h1 id="error-500-title" className="mt-2 text-lg font-bold text-foreground">
          Something went wrong
        </h1>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button asChild className="rounded-xl px-5 font-bold">
            <Link href="/">Home</Link>
          </Button>
          <Button variant="outline" asChild className="rounded-xl px-5 font-bold">
            <Link href="/matches">Browse matches</Link>
          </Button>
        </div>
      </section>
    </div>
  );
}
