-- Google Form applicants uploaded by the admin (CSV). Admin-only: no anon or regular-user access.
CREATE TABLE IF NOT EXISTS public.worker_leads (
  phone            text PRIMARY KEY,          -- normalized WhatsApp number (+1XXXXXXXXXX)
  full_name        text,
  email            text,
  state            text,
  pref_lang        text,
  main_trade       text,
  main_trade_key   text,
  other_trade      text,
  other_trade_key  text,
  years            text,
  history          text,
  certs            text,
  english          text,
  transport        text,
  tools            text,
  crew_leader      text,
  crew_size        text,
  pay              text,
  start_when       text,
  work_auth        text,
  ref_name         text,
  ref_phone        text,
  consent_msg      boolean NOT NULL DEFAULT false,
  consent_share    boolean NOT NULL DEFAULT false,
  submitted_at     text,
  status           text NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','qualified','rejected')),
  notes            text NOT NULL DEFAULT '',
  created_at       timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.worker_leads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "worker_leads_admin_all" ON public.worker_leads;
CREATE POLICY "worker_leads_admin_all" ON public.worker_leads
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

REVOKE ALL ON public.worker_leads FROM anon;
