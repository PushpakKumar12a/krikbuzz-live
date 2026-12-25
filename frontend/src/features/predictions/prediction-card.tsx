"use client";

import { Check, Crosshair, LockKeyhole, LockKeyholeOpen } from "lucide-react";
import Link from "next/link";
import { memo, useState } from "react";
import { Button } from "@/components/ui/button";
import { useAccount, useMatchLogin } from "@/features/auth/session";
import { PredictionResults } from "@/features/leaderboard/prediction-results";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { buckets, usePick, useWindow, type Bucket, type Position } from "./data";

type Props = Position & { id: string; connected: boolean; endedEarly: boolean };

function Entry({ id, cycle, target, connected, updating }: Pick<Props, "id" | "cycle" | "connected"> & { target: Position; updating: boolean }) {
  const targetKey = `${target.cycle}:${target.innings}:${target.over}`;
  const [selection, setSelection] = useState<{ targetKey: string; choice?: Bucket }>({ targetKey });
  const choice = selection.targetKey === targetKey ? selection.choice : undefined;
  const login = useMatchLogin(id);
  const { picked, locked, signedIn, saving, save, message } = usePick(id, cycle, target);
  const disabled = !connected || locked || saving || updating;
  const label = target.cycle > cycle ? "Next match" : target.innings === 1 ? "1st innings" : "2nd innings";
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight sm:text-xl">
        <Crosshair className="size-5 text-primary dark:text-highlight" aria-hidden />Predict the over
      </h2>
      <span className={cn("flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold",
        locked || !connected ? "bg-muted text-muted-foreground" : "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200")}>
        {locked || !connected ? <LockKeyhole size={13} aria-hidden /> : <LockKeyholeOpen size={13} aria-hidden />}
        {locked ? "Locked" : !connected ? "Paused" : updating ? "Updating…" : "Open"}
      </span>
    </div>
    <p className="mt-2 text-sm text-muted-foreground" aria-busy={updating}>
      <span className="font-bold text-foreground">{label} · Over {target.over}</span> · How many runs?
    </p>
    <div className="my-4 grid grid-cols-3 gap-2 sm:gap-3" role="group" aria-label="Predicted runs">
      {buckets.map(bucket => {
        const selected = (picked ?? choice) === bucket;
        return <button type="button" key={bucket} disabled={disabled || !signedIn} aria-pressed={selected}
          onClick={() => setSelection({ targetKey, choice: bucket })}
          className={cn("relative flex items-baseline justify-center gap-1 rounded-xl border py-3 font-bold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
            selected ? "border-primary bg-stadium text-highlight dark:border-highlight" :
              "border-border bg-card enabled:hover:border-primary enabled:hover:bg-emerald-50 dark:enabled:hover:bg-emerald-950")}>
          {selected && <Check aria-hidden className="absolute top-1.5 right-1.5 size-3" />}
          <span className="font-sport text-[26px] leading-tight sm:text-3xl">{bucket.replace("-", "–")}</span>
          <span className="text-xs font-medium opacity-80 max-[390px]:sr-only">runs</span>
        </button>;
      })}
    </div>
    <div className="flex min-h-10 flex-wrap items-center justify-between gap-2">
      <p role="status" className={cn("min-w-28 flex-1 text-xs font-semibold text-muted-foreground", picked && "text-accent")}>
        {message ?? (!connected ? "Waiting for live scores…" : updating ? "Updating next over…" : "Locks on the first delivery")}
      </p>
      {!signedIn ? <Button asChild className="h-10 rounded-xl px-4 font-bold">
        <Link {...login}>Log in to predict</Link>
      </Button> : !locked && <Button className="h-10 rounded-xl px-5 font-bold" disabled={!choice || disabled}
        onClick={() => choice && save(choice)}>{saving ? "Saving…" : "Lock pick"}</Button>}
    </div>
  </>;
}

export const PredictionCard = memo(function PredictionCard(props: Props) {
  const { id, cycle, connected, endedEarly } = props;
  const { user } = useAccount();
  const query = useWindow(id, props, endedEarly, connected);
  const closed = query.error instanceof ApiError && query.error.status === 409;
  const target = closed ? undefined : query.data;
  const updating = query.isFetching && query.isPlaceholderData;
  return <div className="min-w-0 overflow-hidden rounded-[18px] border border-border bg-card">
    <section aria-label="Over prediction" className="bg-linear-to-br from-emerald-50/90 to-transparent p-4 sm:px-5 dark:from-emerald-950/40">
      {target ? <Entry key={user?.id ?? "guest"}
        id={id} cycle={cycle} target={target} connected={connected} updating={updating} /> :
        <div role="status" className="flex min-h-48 items-center justify-center gap-2 text-sm text-muted-foreground">
          {!connected ? "Predictions paused until scores reconnect." : closed ? "Predictions closed" :
            query.isError ? <>Predictions unavailable. <Button variant="outline" onClick={() => query.refetch()}>Retry</Button></> :
              "Loading predictions…"}
        </div>}
    </section>
    <PredictionResults id={id} cycle={cycle} />
  </div>;
});
