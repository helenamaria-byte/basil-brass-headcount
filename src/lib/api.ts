import "server-only";
import { NextResponse } from "next/server";
import { SetupError } from "./runtime";

export function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(data, { status, headers: { "cache-control": "no-store", ...headers } });
}

export function errorJson(status: number, error: string, extra: Record<string, unknown> = {}) {
  return json({ ok: false, status: "error", error, ...extra }, status);
}

/** Every route answers in JSON, even when something unexpected breaks. */
export function handler<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e) {
      if (e instanceof SetupError) return errorJson(503, e.message);
      console.error(e);
      return errorJson(500, "Something went wrong on our side. The desk is still running; please try again.", {
        detail: e instanceof Error ? e.message.slice(0, 300) : String(e).slice(0, 300),
      });
    }
  };
}

export function authorizedCron(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const h = req.headers.get("x-cron-secret") ?? (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (h.length !== secret.length) return false;
  let diff = 0;
  for (let i = 0; i < h.length; i++) diff |= h.charCodeAt(i) ^ secret.charCodeAt(i);
  return diff === 0;
}
