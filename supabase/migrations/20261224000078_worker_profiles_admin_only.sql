-- Worker profiles are no longer public. The admin and the worker read the
-- businesses row (row level security); nobody reads the public view any more.
-- To publish profiles again: grant select on public.worker_public to anon, authenticated;
revoke select on public.worker_public from anon, authenticated;
