-- Who invited a worker (asked at signup). Empty means "Nobody" or registered before the question.
alter table public.businesses
  add column if not exists referrer_name  text,
  add column if not exists referrer_phone text;
