-- Worker rows in businesses are readable only by their owner and the admin.
-- Everyone else reads public.worker_public. Restrictive policies narrow the existing ones.
-- Rollback: drop policy "worker_rows_private_anon" / "worker_rows_private_auth" on public.businesses;
drop policy if exists "worker_rows_private_anon" on public.businesses;
create policy "worker_rows_private_anon" on public.businesses
  as restrictive for select to anon
  using (is_worker is not true);

drop policy if exists "worker_rows_private_auth" on public.businesses;
create policy "worker_rows_private_auth" on public.businesses
  as restrictive for select to authenticated
  using (is_worker is not true or owner_id = auth.uid() or public.is_admin());
