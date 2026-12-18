-- Per-user encrypted third-party API credentials (Plaid, Gemini).
-- Only AES-256-GCM authenticated ciphertext is stored, bound to (user_id, provider).
-- The browser never reads envelopes directly; access goes through /api/integrations.
create table public.user_credentials (
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('plaid', 'gemini')),
  envelope text not null check (length(envelope) between 48 and 4096),
  updated_at timestamptz not null default now(),
  primary key (user_id, provider)
);

alter table public.user_credentials enable row level security;
revoke all on public.user_credentials from public, anon, authenticated;
grant select, insert, update, delete on public.user_credentials to authenticated;

create policy user_credentials_owner on public.user_credentials for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
