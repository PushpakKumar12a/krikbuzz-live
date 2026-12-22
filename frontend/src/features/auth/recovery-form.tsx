"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import { authError, loginSchema, sendResetLink, signupSchema, updatePassword } from "./auth";

const expired = "This reset link is invalid or has expired. Request a new one.";

export function RecoveryForm({ reset }: { reset: boolean }) {
  const token = useRef<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (reset && window.location.hash) {
      const params = new URLSearchParams(window.location.hash.slice(1));
      window.history.replaceState(window.history.state, "", window.location.pathname);
      if (params.get("type") === "recovery") token.current = params.get("access_token");
    }
    return () => request.current?.abort();
  }, [reset]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const schema = reset ? signupSchema.shape.password : loginSchema.shape.email;
    const value = schema.safeParse(data.get("value"));
    if (!value.success) return setError(value.error.issues[0].message);
    if (reset && value.data !== data.get("confirm")) return setError("Passwords don’t match.");

    const controller = new AbortController();
    request.current = controller;
    setError("");
    setPending(true);
    try {
      if (reset) {
        if (!token.current) return setError(expired);
        await updatePassword(value.data, token.current, controller.signal);
        token.current = null;
      } else {
        await sendResetLink(value.data, controller.signal);
      }
      setDone(true);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) setError(expired);
      else if (reset && cause instanceof ApiError && cause.status === 422) setError("Choose a different password.");
      else if (!controller.signal.aborted) setError(authError(cause));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mt-8">
      <h1 className="text-3xl font-black tracking-tight sm:text-4xl">
        {done ? (reset ? "Password updated" : "Check your inbox") : (reset ? "Reset password" : "Forgot password?")}
      </h1>
      {done ? (
        <p role="status" className="mt-4 text-muted-foreground">
          {reset ? "You can now log in with your new password." : "If an account exists for that address, you’ll receive a password reset link."}
        </p>
      ) : (
        <form noValidate onSubmit={submit} className="mt-4 space-y-5 text-left">
          <p className="text-center text-balance text-muted-foreground">
            {reset ? "Choose a new password with at least 8 characters." : "Enter your account email to receive a password reset link."}
          </p>
          <div>
            <Label htmlFor="value" className="mb-2 text-base">{reset ? "New password" : "Email address"}</Label>
            <Input id="value" name="value" type={reset ? "password" : "email"}
              autoComplete={reset ? "new-password" : "email"} required className="h-12 px-4 md:text-base" />
          </div>
          {reset && (
            <div>
              <Label htmlFor="confirm" className="mb-2 text-base">Confirm password</Label>
              <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required className="h-12 px-4 md:text-base" />
            </div>
          )}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {error === expired ? (
            <Button asChild className="h-12 w-full"><Link href="/forgot-password">Request a new link</Link></Button>
          ) : (
            <Button type="submit" disabled={pending} className="h-12 w-full rounded-xl text-lg font-bold">
              {pending ? "Please wait…" : reset ? "Update password" : "Send reset link"}
            </Button>
          )}
        </form>
      )}
      <Link className="mt-6 inline-block font-bold text-primary underline underline-offset-4" href="/login">Back to login</Link>
    </div>
  );
}
