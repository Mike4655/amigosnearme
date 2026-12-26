-- A worker who deletes their account is really deleted: login, profile and (same email) form record.
-- Kept: placements that became a job (fee records) and the phone number marked "alerts stopped".
-- Rollback: drop function public.delete_my_worker_account(); drop function public.purge_worker_account(uuid);
create or replace function public.purge_worker_account(p_uid uuid)
returns boolean            -- true when the login was removed too
language plpgsql security definer set search_path = ''
as $$
declare
  v_ids uuid[];
  v_email text;
  v_phone text;
  v_note text;
begin
  select array_agg(id) into v_ids from public.businesses where owner_id = p_uid and is_worker;
  if v_ids is null then raise exception 'No worker account'; end if;
  select lower(coalesce(email, '')) into v_email from auth.users where id = p_uid;

  for v_phone in
    select distinct case when length(d) = 10 then '+1' || d when length(d) >= 8 then '+' || d end
    from (select regexp_replace(coalesce(whatsapp_phone, ''), '\D', '', 'g') as d
          from public.businesses where id = any(v_ids)) x
  loop
    continue when v_phone is null;
    -- phone numbers are not verified: if another account uses this one, leave what is tied to the number
    continue when exists (select 1 from public.businesses b where b.is_worker and b.owner_id is distinct from p_uid
      and right(regexp_replace(coalesce(b.whatsapp_phone, ''), '\D', '', 'g'), 10) = right(v_phone, 10));

    delete from public.worker_leads
      where phone = v_phone and v_email <> '' and lower(trim(coalesce(email, ''))) = v_email;
    v_note := '';
    if exists (select 1 from public.worker_leads where phone = v_phone) then
      v_note := 'Account deleted ' || current_date || '. The form record has a different email: if it is the same person, delete it.';
    end if;

    -- candidate entries that never became a job
    delete from public.placements p
      where p.phone = v_phone and p.stage not in ('started', 'invoiced', 'paid')
        and (p.source = 'member' or not exists (select 1 from public.worker_leads l where l.phone = v_phone));

    -- keeps a later CSV upload from switching job alerts back on
    insert into public.worker_admin (phone, notes, alerts_stopped_at) values (v_phone, v_note, now())
      on conflict (phone) do update set status = 'new', notes = excluded.notes, alerts_stopped_at = excluded.alerts_stopped_at;
  end loop;

  delete from public.businesses where id = any(v_ids);

  -- the same login may also be a business, customer or employer: then it stays
  if exists (select 1 from public.businesses where owner_id = p_uid)
     or exists (select 1 from public.customer_profiles where id = p_uid)
     or exists (select 1 from public.employer_profiles where owner_id = p_uid)
     or exists (select 1 from public.jobs where posted_by = p_uid) then
    return false;
  end if;
  delete from auth.users where id = p_uid;
  return true;
end;
$$;

revoke all on function public.purge_worker_account(uuid) from public, anon, authenticated;

create or replace function public.delete_my_worker_account()
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if public.is_admin() then raise exception 'The admin account cannot be deleted here'; end if;
  return public.purge_worker_account(auth.uid());
end;
$$;

revoke all on function public.delete_my_worker_account() from public, anon;
grant execute on function public.delete_my_worker_account() to authenticated;
