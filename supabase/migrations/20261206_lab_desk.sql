-- Laboratory Desk: triage state, ward sample marker, walk-in flag, and the lab test availability table.
-- Run once in the Supabase SQL editor (safe to re-run).

-- 1) per-patient lab fields
alter table public.patients add column if not exists lab_triage jsonb not null default '{}'::jsonb; -- { "<test>": { status: accepted|rejected, reason, by, at } }
alter table public.patients add column if not exists lab_sample jsonb;                              -- { collected: true, at: ISO, by: "<ward nurse>" } (set by the ward nurse)
alter table public.patients add column if not exists lab_walk_in boolean not null default false;

-- 2) lab_orders: let accept / reject / completed show on the dashboard feed
alter table public.lab_orders add column if not exists status text;
alter table public.lab_orders add column if not exists reject_reason text;

-- 3) test availability (one row per hospital + test; no row = Available)
create table if not exists public.lab_tests (
  hospital_id text not null,
  test_name   text not null,
  category    text,
  available   boolean not null default true,
  updated_by  text,
  updated_at  timestamptz not null default now(),
  primary key (hospital_id, test_name)
);

alter table public.lab_tests enable row level security;
-- Same trust model as the other app tables (anon key + app-level roles). Tighten if you use per-hospital JWT claims.
drop policy if exists "lab_tests_all" on public.lab_tests;
create policy "lab_tests_all" on public.lab_tests for all using (true) with check (true);
