-- Basil & Brass Headcount Desk schema. Idempotent: safe to run more than once.

create extension if not exists pgcrypto;

create table if not exists runs (
  id uuid primary key default gen_random_uuid(),
  event_id text not null,
  event_name text,
  capacity integer,
  host_email text,
  gap_min double precision,
  window_min double precision,
  started_at timestamptz,
  closes_at timestamptz,
  status text not null check (status in ('active','closing','closed','superseded','rejected')),
  closed_at timestamptz,
  report_text text,
  errors jsonb,
  warnings jsonb,
  file_name text,
  created_at timestamptz not null default now()
);
create index if not exists runs_status_idx on runs (status);
create index if not exists runs_event_idx on runs (event_id);
create index if not exists runs_created_idx on runs (created_at desc);

create table if not exists guests (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references runs(id) on delete cascade,
  guest_id text not null,
  name text not null default '',
  email text not null,
  vip boolean not null default false,
  row_order integer not null,
  state text not null default 'pending' check (state in ('pending','clarifying','yes','no','unclear_final')),
  intent text,
  plus_ones integer not null default 0,
  dietary jsonb not null default '[]'::jsonb,
  do_not_contact boolean not null default false,
  no_more_email boolean not null default false,
  undeliverable boolean not null default false,
  bounced boolean not null default false,
  first_reply_at timestamptz,
  last_reply_at timestamptz,
  last_reply_text text,
  clarify_sent_at timestamptz,
  clear_yes_at timestamptz,
  reminders_sent integer not null default 0,
  invited_at timestamptz,
  last_reminder_at timestamptz,
  desk_replies integer not null default 0,
  final_status text check (final_status in ('ATTENDING','DECLINED','WAITLISTED','NO_REPLY')),
  final_seats integer,
  unique (run_id, guest_id)
);
create index if not exists guests_email_idx on guests (email);
create index if not exists guests_run_idx on guests (run_id, row_order);

create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references runs(id) on delete cascade,
  guest_id text,
  direction text not null check (direction in ('out','in')),
  kind text not null,
  dedupe_key text,
  to_email text,
  from_email text,
  subject text not null default '',
  smtp_message_id text,
  in_reply_to text,
  body_text text not null default '',
  parsed jsonb,
  status text not null default 'pending',
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  -- one-shot emails (invite, reminder1/2, clarify, confirm, waitlist, escalation, final...) can never be sent twice
  unique (run_id, dedupe_key)
);
create index if not exists messages_run_idx on messages (run_id, created_at);
create index if not exists messages_smtp_idx on messages (smtp_message_id);
create index if not exists messages_created_idx on messages (created_at desc);

create table if not exists inbound_seen (
  message_id text primary key,
  processed_at timestamptz not null default now()
);

create table if not exists tick_lock (
  id integer primary key check (id = 1),
  locked_until timestamptz,
  token text,
  last_tick_at timestamptz
);
insert into tick_lock (id) values (1) on conflict (id) do nothing;

create table if not exists event_log (
  id bigserial primary key,
  run_id uuid references runs(id) on delete cascade,
  at timestamptz not null default now(),
  type text not null,
  detail text not null default '',
  guest_id text
);
create index if not exists event_log_run_idx on event_log (run_id, at desc);
create index if not exists event_log_at_idx on event_log (at desc);

-- Only the server (service role) touches these tables. RLS with no policies blocks anon/authenticated keys.
alter table runs enable row level security;
alter table guests enable row level security;
alter table messages enable row level security;
alter table inbound_seen enable row level security;
alter table tick_lock enable row level security;
alter table event_log enable row level security;

create or replace function bb_try_lock(lease_sec integer, min_interval_sec integer default 0)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  t text := gen_random_uuid()::text;
begin
  update tick_lock
     set locked_until = now() + make_interval(secs => lease_sec),
         token = t,
         last_tick_at = now()
   where id = 1
     and (locked_until is null or locked_until < now())
     and (min_interval_sec <= 0 or last_tick_at is null or last_tick_at < now() - make_interval(secs => min_interval_sec));
  if found then
    return t;
  end if;
  return null;
end
$$;

create or replace function bb_release_lock(tok text)
returns void
language sql
security definer
set search_path = public
as $$
  update tick_lock set locked_until = now() where id = 1 and token = tok;
$$;

revoke all on function bb_try_lock(integer, integer) from public, anon, authenticated;
revoke all on function bb_release_lock(text) from public, anon, authenticated;
grant execute on function bb_try_lock(integer, integer) to service_role;
grant execute on function bb_release_lock(text) to service_role;
