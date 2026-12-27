"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, MailCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useController, useForm } from "react-hook-form";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import { authenticate, authError, loginSchema, signupSchema, type AuthMode } from "./auth";
import { useAccount } from "./session";

type Fields = z.infer<typeof loginSchema> & { name?: string; remember?: boolean };
const heading = "mt-[.5em] mb-[.22em] text-[clamp(28px,7.6vw,36px)] leading-[1.2] font-black tracking-[-.024em] wrap-anywhere min-[801px]:mt-[.7em] min-[801px]:text-[2.1em] min-[1051px]:text-[2.4em]";
const group = "flex-auto text-left leading-[1.35] tracking-[-.025em]";
const label = "mb-1.5 text-base leading-[1.35] font-[650] min-[801px]:mb-2";
const field = "h-12 rounded-[.56em] px-4 text-base tracking-[-.015em] placeholder:text-[#707889] focus-visible:border-primary focus-visible:ring-primary/15 md:text-base";
const errorText = "mt-1.5 block text-sm font-[550] text-destructive empty:hidden";
const submitButton = "mt-5 h-12 w-full rounded-xl text-lg font-[850] tracking-tight hover:bg-[#005738] min-[801px]:mt-8 min-[801px]:h-[51px] min-[801px]:text-xl short-desktop:mt-6";
const emailKey = "krikbuzz-login-email";

function rememberEmail(email?: string) {
  try {
    if (email) localStorage.setItem(emailKey, email);
    else localStorage.removeItem(emailKey);
  } catch { /* Private browsing can block storage. Login still works. */ }
}

export function AuthForm({ mode, matchId }: { mode: AuthMode; matchId?: string }) {
  const signup = mode === "signup";
  const destination = matchId ? "/matches/" + matchId : "/";
  const { user, signIn } = useAccount();
  const router = useRouter();
  const request = useRef<AbortController | null>(null);
  const [visible, setVisible] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { control, register, handleSubmit, setError, setValue, formState: { errors, isSubmitting } } =
    useForm<Fields>({ resolver: zodResolver(signup ? signupSchema : loginSchema) });
  const { field: { value: remember, onChange: setRemember } } =
    useController({ control, name: "remember", defaultValue: false });

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (signup) return;
    try {
      const email = localStorage.getItem(emailKey);
      if (email) {
        setValue("email", email);
        setValue("remember", true);
      }
    } catch { /* An empty login form works without storage. */ }
  }, [setValue, signup]);

  async function submit(fields: Fields) {
    const controller = new AbortController();
    request.current = controller;
    try {
      const session = await authenticate(mode, fields, controller.signal);
      if (controller.signal.aborted) return;
      if (!signup && remember) rememberEmail(fields.email);
      signIn(session);
      router.replace(destination);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (signup && error instanceof ApiError && error.status === 403) {
        setSentTo(fields.email);
        return;
      }
      setError("root", { message: authError(error) });
    }
  }

  if (sentTo) return (
    <div role="status" className="mt-6 flex flex-col items-center">
      <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
        <MailCheck className="size-7" aria-hidden />
      </div>
      <h1 className={heading + " mt-0!"}>Check your inbox</h1>
      <p className="mx-auto mt-2 max-w-[34ch] text-[.98em] leading-[1.55] text-balance text-[#434b5a]">
        Confirmation mail has been sent to{" "}
        <strong className="font-bold text-[#0a2027]">{sentTo}</strong>. Open your email and click the activation link to finish signing in.
      </p>
      <Button className={submitButton} asChild>
        <Link href={"/login" + (matchId ? "?match=" + matchId : "")}>Go to log in</Link>
      </Button>
      <Link href={destination} className="mt-4 text-sm font-bold text-primary underline underline-offset-[.2em]">
        Back to match centre
      </Link>
    </div>
  );

  if (user) return (
    <>
      <h1 className={heading}>Signed in as {user.name}</h1>
      <Button className={submitButton} asChild><Link href={destination}>Go to match centre</Link></Button>
    </>
  );

  return (
    <form className="flex flex-auto flex-col" onSubmit={event => handleSubmit(submit)(event)} noValidate>
      <h1 className={heading}>{signup ? "Create account" : "Welcome back"}</h1>
      <p className="mx-auto mb-[1.45em] flex-auto text-[.94em] leading-[1.35] tracking-[-.01em] text-balance text-[#434b5a] min-[801px]:mb-[2.05em] min-[801px]:text-[1.045em] short-desktop:mb-[1.5em]">
        {signup ? "Join Krikbuzz Live" : "Log in to your Krikbuzz Live account"} to follow matches, make predictions and join the community.
      </p>
      {signup && (
        <div className={group}>
          <Label className={label} htmlFor="name">Name</Label>
          <Input className={field} id="name" autoComplete="name" placeholder="Enter your name" required {...register("name")}
            aria-invalid={!!errors.name} aria-describedby="name-error" />
          <span className={errorText} id="name-error">{errors.name?.message}</span>
        </div>
      )}
      <div className={group + (signup ? " mt-4" : "")}>
        <Label className={label} htmlFor="email">Email address</Label>
        <Input className={field} id="email" type="email" autoComplete="email" placeholder="Enter your email address"
          required {...register("email")} aria-invalid={!!errors.email} aria-describedby="email-error" />
        <span className={errorText} id="email-error">{errors.email?.message}</span>
      </div>
      <div className={group + " mt-4"}>
        <Label className={label} htmlFor="password">Password</Label>
        <div className="relative">
          <Input className={field + " pr-12"} id="password" type={visible ? "text" : "password"} required {...register("password")}
            autoComplete={signup ? "new-password" : "current-password"}
            placeholder={signup ? "At least 8 characters" : "Enter your password"}
            aria-invalid={!!errors.password} aria-describedby="password-error" />
          <Button type="button" size="icon" variant="ghost" className="absolute top-1 right-1 size-10 text-[#586274] hover:text-primary"
            onClick={() => setVisible(!visible)} aria-label={visible ? "Hide password" : "Show password"}>
            {visible ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
          </Button>
        </div>
        <span className={errorText} id="password-error">{errors.password?.message}</span>
      </div>
      {!signup && (
        <div className="mt-3 flex flex-auto flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-[401px]:gap-3">
            <Checkbox id="remember" checked={remember}
              aria-describedby="remember-info" className="size-5 border-[#758091] min-[401px]:size-[22px]"
              onCheckedChange={checked => {
                setRemember(checked === true);
                if (!checked) rememberEmail();
              }} />
            <Label className="cursor-pointer tracking-tight min-[401px]:text-base" htmlFor="remember" title="Save my email address on this device">
              Remember me
            </Label>
          </div>
          <Link href="/forgot-password" className="ml-auto py-1 text-sm font-semibold tracking-tight text-primary underline-offset-4 hover:underline focus-visible:underline min-[401px]:text-base">
            Forgot password?
          </Link>
          <span id="remember-info" className="sr-only">Only your email address is saved on this device.</span>
        </div>
      )}
      {errors.root && <p role="alert" className={errorText}>{errors.root.message}</p>}
      <Button className={submitButton} type="submit" disabled={isSubmitting}>
        {isSubmitting ? "Please wait…" : signup ? "Create account" : "Log in"}
      </Button>
      <p className="mt-[1.25em] text-[.93em] leading-[1.4] tracking-[-.015em] text-[#384153] min-[801px]:mt-[1.6em] min-[801px]:text-base short-desktop:mt-[1.2em]">
        {signup ? "Already have an account?" : "New to Krikbuzz Live?"}{" "}
        <Link className="font-bold text-primary underline underline-offset-[.2em] max-[356px]:block"
          href={(signup ? "/login" : "/signup") + (matchId ? "?match=" + matchId : "")}>
          {signup ? "Log in" : "Create an account"}
        </Link>
      </p>
    </form>
  );
}
