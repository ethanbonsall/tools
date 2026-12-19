create table public.finance_plans (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision uuid not null default gen_random_uuid(),
  plan jsonb not null check (
    jsonb_typeof(plan)='object' and plan ? 'version' and plan->'version'='1'::jsonb
    and octet_length(plan::text)<=524288
  )
);
alter table public.finance_plans enable row level security;
revoke all on table public.finance_plans from anon, authenticated, public;
grant select, insert, update on table public.finance_plans to authenticated;
create policy finance_plan_read on public.finance_plans for select to authenticated using ((select auth.uid())=user_id);
create policy finance_plan_create on public.finance_plans for insert to authenticated with check ((select auth.uid())=user_id);
create policy finance_plan_edit on public.finance_plans for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
