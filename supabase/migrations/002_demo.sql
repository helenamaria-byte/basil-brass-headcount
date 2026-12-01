-- Sample event: scripted guest replies that the scheduler feeds through the real reply pipeline.
create table if not exists demo_replies (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references runs(id) on delete cascade,
  guest_id text not null,
  body text not null,
  due_at timestamptz not null,
  done_at timestamptz
);
create index if not exists demo_replies_due_idx on demo_replies (due_at) where done_at is null;
alter table demo_replies enable row level security;
