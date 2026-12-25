"use client";

import { useQuery } from "@tanstack/react-query";
import Avatar from "boring-avatars";
import { Bell, KeyRound, LogOut, Mail, Moon, Sun, Trash2, User } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  authError,
  changeEmail,
  loginSchema,
  sendResetLink,
  signupSchema,
  updateDisplayName,
  updatePassword,
} from "@/features/auth/auth";
import { useAccount } from "@/features/auth/session";
import { SectionTitle } from "@/features/matches/shared";
import { fetchPushConfig } from "@/features/notifications/data";
import { ApiError } from "@/lib/api";
import { clearCachedMatches } from "@/lib/offline/scorecard-cache";
import { useAppDispatch, useAppSelector } from "@/stores/hooks";
import { setTheme } from "@/stores/preferences.slice";

const avatarColors = ["#053F36", "#25C79B", "#BCFC51", "#FFC153", "#778AFA"];

function ProfileSection({
  userId,
  initialName,
  email,
  role,
  token,
  onUpdated,
  onExpired,
}: {
  userId: string;
  initialName: string;
  email: string;
  role: "fan" | "admin";
  token: string;
  onUpdated: (user: { id: string; name: string; email: string; role: "fan" | "admin" }) => void;
  onExpired: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = signupSchema.shape.name.safeParse(name);
    if (!parsed.success) {
      setSaved("");
      return setError(parsed.error.issues[0].message);
    }
    setError("");
    setSaved("");
    setPending(true);
    try {
      const updated = await updateDisplayName(parsed.data, token, AbortSignal.timeout(15000));
      setName(updated.name);
      onUpdated(updated);
      setSaved("Display name updated.");
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        onExpired();
        setError("Session expired. Log in again to update your profile.");
      } else {
        setError(authError(cause));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Card className="rounded-[18px] border border-border p-5 ring-0 sm:p-6">
      <div className="flex flex-wrap items-center gap-4 border-b border-border pb-4">
        <span aria-hidden className="shrink-0 overflow-hidden rounded-full ring-2 ring-border">
          <Avatar name={userId} variant="beam" size={56} colors={avatarColors} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-lg font-extrabold tracking-tight">{initialName}</h2>
            <Badge variant="secondary" className="uppercase">{role}</Badge>
          </div>
          <p className="truncate text-sm text-muted-foreground">{email}</p>
        </div>
      </div>

      <form noValidate onSubmit={e => void submit(e)} className="mt-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold">
          <User aria-hidden className="size-4 text-accent" />
          <span>Profile</span>
        </div>
        <div>
          <Label htmlFor="settings-name" className="mb-1.5 text-sm">Display name</Label>
          <Input
            id="settings-name"
            name="name"
            value={name}
            onChange={e => {
              setName(e.target.value);
              if (error) setError("");
              if (saved) setSaved("");
            }}
            maxLength={80}
            className="h-10 max-w-md rounded-xl px-3"
          />
        </div>
        {error && <p role="alert" className="text-xs font-medium text-destructive">{error}</p>}
        {saved && <p role="status" className="text-xs font-semibold text-primary dark:text-highlight">{saved}</p>}
        <Button type="submit" disabled={pending || name.trim() === initialName} className="rounded-xl">
          {pending ? "Saving…" : "Save name"}
        </Button>
      </form>
    </Card>
  );
}

function EmailSection({
  currentEmail,
  token,
  onExpired,
}: {
  currentEmail: string;
  token: string;
  onExpired: () => void;
}) {
  const [newEmail, setNewEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = loginSchema.shape.email.safeParse(newEmail);
    if (!parsed.success) {
      setNotice("");
      return setError(parsed.error.issues[0].message);
    }
    if (parsed.data.toLowerCase() === currentEmail.toLowerCase()) {
      setNotice("");
      return setError("Enter a different email address.");
    }
    setError("");
    setNotice("");
    setPending(true);
    try {
      const result = await changeEmail(parsed.data, token, AbortSignal.timeout(15000));
      setNewEmail("");
      setNotice(
        `Confirmation link sent for ${result.pending_email}. Confirm via email to complete the switch.`,
      );
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        onExpired();
        setError("Session expired. Log in again to change your email.");
      } else if (cause instanceof ApiError && cause.status === 409) {
        setError("That email address is already registered to another account.");
      } else {
        setError(authError(cause));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Card className="rounded-[18px] border border-border p-5 ring-0 sm:p-6">
      <div className="flex items-center gap-2 text-base font-extrabold tracking-tight">
        <Mail aria-hidden className="size-4 text-accent" />
        <h2>Email address</h2>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Current email: <strong className="text-foreground">{currentEmail}</strong>. Changing your
        email or Gmail sends a confirmation link before updating login credentials.
      </p>
      <form noValidate onSubmit={e => void submit(e)} className="mt-4 space-y-3">
        <div>
          <Label htmlFor="settings-email" className="mb-1.5 text-sm">New email / Gmail</Label>
          <Input
            id="settings-email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="name@gmail.com"
            value={newEmail}
            onChange={e => {
              setNewEmail(e.target.value);
              if (error) setError("");
              if (notice) setNotice("");
            }}
            className="h-10 max-w-md rounded-xl px-3"
          />
        </div>
        {error && <p role="alert" className="text-xs font-medium text-destructive">{error}</p>}
        {notice && <p role="status" className="text-xs font-semibold text-primary dark:text-highlight">{notice}</p>}
        <Button type="submit" disabled={pending || !newEmail.trim()} className="rounded-xl">
          {pending ? "Sending…" : "Update email"}
        </Button>
      </form>
    </Card>
  );
}

function PasswordSection({
  email,
  token,
  onExpired,
}: {
  email: string;
  token: string;
  onExpired: () => void;
}) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pending, setPending] = useState(false);
  const [linkPending, setLinkPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function submitPassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = signupSchema.shape.password.safeParse(password);
    if (!parsed.success) {
      setNotice("");
      return setError(parsed.error.issues[0].message);
    }
    if (parsed.data !== confirm) {
      setNotice("");
      return setError("Passwords don’t match.");
    }
    setError("");
    setNotice("");
    setPending(true);
    try {
      await updatePassword(parsed.data, token, AbortSignal.timeout(15000));
      setPassword("");
      setConfirm("");
      setNotice("Password updated successfully.");
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        onExpired();
        setError("Session expired. Log in again or request a reset link.");
      } else if (cause instanceof ApiError && cause.status === 422) {
        setError("Choose a different password.");
      } else {
        setError(authError(cause));
      }
    } finally {
      setPending(false);
    }
  }

  async function requestEmailReset() {
    setError("");
    setNotice("");
    setLinkPending(true);
    try {
      await sendResetLink(email, AbortSignal.timeout(15000));
      setNotice(`Password reset link sent to ${email} if an account exists.`);
    } catch (cause) {
      setError(authError(cause));
    } finally {
      setLinkPending(false);
    }
  }

  return (
    <Card className="rounded-[18px] border border-border p-5 ring-0 sm:p-6">
      <div className="flex items-center gap-2 text-base font-extrabold tracking-tight">
        <KeyRound aria-hidden className="size-4 text-accent" />
        <h2>Password & security</h2>
      </div>
      <form noValidate onSubmit={e => void submitPassword(e)} className="mt-4 space-y-3">
        <div className="grid max-w-2xl gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="settings-password" className="mb-1.5 text-sm">New password</Label>
            <Input
              id="settings-password"
              name="password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={e => {
                setPassword(e.target.value);
                if (error) setError("");
                if (notice) setNotice("");
              }}
              className="h-10 rounded-xl px-3"
            />
          </div>
          <div>
            <Label htmlFor="settings-confirm" className="mb-1.5 text-sm">Confirm password</Label>
            <Input
              id="settings-confirm"
              name="confirm"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={e => {
                setConfirm(e.target.value);
                if (error) setError("");
                if (notice) setNotice("");
              }}
              className="h-10 rounded-xl px-3"
            />
          </div>
        </div>
        {error && <p role="alert" className="text-xs font-medium text-destructive">{error}</p>}
        {notice && <p role="status" className="text-xs font-semibold text-primary dark:text-highlight">{notice}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending || !password} className="rounded-xl">
            {pending ? "Updating…" : "Update password"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={linkPending}
            onClick={() => void requestEmailReset()}
            className="rounded-xl"
          >
            {linkPending ? "Sending…" : "Email me a reset link"}
          </Button>
        </div>
      </form>
    </Card>
  );
}

export function SettingsPage() {
  const { user, token, updateUser, signOut } = useAccount();
  const theme = useAppSelector(state => state.preferences.theme);
  const dispatch = useAppDispatch();
  const [cacheNotice, setCacheNotice] = useState("");
  const [clearing, setClearing] = useState(false);

  const pushConfig = useQuery({
    queryKey: ["push-config"],
    queryFn: ({ signal }) => fetchPushConfig(signal),
    staleTime: 60_000,
  });

  function chooseTheme(next: "light" | "dark") {
    dispatch(setTheme(next));
    try {
      localStorage.setItem("krikbuzz-theme", next);
    } catch { /* Storage may be blocked. */ }
  }

  async function clearCache() {
    setClearing(true);
    setCacheNotice("");
    await clearCachedMatches();
    setClearing(false);
    setCacheNotice("Cached offline scorecards cleared.");
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <SectionTitle>Settings</SectionTitle>

      {user && token ? (
        <>
          <ProfileSection
            userId={user.id}
            initialName={user.name}
            email={user.email}
            role={user.role}
            token={token}
            onUpdated={updateUser}
            onExpired={signOut}
          />
          <EmailSection currentEmail={user.email} token={token} onExpired={signOut} />
          <PasswordSection email={user.email} token={token} onExpired={signOut} />
        </>
      ) : (
        <Card className="flex flex-col items-start gap-3 rounded-[18px] border border-border p-5 ring-0 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <h2 className="text-base font-extrabold tracking-tight">Account settings</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Log in to update your display name, email address, or password.
            </p>
          </div>
          <Button asChild className="rounded-xl font-bold">
            <Link href="/login">Log in</Link>
          </Button>
        </Card>
      )}

      <Card className="rounded-[18px] border border-border p-5 ring-0 sm:p-6">
        <h2 className="text-base font-extrabold tracking-tight">Preferences &amp; storage</h2>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div>
            <p className="text-sm font-bold">Appearance</p>
            <p className="text-xs text-muted-foreground">Switch between light and dark themes.</p>
          </div>
          <div role="group" aria-label="Theme preference" className="flex rounded-xl bg-muted p-1">
            <button
              type="button"
              aria-pressed={theme === "light"}
              onClick={() => chooseTheme("light")}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs"
            >
              <Sun aria-hidden size={14} /> Light
            </button>
            <button
              type="button"
              aria-pressed={theme === "dark"}
              onClick={() => chooseTheme("dark")}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs"
            >
              <Moon aria-hidden size={14} /> Dark
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div>
            <p className="flex items-center gap-1.5 text-sm font-bold">
              <Bell aria-hidden size={15} className="text-accent" /> Wicket push alerts
            </p>
            <p className="text-xs text-muted-foreground">
              {pushConfig.isPending
                ? "Checking push alert availability…"
                : pushConfig.data?.configured
                  ? "Available. Manage match alerts directly on any live match page."
                  : "Unavailable (not configured on this server yet)."}
            </p>
          </div>
          <Button variant="outline" size="sm" asChild className="rounded-xl">
            <Link href="/matches/demo">Open demo match</Link>
          </Button>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold">Offline scorecard cache</p>
            <p className="text-xs text-muted-foreground">
              Remove saved match scorecards stored in this browser&apos;s IndexedDB.
            </p>
            {cacheNotice && (
              <p role="status" className="mt-1 text-xs font-semibold text-primary dark:text-highlight">
                {cacheNotice}
              </p>
            )}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={clearing}
            onClick={() => void clearCache()}
            className="rounded-xl"
          >
            <Trash2 aria-hidden size={14} />
            {clearing ? "Clearing…" : "Clear cache"}
          </Button>
        </div>
      </Card>

      {user && (
        <Card className="flex flex-row items-center justify-between gap-3 rounded-[18px] border border-border p-5 ring-0">
          <div>
            <p className="text-sm font-bold">Session</p>
            <p className="text-xs text-muted-foreground">Sign out of Krikbuzz Live on this tab.</p>
          </div>
          <Button variant="outline" onClick={signOut} className="rounded-xl">
            <LogOut aria-hidden size={15} /> Log out
          </Button>
        </Card>
      )}
    </div>
  );
}
