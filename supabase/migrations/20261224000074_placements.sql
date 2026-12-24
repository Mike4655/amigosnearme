-- Sub-contractor staff requests and the workers put forward for them. Admin only.
create table if not exists public.staff_requests (
  id uuid primary key default gen_random_uuid(),
  company_name text not null,
  contact_name text, contact_phone text, contact_email text,
  trade text, headcount int, pay text, housing text, state text, city text,
  start_date date,
  fee_amount numeric(10,2),
  form_url text,
  agreement_signed boolean not null default false,
  status text not null default 'open' check (status in ('open','filled','closed')),
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.placements (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.staff_requests(id) on delete cascade,
  phone text not null,
  worker_name text not null default '',
  source text not null default 'manual' check (source in ('lead','member','manual')),
  share_ok boolean not null default false,   -- agreed that their details may be given to companies
  stage text not null default 'candidate'
    check (stage in ('candidate','applied','sent','interview','started','invoiced','paid','rejected')),
  start_date date,
  fee numeric(10,2),
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (request_id, phone)
);

alter table public.staff_requests enable row level security;
alter table public.placements enable row level security;

create policy "staff_requests_admin_all" on public.staff_requests
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "placements_admin_all" on public.placements
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

revoke all on public.staff_requests from anon;
revoke all on public.placements from anon;
