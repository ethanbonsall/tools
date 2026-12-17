-- Empty Supabase projects only. These tables predate migration history.
begin;
create table public.users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text,
  email text
);
create table public.todos (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  task_date date,
  due_date date,
  priority integer not null default 1,
  title text not null check (length(trim(title)) > 0),
  content text,
  completed boolean not null default false
);
create index todos_owner_date on public.todos (user_id, task_date, priority);
alter table public.users enable row level security;
alter table public.todos enable row level security;
create table public.goals (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  goal_title text not null,
  curr_num_value integer,
  goal_num_val integer,
  hit boolean not null,
  date_hit date,
  year integer,
  user_id uuid not null references auth.users(id) on delete cascade
);
alter table public.goals enable row level security;
revoke all on public.goals from public, anon, authenticated;
grant select, insert, update, delete on public.goals to authenticated;
create policy own_goals on public.goals for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
commit;
