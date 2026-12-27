import { z } from "zod";
import { api, ApiError } from "@/lib/api";

export const loginSchema = z.object({
  email: z.string().trim().pipe(z.email("Enter a valid email address.")),
  password: z.string().min(1, "Enter your password.").max(1024),
});

export const signupSchema = loginSchema.extend({
  name: z.string().trim().min(1, "Enter your name.")
    .refine(name => [...name].length <= 80 && !/[\p{C}\p{Zl}\p{Zp}]/u.test(name),
      "Use up to 80 printable characters."),
  password: z.string()
    .refine(value => [...value].length >= 8, "Use at least 8 characters.")
    .refine(value => new TextEncoder().encode(value).length <= 72,
      "Use a shorter password (maximum 72 bytes)."),
});

const profile = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role: z.enum(["fan", "admin"]),
});
const session = z.object({ token: z.string().min(1), user: profile });
export type Session = z.infer<typeof session>;
export type AuthMode = "login" | "signup";

export function authenticate(mode: AuthMode, body: z.infer<typeof loginSchema>, signal: AbortSignal) {
  return api("auth/" + mode, session, { body, signal });
}

export function readProfile(token: string, signal: AbortSignal) {
  return api("auth/me", profile, { token, signal });
}

export function restoreSession(signal: AbortSignal) {
  return api("auth/refresh", session, { method: "POST", signal });
}

export function confirmEmailSession(
  token: string,
  signal: AbortSignal,
  refreshToken?: string | null,
  expiresIn?: number,
) {
  return api("auth/confirm-session", session, {
    method: "POST",
    token,
    signal,
    body: {
      ...(refreshToken ? { refresh_token: refreshToken } : {}),
      ...(expiresIn && expiresIn > 0 && expiresIn <= 86400 ? { expires_in: expiresIn } : {}),
    },
  });
}

const logoutStatus = z.object({ status: z.literal("ok") });

export function logoutSession() {
  return api("auth/logout", logoutStatus, { method: "POST" }).catch(() => undefined);
}

const recoveryStatus = z.object({ status: z.literal("ok") });

export function sendResetLink(email: string, signal: AbortSignal) {
  return api("auth/forgot-password", recoveryStatus, { body: { email }, signal });
}

const emailChangeStatus = z.object({ status: z.literal("ok"), pending_email: z.string() });

export function updatePassword(password: string, token: string, signal: AbortSignal) {
  return api("auth/reset-password", recoveryStatus, { body: { password }, token, signal });
}

export function changeEmail(email: string, token: string, signal: AbortSignal) {
  return api("auth/change-email", emailChangeStatus, { body: { email }, token, signal });
}

export function updateDisplayName(name: string, token: string, signal: AbortSignal) {
  return api("auth/update-profile", profile, { body: { name }, token, signal });
}

export function authError(error: unknown) {
  if (error instanceof ApiError) {
    switch (error.status) {
      case 401: return "Email or password is incorrect.";
      case 403: return "Check your inbox to confirm your email before logging in.";
      case 409: return "An account already exists for this email. Try logging in.";
      case 422: return "Check your details and try again.";
      case 429: return "Too many attempts. Wait a minute and try again.";
    }
  }
  return "Couldn’t reach the account service. Please try again.";
}
