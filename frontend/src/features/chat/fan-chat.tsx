"use client";

import { ArrowDown, MessagesSquare, Send, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { memo, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccount, useMatchLogin } from "@/features/auth/session";
import { cn } from "@/lib/utils";
import { ReactionBubbles, ReactionPickerButton, useReactionBubbles } from "./chat-reactions";
import { chatError, type Message, type Page } from "./data";
import { useComposer, useLatestMessages, useRoom } from "./use-chat";

function Login({ id }: { id: string }) {
  const login = useMatchLogin(id);
  return <Button asChild variant="outline" className="h-10 w-full rounded-xl bg-muted/60 font-bold">
    <Link {...login}>Log in to chat</Link>
  </Button>;
}

function Composer({ id, token, live, receive, onReact }: {
  id: string; token: string; live: boolean; receive: (event: Message) => void;
  onReact: (emoji: string, button: HTMLButtonElement) => void;
}) {
  const form = useComposer(id, token, receive);
  if (form.expired) {
    return (
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1"><Login id={id} /></div>
        <ReactionPickerButton onReact={onReact} />
      </div>
    );
  }
  const ready = live && form.valid;
  return <form onSubmit={e => { e.preventDefault(); if (ready) form.send(); }}>
    <div className="flex items-center gap-2">
      <Input aria-label="Chat message" aria-describedby="chat-feedback" readOnly={form.pending}
        className="h-10 flex-1 rounded-xl bg-muted/40 px-3" autoComplete="off"
        placeholder={live ? "Say something…" : "Waiting for chat…"}
        value={form.draft} onChange={e => form.edit(e.target.value)} />
      <ReactionPickerButton onReact={onReact} shiftForSend />
      <Button type="submit" disabled={!ready} aria-label="Send message" className="size-10 rounded-xl">
        <Send aria-hidden />
      </Button>
    </div>
    <div id="chat-feedback" role="status" className="mt-1 flex justify-between gap-1 text-xs empty:hidden">
      <span className={form.error ? "text-destructive" : "text-muted-foreground"}>
        {form.wait ? "Try again in " + form.wait + "s." : form.error ? chatError(form.error) :
          form.pending ? "Checking message…" : null}
      </span>
      {form.length > 300 && <span className={form.length > 400 ? "text-destructive" : "text-muted-foreground"}>
        {form.length}/400
      </span>}
    </div>
  </form>;
}

const time = new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" });

const ChatLine = memo(function ChatLine({ item }: { item: Message }) {
  return <div className="flex gap-2.5 py-2">
    <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-emerald-100 text-sm font-extrabold text-emerald-900 dark:bg-emerald-950 dark:text-highlight">
      {[...item.name][0]?.toUpperCase()}
    </span>
    <div className="min-w-0 flex-1 text-sm">
      <div className="flex items-baseline gap-2">
        <bdi className="truncate font-extrabold">{item.name}</bdi>
        <time className="shrink-0 text-xs text-muted-foreground" dateTime={item.sent_at}>
          {time.format(new Date(item.sent_at))}
        </time>
      </div>
      <p dir="auto" className="mt-0.5 whitespace-pre-wrap wrap-anywhere">{item.text}</p>
    </div>
  </div>;
});

function Room({ id, initial, containerRef }: { id: string; initial: Page; containerRef: RefObject<HTMLDivElement | null> }) {
  const { token, user } = useAccount();
  const { page, status, receive, older } = useRoom(id, initial);
  const { bubbles, spawn, remove } = useReactionBubbles(containerRef);
  const log = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const height = useRef(0);
  const [unread, setUnread] = useState(false);
  const live = status === "Live";
  const before = page.next_before;
  const newest = page.messages.at(-1)?.seq;
  const oldest = page.messages[0]?.seq;
  const previous = useRef({ oldest, newest });

  useLayoutEffect(() => {
    const node = log.current;
    if (!node) return;
    const last = previous.current;
    previous.current = { oldest, newest };
    if (oldest && last.oldest && oldest < last.oldest) {
      node.scrollTop += node.scrollHeight - height.current;
    } else if (following.current) {
      node.scrollTop = node.scrollHeight;
    } else if (last.newest !== newest) {
      const frame = requestAnimationFrame(() => setUnread(true));
      return () => cancelAnimationFrame(frame);
    }
    height.current = node.scrollHeight;
  }, [oldest, newest]);

  return <>
    <section aria-label="Fan chat" className="flex min-h-[300px] flex-1 flex-col overflow-hidden rounded-[18px] border border-border bg-card">
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3.5">
        <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
          <MessagesSquare aria-hidden className="size-5 text-primary dark:text-highlight" />Fan chat
        </h2>
        <span role="status" className={cn("flex items-center gap-1.5 text-xs font-bold",
          live ? "text-accent" : "text-upcoming")}><span className="size-2 rounded-full bg-current" />{status}</span>
      </div>
      <div className="relative min-h-0 flex-1">
        <div ref={log} role="log" tabIndex={0} aria-label="Fan messages" aria-live="polite"
          onScroll={event => {
            const node = event.currentTarget;
            following.current = node.scrollHeight - node.scrollTop - node.clientHeight < 32;
            if (following.current) setUnread(false);
          }}
          className="absolute inset-0 overflow-y-auto overscroll-contain px-4 py-2 [overflow-anchor:none] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
          {before && <Button variant="ghost" className="mx-auto flex text-xs" disabled={older.isPending || !live}
            onClick={() => {
              following.current = false;
              height.current = log.current?.scrollHeight ?? 0;
              older.mutate(before);
            }}>{older.isPending ? "Loading…" : older.isError ? "Retry older messages" : "Earlier messages"}</Button>}
          {page.messages.length ? page.messages.map(item => <ChatLine item={item} key={item.seq} />) :
            <div className="grid h-full place-content-center justify-items-center gap-1 text-center">
              <span className="mb-1.5 grid size-10 place-items-center rounded-full bg-secondary/35 text-accent">
                <MessagesSquare size={20} aria-hidden />
              </span>
              <strong className="text-sm">Start the conversation</strong>
              <p className="text-xs text-muted-foreground">What’s your take on this over?</p>
            </div>}
        </div>
        {unread && <Button size="sm" className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full"
          onClick={() => {
            if (log.current) log.current.scrollTop = log.current.scrollHeight;
            following.current = true;
            setUnread(false);
          }}><ArrowDown aria-hidden />New messages</Button>}
      </div>
      <div className="relative z-10 border-t border-border bg-card p-3">
        {token && user ? (
          <Composer key={user.id} id={id} token={token} live={live} receive={receive} onReact={spawn} />
        ) : (
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1"><Login id={id} /></div>
            <ReactionPickerButton onReact={spawn} />
          </div>
        )}
        <p className="mt-1.5 flex items-center justify-center gap-1 text-[11px] text-muted-foreground">
          <ShieldCheck size={13} aria-hidden />Public chat · AI moderation
        </p>
      </div>
    </section>
    <ReactionBubbles bubbles={bubbles} onDone={remove} />
  </>;
}

export const FanChat = memo(function FanChat({ id }: { id: string }) {
  const query = useLatestMessages(id);
  const containerRef = useRef<HTMLDivElement | null>(null);
  return <div ref={containerRef} className="relative flex min-h-[300px] min-w-0 flex-col">
    {query.data ? <Room id={id} initial={query.data} containerRef={containerRef} /> :
      <section aria-label="Fan chat" className="flex min-h-[300px] flex-1 flex-col overflow-hidden rounded-[18px] border border-border bg-card">
        <div role="status" className="m-auto flex flex-wrap items-center justify-center gap-2 text-sm text-muted-foreground">
          {query.isPaused ? "Chat offline" : query.isError ? <>Fan chat unavailable.
            <Button variant="outline" onClick={() => query.refetch()}>Retry chat</Button>
          </> : "Loading fan chat…"}
        </div>
      </section>}
  </div>;
});
