-- Add apply_url to jobs for admin-posted jobs with external application forms
ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS apply_url text;
