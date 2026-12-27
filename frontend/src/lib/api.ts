import type { ZodType } from "zod";

const base = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(public status: number, public retryAfter?: number, public detail?: string) {
    super("Request failed (" + status + ")");
  }
}

interface RequestOptions {
  method?: "GET" | "POST";
  signal?: AbortSignal;
  token?: string;
  body?: object;
}

export async function api<T>(
  path: string,
  schema: ZodType<T>,
  { method, signal, token, body }: RequestOptions = {},
): Promise<T> {
  const timeout = AbortSignal.timeout(15000);
  const response = await fetch(base + "/api/" + path, {
    method: method ?? (body ? "POST" : "GET"),
    cache: "no-store",
    signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
    headers: {
      ...(body && { "Content-Type": "application/json" }),
      ...(token && { Authorization: "Bearer " + token }),
    },
    body: body && JSON.stringify(body),
  });
  if (!response.ok) {
    const retry = Number(response.headers.get("Retry-After"));
    const error = response.status === 409 ? await response.json().catch(() => null) : null;
    throw new ApiError(response.status, Number.isInteger(retry) && retry > 0 ? retry : undefined,
      typeof error?.detail === "string" ? error.detail : undefined);
  }
  return schema.parse(await response.json());
}
