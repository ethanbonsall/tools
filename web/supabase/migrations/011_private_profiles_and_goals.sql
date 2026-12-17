-- Restrict access without changing records or disabling email/password login.
drop function if exists public.email_for_login(text);
alter table public.users enable row level security;
drop policy if exists "Enable read access for all users" on public.users;
revoke all on public.users from public, anon;
create policy profile_select_self on public.users for select to authenticated
  using ((select auth.uid()) = user_id);
create policy profile_update_self on public.users for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

do $$
begin
  if to_regclass('public.goals') is not null then
    alter table public.goals enable row level security;
    drop policy if exists "Enable read access for all users" on public.goals;
    revoke all on public.goals from public, anon;
    create policy goal_select_self on public.goals for select to authenticated
      using ((select auth.uid()) = user_id);
  end if;
end $$;
