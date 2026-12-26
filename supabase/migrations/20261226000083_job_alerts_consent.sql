-- Optional consent to receive future job alerts (SMS, WhatsApp, email), separate from the Terms.
-- The times are set by the database, so the browser cannot choose or erase them.
-- Rollback: drop trigger stamp_job_alerts_consent on public.businesses; drop function public.stamp_job_alerts_consent();
--           then drop the four job_alerts* columns.
alter table public.businesses
  add column if not exists job_alerts_consent boolean not null default false,
  add column if not exists job_alerts_consent_at timestamptz,            -- last time consent was given
  add column if not exists job_alerts_withdrawn_at timestamptz,  -- set when it was taken back
  add column if not exists job_alerts_consent_version text;              -- which wording was agreed to

create or replace function public.stamp_job_alerts_consent()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.job_alerts_consent_at := case when new.job_alerts_consent then now() end;
    new.job_alerts_withdrawn_at := null;
  elsif new.job_alerts_consent is distinct from old.job_alerts_consent then
    if new.job_alerts_consent then
      new.job_alerts_consent_at := now();
      new.job_alerts_withdrawn_at := null;
    else
      new.job_alerts_consent_at := old.job_alerts_consent_at;
      new.job_alerts_withdrawn_at := now();
    end if;
  else
    new.job_alerts_consent_at := old.job_alerts_consent_at;
    new.job_alerts_withdrawn_at := old.job_alerts_withdrawn_at;
  end if;
  return new;
end $$;

drop trigger if exists stamp_job_alerts_consent on public.businesses;
create trigger stamp_job_alerts_consent
  before insert or update on public.businesses
  for each row execute function public.stamp_job_alerts_consent();
