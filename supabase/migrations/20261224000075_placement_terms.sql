alter table public.staff_requests
  add column if not exists pay_rate numeric(8,2),          -- $ per hour
  add column if not exists housing_provided boolean,
  add column if not exists daily_allowance numeric(8,2),   -- $ per day
  add column if not exists end_date date,
  add column if not exists fee_helper numeric(10,2),
  add column if not exists fee_expert numeric(10,2);

alter table public.placements
  add column if not exists level text check (level in ('helper','expert'));
