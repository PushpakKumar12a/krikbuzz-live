import type { ZodType } from "zod";

const base = (process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(public status: number) {
    super("Request failed (" + status + ")");
  }
}

interface RequestOptions {
  signal?: AbortSignal;
  token?: string;
  body?: object;
}

export async function api<T>(
  path: string,
  schema: ZodType<T>,
  { signal, token, body }: RequestOptions = {},
): Promise<T> {
  const timeout = AbortSignal.timeout(15000);
  const response = await fetch(base + "/api/" + path, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
    headers: {
      ...(body && { "Content-Type": "application/json" }),
      ...(token && { Authorization: "Bearer " + token }),
    },
    body: body && JSON.stringify(body),
  });
  if (!response.ok) throw new ApiError(response.status);
  return schema.parse(await response.json());
}
