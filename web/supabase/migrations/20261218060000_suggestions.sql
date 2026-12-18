create table public.suggestions (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid not null references auth.users(id) on delete cascade,
  description text not null check (length(btrim(description)) between 1 and 2000)
);

create index suggestions_created_idx on public.suggestions(created_at desc);

alter table public.suggestions enable row level security;
revoke all on public.suggestions from public, anon, authenticated;
grant select, insert, delete on public.suggestions to authenticated;

create policy suggestions_insert_own on public.suggestions
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy suggestions_admin_select on public.suggestions
  for select to authenticated
  using ((select auth.uid()) = '7717bda8-8ec1-4e9a-b60d-d44b11780730'::uuid);

create policy suggestions_admin_delete on public.suggestions
  for delete to authenticated
  using ((select auth.uid()) = '7717bda8-8ec1-4e9a-b60d-d44b11780730'::uuid);
