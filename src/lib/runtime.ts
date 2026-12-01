import "server-only";
import { waitUntil } from "@vercel/functions";
import { makeClassifier } from "./classify";
import { tick, type Deps, type TickSummary } from "./engine";
import { GmailInbox, GmailMailer } from "./mail/gmail";
import type { Mailer } from "./mail/types";
import { SupabaseStore } from "./store/supabase";
import type { Store } from "./store/types";

export class SetupError extends Error {}

export function setupStatus() {
  return {
    db: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
    mail: Boolean(process.env.GMAIL_ADDRESS && process.env.GMAIL_APP_PASSWORD),
    llm: Boolean(process.env.GEMINI_API_KEY),
  };
}

let store: Store | null = null;
export function getStore(): Store {
  if (store) return store;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new SetupError("The database is not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).");
  store = new SupabaseStore(url, key);
  return store;
}

class NoMailer implements Mailer {
  async send(): Promise<{ messageId: string }> {
    throw new Error("Email is not configured (GMAIL_ADDRESS / GMAIL_APP_PASSWORD).");
  }
}

/** Fresh mail connections per invocation (serverless functions don't keep sockets between requests). */
export function makeDeps(): Deps {
  const user = (process.env.GMAIL_ADDRESS ?? "").trim().toLowerCase();
  const pass = (process.env.GMAIL_APP_PASSWORD ?? "").replace(/\s+/g, "");
  const mailOk = Boolean(user && pass);
  return {
    store: getStore(),
    mailer: mailOk ? new GmailMailer(user, pass, process.env.MAIL_FROM_NAME || "Basil & Brass RSVP Desk") : new NoMailer(),
    inbox: mailOk ? new GmailInbox(user, pass) : null,
    classifier: makeClassifier(),
    now: () => new Date(),
    deskAddress: user,
  };
}

export async function runTick(opts: { lazy?: boolean; minIntervalSec?: number } = {}): Promise<TickSummary> {
  const deps = makeDeps();
  try {
    return await tick(deps, opts);
  } finally {
    await deps.mailer.close?.().catch(() => {});
  }
}

/**
 * Lazy tick: every page view / API read nudges the scheduler without blocking the response.
 * Skipped if a tick ran in the last few seconds, so polling pages don't hammer Gmail.
 */
export function kickTick(opts: { lazy?: boolean; retryIfBusy?: boolean; minIntervalSec?: number } = { lazy: true }) {
  if (!setupStatus().db) return;
  const p = (async () => {
    for (let attempt = 0; attempt < (opts.retryIfBusy ? 4 : 1); attempt++) {
      const r = await runTick({ lazy: opts.lazy, minIntervalSec: opts.minIntervalSec });
      if (!r.skipped || !opts.retryIfBusy) return;
      await new Promise((res) => setTimeout(res, 4000));
    }
  })().catch((e) => console.error("background tick failed", e));
  try {
    waitUntil(p);
  } catch {
    // not on Vercel (local dev): the promise just runs
  }
}

/**
 * The demo drives itself: one continuous background run that ticks about once a second on open Gmail
 * connections, instead of waiting for page polls or the minute scheduler. Stops when the event closes
 * (or after ~56 s, leaving the normal scheduler to finish anything left).
 */
export async function runDemoLoop(runId: string): Promise<void> {
  const deps = makeDeps();
  deps.keepInbox = true;
  const t0 = Date.now();
  try {
    while (Date.now() - t0 < 56_000) {
      const r = await tick(deps, { lazy: false });
      const run = await deps.store.getRun(runId);
      if (!run || run.status === "closed" || run.status === "superseded") break;
      await new Promise((res) => setTimeout(res, r.skipped ? 600 : 400));
    }
  } catch (e) {
    console.error("demo loop failed", e);
  } finally {
    await deps.inbox?.close().catch(() => {});
    await deps.mailer.close?.().catch(() => {});
  }
}

export function commitSha(): string {
  return (process.env.BUILD_COMMIT_SHA || process.env.COMMIT_SHA || process.env.VERCEL_GIT_COMMIT_SHA || "local").slice(0, 40);
}
