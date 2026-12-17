-- Existing occurrences (including historical duplicates) retain NULL.
-- The trigger marks all future writes to an occurrence key, and the unique
-- index arbitrates concurrent writes even when neither sees the other.
alter table public.transactions add column occurrence_guard boolean;

create unique index recurring_entry_per_direction
  on public.transactions(user_id, recurring_rule_id, date, is_income)
  where recurring_rule_id is not null and not detached and occurrence_guard;

create function public.guard_recurring_entry() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if (new.user_id, new.recurring_rule_id, new.date, new.is_income, new.detached)
      is not distinct from
       (old.user_id, old.recurring_rule_id, old.date, old.is_income, old.detached) then
      new.occurrence_guard := old.occurrence_guard;
      return new;
    end if;
  end if;
  new.occurrence_guard := true;
  if new.recurring_rule_id is not null and not new.detached and exists (
    select 1 from public.transactions t
    where t.user_id = new.user_id and t.recurring_rule_id = new.recurring_rule_id
      and t.date = new.date and t.is_income = new.is_income
      and not t.detached and t.occurrence_guard is null
  ) then
    raise unique_violation using message = 'Recurring entry already recorded';
  end if;
  return new;
end $$;
revoke all on function public.guard_recurring_entry() from public, anon, authenticated;
create trigger guard_recurring_entry before insert or update on public.transactions
  for each row execute function public.guard_recurring_entry();
