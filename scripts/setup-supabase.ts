/**
 * One-shot database setup through the Supabase Management API (no dashboard clicks):
 *   1. applies supabase/migrations/*.sql
 *   2. enables pg_cron + pg_net and schedules POST {APP_URL}/api/tick every minute with x-cron-secret
 *   3. shows the last few cron runs
 *
 *   SUPABASE_ACCESS_TOKEN=sbp_... SUPABASE_REF=abcd... APP_URL=https://... CRON_SECRET=... npx tsx scripts/setup-supabase.ts
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const need = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} is not set`);
  return v;
};

async function sql(ref: string, token: string, query: string) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ query }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`SQL failed (${res.status}): ${text.slice(0, 500)}`);
  return text ? JSON.parse(text) : null;
}

const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;

async function main() {
  const token = need("SUPABASE_ACCESS_TOKEN");
  const ref = need("SUPABASE_REF");
  const appUrl = need("APP_URL").replace(/\/$/, "");
  const cronSecret = need("CRON_SECRET");
  const dir = path.join(import.meta.dirname, "../supabase/migrations");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    await sql(ref, token, readFileSync(path.join(dir, f), "utf8"));
    console.log(`applied ${f}`);
  }
  await sql(ref, token, "create extension if not exists pg_cron; create extension if not exists pg_net;");
  console.log("pg_cron + pg_net enabled");
  const body = `select net.http_post(url := ${lit(`${appUrl}/api/tick`)}, headers := jsonb_build_object('x-cron-secret', ${lit(cronSecret)}, 'content-type', 'application/json'), body := '{}'::jsonb, timeout_milliseconds := 60000);`;
  await sql(ref, token, `select cron.unschedule(jobid) from cron.job where jobname = 'bb-tick';`);
  await sql(ref, token, `select cron.schedule('bb-tick', '* * * * *', ${lit(body)});`);
  // keep pg_net's response table small
  await sql(ref, token, `select cron.unschedule(jobid) from cron.job where jobname = 'bb-net-cleanup';`);
  await sql(ref, token, `select cron.schedule('bb-net-cleanup', '17 * * * *', ${lit("delete from net._http_response where created < now() - interval '6 hours';")});`);
  const jobs = await sql(ref, token, "select jobid, jobname, schedule, active from cron.job order by jobid;");
  console.log("cron jobs:", JSON.stringify(jobs));
  const runs = await sql(ref, token, "select status, start_time from cron.job_run_details order by start_time desc limit 5;");
  console.log("recent cron runs:", JSON.stringify(runs));
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
