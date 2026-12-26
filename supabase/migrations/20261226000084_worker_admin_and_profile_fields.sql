-- Admin-only status and notes per person (matched by phone), and four optional worker questions.
-- Status and notes must not sit on public.businesses: a worker can read their own row.
-- Rollback: drop table public.worker_admin; then drop the four businesses columns.
create table if not exists public.worker_admin (
  phone             text primary key,                -- normalized (+1XXXXXXXXXX), same key as worker_leads
  status            text not null default 'new' check (status in ('new','contacted','qualified','rejected')),
  notes             text not null default '',
  alerts_stopped_at timestamptz,                     -- admin stopped job alerts (e.g. after a STOP reply)
  created_at        timestamptz not null default now()
);

alter table public.worker_admin enable row level security;

drop policy if exists "worker_admin_admin_all" on public.worker_admin;
create policy "worker_admin_admin_all" on public.worker_admin
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

revoke all on public.worker_admin from anon;
grant select, insert, update, delete on public.worker_admin to authenticated;

alter table public.businesses
  add column if not exists english_level  text,
  add column if not exists own_tools      text,
  add column if not exists certifications text,
  add column if not exists available_from text;
