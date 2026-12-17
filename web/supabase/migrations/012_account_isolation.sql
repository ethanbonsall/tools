-- Apply as one transaction before deploying the updated web client.
begin;

-- Login now goes through Supabase Auth directly.
drop function if exists public.email_for_login(text);

-- Keep existing policies, but require ownership even if another permissive
-- policy exists. Only the two retired finance tables are optional.
do $$
declare
  t text;
begin
  foreach t in array array[
    'users', 'todos', 'accounts', 'finance_profiles', 'recurring_rules',
    'transactions', 'health_profiles', 'health_daily_logs', 'health_meals',
    'health_meal_items', 'health_exercises', 'health_weight_goals',
    'health_events', 'expenses', 'subscriptions'
  ] loop
    if t in ('expenses','subscriptions') and to_regclass('public.' || t) is null then
      continue;
    end if;
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    if t = 'users' then
      grant select (user_id,username,email,color,text,accent,boxes,mobile,desktop),
            insert (user_id,username,email,color,text,accent,boxes,mobile,desktop),
            update (user_id,username,email,color,text,accent,boxes,mobile,desktop)
      on public.users to authenticated;
    elsif t not in ('expenses','subscriptions') then
      execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    end if;
    execute format('create policy require_owner on public.%I as restrictive for all
      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    if t in ('users','todos') then
      execute format('create policy allow_owner on public.%I for all to authenticated
        using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    end if;
  end loop;
end $$;

-- Enforce matching owners on both ends of each relationship. Preserve the
-- original FK delete behavior and validate existing rows before committing.
create unique index accounts_owner_id on public.accounts(user_id,id);
create unique index rules_owner_id on public.recurring_rules(user_id,id);
create unique index logs_owner_id on public.health_daily_logs(user_id,id);
create unique index meals_owner_id on public.health_meals(user_id,id);

alter table public.recurring_rules
  add constraint positive_interval check (interval_every > 0),
  add foreign key (user_id,account_id) references public.accounts(user_id,id),
  add foreign key (user_id,to_account_id) references public.accounts(user_id,id);
alter table public.transactions
  add foreign key (user_id,account_id) references public.accounts(user_id,id),
  add foreign key (user_id,recurring_rule_id) references public.recurring_rules(user_id,id);
alter table public.health_meals
  add foreign key (user_id,daily_log_id) references public.health_daily_logs(user_id,id);
alter table public.health_exercises
  add foreign key (user_id,daily_log_id) references public.health_daily_logs(user_id,id);
alter table public.health_meal_items
  add foreign key (user_id,meal_id) references public.health_meals(user_id,id);

-- The caller supplies only position changes. A missing, duplicate, or
-- inaccessible task aborts the entire operation, including earlier updates.
create function public.move_todos(changes jsonb) returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  changed integer;
begin
  if auth.uid() is null or changes is null or jsonb_typeof(changes) <> 'array'
     or jsonb_array_length(changes) not between 1 and 2000 then
    raise exception 'Invalid task batch';
  end if;
  update public.todos t
     set priority = c.priority, task_date = c.task_date
    from jsonb_to_recordset(changes) as c(id bigint, priority integer, task_date date)
   where t.user_id = auth.uid() and t.id = c.id and c.priority > 0;
  get diagnostics changed = row_count;
  if changed <> jsonb_array_length(changes) then
    raise exception 'Task list changed. Refresh and try again.';
  end if;
end $$;
revoke all on function public.move_todos(jsonb) from public, anon;
grant execute on function public.move_todos(jsonb) to authenticated;
commit;
