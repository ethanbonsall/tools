-- Only authenticated ciphertext is persisted. No account numbers, balances or
-- transaction rows. The server binds each envelope to the owner, ID and mode.
create table public.plaid_connections (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  environment text not null check (environment in ('sandbox','production')),
  envelope text not null check (length(envelope) between 48 and 4096),
  created_at timestamptz not null default now()
);
create index plaid_owner_environment on public.plaid_connections(user_id,environment);
alter table public.plaid_connections enable row level security;
revoke all on public.plaid_connections from public, anon, authenticated;
grant select, insert, delete on public.plaid_connections to authenticated;
create policy plaid_owner on public.plaid_connections for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
