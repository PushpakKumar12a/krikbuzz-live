import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { api, ApiError } from "@/lib/api";
import { useAccount } from "@/features/auth/session";
import { useHistory } from "@/features/leaderboard/data";
import { useAppSelector } from "@/stores/hooks";

export const buckets = ["0-5", "6-10", "11+"] as const;
export type Bucket = typeof buckets[number];
const position = z.object({
  cycle: z.number().int().positive(),
  innings: z.union([z.literal(1), z.literal(2)]),
  over: z.number().int().positive(),
});
export type Position = z.infer<typeof position>;
const receipt = position.extend({ bucket: z.enum(buckets) });

export function useWindow(id: string, current: Position, endedEarly: boolean, connected: boolean) {
  return useQuery({
    queryKey: ["prediction-window", id, current.cycle, current.innings, current.over, endedEarly],
    queryFn: ({ signal }) => api(
      "matches/" + encodeURIComponent(id) + "/prediction-window", position, { signal },
    ),
    enabled: connected,
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === id ? previous : undefined,
    refetchOnReconnect: false,
    gcTime: 0,
    retry: false,
  });
}

function sameTarget(a?: Position, b?: Position) {
  return !!a && !!b && a.cycle === b.cycle && a.innings === b.innings && a.over === b.over;
}

export function usePick(id: string, cycle: number, target: Position) {
  const { token, user } = useAccount();
  const client = useQueryClient();
  const settled = useAppSelector(state => state.realtime.settled);
  const history = useHistory({ id, cycle, settled });
  const saved = target.cycle === cycle && history.data?.predictions.find(p =>
    p.innings === target.innings && p.over === target.over);
  const submit = useMutation({
    mutationFn: async (pick: Position & { bucket: Bucket }) => {
      const { cycle, innings, over, bucket } = pick;
      const accepted = await api("matches/" + encodeURIComponent(id) + "/predictions?cycle=" + cycle,
        receipt, { token, body: { innings, over, bucket } });
      if (accepted.cycle !== cycle || accepted.innings !== innings ||
          accepted.over !== over || accepted.bucket !== bucket) throw new Error("Mismatched pick");
      return accepted;
    },
    retry: false,
    networkMode: "always",
    gcTime: 0,
    onSettled: (_, error) => {
      void client.invalidateQueries({ queryKey: ["my-predictions", user?.id, id] });
      if (error instanceof ApiError && error.status === 409) {
        void client.invalidateQueries({ queryKey: ["prediction-window", id] });
      }
    },
  });
  const accepted = sameTarget(submit.data, target) ? submit.data : undefined;
  const relevantError = sameTarget(submit.variables, target) ? submit.error : undefined;
  const conflict = relevantError instanceof ApiError && relevantError.status === 409;
  const expired = [relevantError, history.error].some(e => e instanceof ApiError && e.status === 401);
  const picked = accepted?.bucket ?? (saved ? saved.bucket : undefined);
  const duplicate = conflict && relevantError instanceof ApiError &&
    relevantError.detail === "Prediction already submitted";
  const saving = submit.isPending && sameTarget(submit.variables, target);
  return {
    picked, locked: !!picked || conflict, signedIn: !!user && !expired,
    saving,
    save: (bucket: Bucket) => submit.mutate({ ...target, bucket }),
    message: picked ? "Pick saved · " + picked.replace("-", "–") + " runs" :
      duplicate ? "You already picked this over." :
      conflict ? "This over has closed. Waiting for the next one." :
      expired ? "Session expired." :
      relevantError ? "Couldn’t confirm your pick. Check My picks before retrying." : null,
  };
}
