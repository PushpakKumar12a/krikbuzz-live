import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount } from "@/features/auth/session";
import { api, ApiError } from "@/lib/api";
import { useAppSelector } from "@/stores/hooks";
import { comparePosition, vote, type Position, type Vote } from "./votes";

const history = vote.array();

export function useVotes(id: string, position: Position) {
  const { user, token } = useAccount();
  const client = useQueryClient();
  const live = useAppSelector(state => state.realtime.fans);
  const connected = useAppSelector(state => state.realtime.status === "connected");
  const counts = live && live.match_id === id && comparePosition(live, position) === 0 ? live.counts : null;
  const path = "matches/" + encodeURIComponent(id) + "/fan-votes";
  const queryKey = ["fan-votes", user?.id, id, position.cycle];
  const mine = useQuery({
    queryKey,
    queryFn: ({ signal }) => api(path + "/me?cycle=" + position.cycle, history, { token, signal }),
    enabled: !!user && connected,
    gcTime: 0,
    retry: false,
  });
  const submit = useMutation({
    mutationFn: (body: Vote) => api(path, vote, { token, body }),
    retry: false,
    networkMode: "always",
    gcTime: 0,
    onSettled: () => client.invalidateQueries({ queryKey }),
  });
  const choices = mine.data?.filter(v => v.cycle === position.cycle) ?? [];
  const team = choices.find(v => !("over" in v))?.choice;
  const reaction = choices.find(v => "over" in v && comparePosition(v, position) === 0)?.choice;
  const last = submit.variables;
  const relevant = !last || !("over" in last) || comparePosition(last, position) === 0;
  const error = (relevant && submit.error) || mine.error;
  const expired = error instanceof ApiError && error.status === 401;
  const failed = error instanceof ApiError && error.status === 409
    ? "Voting closed or already recorded." : "Couldn’t confirm your vote. Check your selection.";
  const message = !connected ? "Voting paused until scores reconnect." :
    live === null ? "Fan votes unavailable." : !counts ? "Updating fan votes…" :
      expired ? "Session expired." : mine.isError ? "Couldn’t load your votes." :
        submit.isError && relevant ? failed : submit.isPending ? "Saving…" : null;
  return {
    counts, team, reaction, message,
    disabled: !connected || !counts || !mine.data || mine.isError || submit.isPending || expired,
    login: !user || expired, retry: mine.isError && !expired ? mine.refetch : undefined,
    send: submit.mutate,
  };
}
