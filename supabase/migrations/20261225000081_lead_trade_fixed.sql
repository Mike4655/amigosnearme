-- Trade chosen by the admin; CSV uploads never write it.
alter table public.worker_leads add column if not exists trade_fixed text;
