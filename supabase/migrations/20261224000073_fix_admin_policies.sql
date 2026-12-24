-- user_metadata is editable by the user, so it must not grant admin access.
alter policy "ep_admin_all" on public.employer_profiles
  to authenticated using (public.is_admin()) with check (public.is_admin());
alter policy "tx_admin_select" on public.credit_transactions
  to authenticated using (public.is_admin());
