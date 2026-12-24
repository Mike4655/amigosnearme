-- Companies ask for workers without an account. Visitors can only call this function;
-- they cannot read or change the table.
alter table public.staff_requests drop constraint if exists staff_requests_status_check;
alter table public.staff_requests add constraint staff_requests_status_check
  check (status in ('new','open','filled','closed'));

create or replace function public.submit_staff_request(r jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_company text := left(trim(r->>'company_name'), 120);
  v_contact text := left(trim(r->>'contact_name'), 80);
  v_phone   text := left(trim(r->>'contact_phone'), 30);
begin
  if coalesce(v_company,'') = '' or coalesce(v_contact,'') = '' or coalesce(v_phone,'') = '' then
    raise exception 'missing required fields';
  end if;
  -- simple flood protection
  if (select count(*) from public.staff_requests where status = 'new' and created_at > now() - interval '1 hour') >= 20
     or (select count(*) from public.staff_requests where contact_phone = v_phone and created_at > now() - interval '1 day') >= 3 then
    raise exception 'too many requests';
  end if;
  insert into public.staff_requests
    (company_name, contact_name, contact_phone, contact_email, trade, headcount, pay_rate, housing_provided,
     daily_allowance, state, city, start_date, end_date, notes, status)
  values
    (v_company, v_contact, v_phone, left(r->>'contact_email', 120), left(r->>'trade', 40),
     least(greatest((r->>'headcount')::int, 1), 999), (r->>'pay_rate')::numeric, (r->>'housing_provided')::boolean,
     (r->>'daily_allowance')::numeric, left(r->>'state', 2), left(r->>'city', 80),
     (r->>'start_date')::date, (r->>'end_date')::date, left(r->>'notes', 1000), 'new');
end $$;
revoke all on function public.submit_staff_request(jsonb) from public;
grant execute on function public.submit_staff_request(jsonb) to anon, authenticated;

-- Employer self-posting is turned off (their job ads showed the company's own contact).
-- Rollback: drop policy "jobs_admin_only_insert" / "jobs_admin_only_update" on public.jobs;
create policy "jobs_admin_only_insert" on public.jobs
  as restrictive for insert to authenticated with check (public.is_admin());
create policy "jobs_admin_only_update" on public.jobs
  as restrictive for update to authenticated using (public.is_admin());
