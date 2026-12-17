create table public.workspace_entries (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  section text not null check (section in ('calendar','ideas','career','games')),
  title text not null check (char_length(btrim(title)) between 1 and 180),
  details text not null default '' check (char_length(details) <= 30000),
  day date,
  starts_at time,
  stage text check (stage in ('Saved','Applied','Interview','Offer','Closed')),
  created_at timestamptz not null default now(),
  check (section not in ('calendar','games') or day is not null),
  check (section <> 'calendar' or starts_at is not null),
  check (section <> 'career' or stage is not null)
);
alter table public.workspace_entries enable row level security;
revoke all on public.workspace_entries from public, anon, authenticated;
grant select, insert, update, delete on public.workspace_entries to authenticated;
create policy own_workspace_entries on public.workspace_entries for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create index workspace_owner_section_day on public.workspace_entries(user_id,section,day,starts_at);
create unique index workspace_daily_check on public.workspace_entries(user_id,day,title)
  where section='games';
