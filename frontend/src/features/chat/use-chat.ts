import { useMutation, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { append, loadPage, prepend, sendMessage, type Message, type Page } from "./data";
import { watchChat, type ChatStatus } from "./stream";

export function useLatestMessages(id: string) {
  return useQuery({
    queryKey: ["chat", id],
    queryFn: ({ signal }) => loadPage(id, signal),
    staleTime: Infinity,
    refetchOnReconnect: false,
    gcTime: 0,
  });
}

export function useRoom(id: string, initial: Page) {
  const [page, setPage] = useState(initial);
  const [status, setStatus] = useState<ChatStatus>("Connecting");
  const receive = useCallback((event: Message) => {
    setPage(previous => append(previous, event));
  }, []);
  const since = initial.messages.at(-1)?.seq ?? 0;
  useEffect(() => watchChat(id, since, receive, setStatus), [id, since, receive]);

  const older = useMutation({
    mutationFn: (before: number) => loadPage(id, undefined, before),
    onSuccess: result => setPage(previous => prepend(previous, result)),
    gcTime: 0,
  });
  return { page, status, receive, older };
}

export function useComposer(id: string, token: string, receive: (message: Message) => void) {
  const [draft, setDraft] = useState("");
  const [wait, setWait] = useState(0);
  const submit = useMutation({
    mutationFn: (text: string) => sendMessage(id, token, text),
    networkMode: "always",
    retry: false,
    gcTime: 0,
    onSuccess: event => {
      receive(event);
      setDraft("");
    },
    onError: error => {
      if (error instanceof ApiError && error.status === 429) setWait(error.retryAfter ?? 10);
    },
  });
  useEffect(() => {
    if (!wait) return;
    const timer = window.setTimeout(() => setWait(seconds => seconds - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);
  const text = draft.trim();
  const length = [...draft].length;
  return {
    draft, length, wait,
    edit(value: string) {
      if (submit.error) submit.reset();
      setDraft(value);
    },
    send: () => submit.mutate(text),
    pending: submit.isPending,
    expired: submit.error instanceof ApiError && submit.error.status === 401,
    error: submit.error,
    valid: !!text && length <= 400 && !wait && !submit.isPending,
  };
}
