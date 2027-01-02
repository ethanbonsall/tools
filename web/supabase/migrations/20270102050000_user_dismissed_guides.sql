-- Persist dismissed onboarding/page guides on the user profile so dismissals
-- sync across all devices without relying on browser localStorage.
alter table public.users
  add column if not exists dismissed_guides text[] not null default '{}'::text[];

grant select (dismissed_guides),
      insert (dismissed_guides),
      update (dismissed_guides)
  on public.users to authenticated;
