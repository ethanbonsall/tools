-- Existing integer totals remain the starting balance of one-time goals.
alter table public.goals
  add column description text not null default '' check (char_length(description) <= 10000),
  add column category text not null default 'Personal' check (category in ('Personal','Financial')),
  add column frequency text not null default 'One-time' check (frequency in ('One-time','Daily','Weekly')),
  add column tracking text check (tracking in ('Completion only','Checkboxes','Numeric progress')),
  add column target_amount numeric(16,4),
  add column unit text not null default '' check (char_length(unit) <= 36),
  add column series uuid,
  add constraint goals_owner_id_key unique (user_id,id),
  add constraint goals_tracking_valid check (
    (tracking is null and target_amount is null) or
    (tracking is not null and target_amount is not null and target_amount > 0 and target_amount < 1000000000000 and
      case tracking
        when 'Completion only' then target_amount = 1
        when 'Checkboxes' then target_amount <= 10 and target_amount = trunc(target_amount)
        else true
      end)
  );

create table public.goal_progress (
  id bigint generated always as identity primary key,
  event_id uuid not null unique,
  user_id uuid not null,
  goal_id bigint not null,
  series uuid,
  logged_on date not null,
  frequency text not null check (frequency in ('One-time','Daily','Weekly')),
  unit text not null default '' check (char_length(unit) <= 36),
  slot smallint check (slot between 1 and 10),
  amount numeric(16,4) not null check (amount <> 0 and abs(amount) < 1000000000000),
  created_at timestamptz not null default now(),
  check (slot is null or abs(amount) = 1),
  foreign key (user_id,goal_id) references public.goals(user_id,id) on delete cascade
);
create index goal_progress_owner_goal on public.goal_progress(user_id,goal_id,id desc);
alter table public.goal_progress enable row level security;
revoke all on public.goal_progress from public, anon, authenticated;
grant select, insert on public.goal_progress to authenticated;
create policy read_own_goal_progress on public.goal_progress for select to authenticated
  using ((select auth.uid()) = user_id);
create policy log_own_goal_progress on public.goal_progress for insert to authenticated
  with check ((select auth.uid()) = user_id);
