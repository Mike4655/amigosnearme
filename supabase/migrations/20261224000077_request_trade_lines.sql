-- One website request can hold several trades. Each trade is its own staff_requests row
-- (own headcount, pay, housing, allowance, fees, candidates); group_id ties them together.
alter table public.staff_requests add column if not exists group_id uuid not null default gen_random_uuid();

create or replace function public.submit_staff_request(r jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_company text := left(trim(r->>'company_name'), 120);
  v_contact text := left(trim(r->>'contact_name'), 80);
  v_phone   text := left(trim(r->>'contact_phone'), 30);
  v_lines   jsonb := coalesce(r->'lines', jsonb_build_array(r));
  v_group   uuid := gen_random_uuid();
  l         jsonb;
begin
  if coalesce(v_company,'') = '' or coalesce(v_contact,'') = '' or coalesce(v_phone,'') = '' then
    raise exception 'missing required fields';
  end if;
  if jsonb_typeof(v_lines) <> 'array' or jsonb_array_length(v_lines) not between 1 and 10 then
    raise exception 'between 1 and 10 trades';
  end if;
  -- simple flood protection (counted per request, not per trade)
  if (select count(distinct group_id) from public.staff_requests where status = 'new' and created_at > now() - interval '1 hour') >= 20
     or (select count(distinct group_id) from public.staff_requests where contact_phone = v_phone and created_at > now() - interval '1 day') >= 3 then
    raise exception 'too many requests';
  end if;
  for l in select * from jsonb_array_elements(v_lines) loop
    if coalesce(l->>'trade','') = '' then raise exception 'missing trade'; end if;
    insert into public.staff_requests
      (group_id, company_name, contact_name, contact_phone, contact_email, trade, headcount, pay_rate,
       housing_provided, daily_allowance, state, city, start_date, end_date, notes, status)
    values
      (v_group, v_company, v_contact, v_phone, left(r->>'contact_email', 120), left(l->>'trade', 40),
       least(greatest((l->>'headcount')::int, 1), 999), (l->>'pay_rate')::numeric, (l->>'housing_provided')::boolean,
       (l->>'daily_allowance')::numeric, left(r->>'state', 2), left(r->>'city', 80),
       (r->>'start_date')::date, (r->>'end_date')::date, left(r->>'notes', 1000), 'new');
  end loop;
end $$;
