-- Public worker data without contact details or other private columns.
-- The view runs with its owner's rights, so it must be read-only for site visitors.
create or replace view public.worker_public as
  select id, business_name, trade_name, service_area, description, description_es, description_en,
         categories, category_other, staffing_types, staffing_type_other, staffing_availability,
         languages, payment_methods, hours, photos, verified, verified_badge, priority_score, plan,
         is_worker, account_status, profile_visible, created_at, desired_pay, driver_license,
         transportation, experience, business_type, insured, preferred_lang
  from public.businesses
  where is_worker is true and account_status = 'active' and profile_visible is not false;

revoke all on public.worker_public from public, anon, authenticated;
grant select on public.worker_public to anon, authenticated;
