-- Read-only inventory for a staging copy through migration 010.
begin read only;
select tablename, rowsecurity from pg_tables
where schemaname = 'public' order by tablename;

select tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies where schemaname = 'public' order by tablename, policyname;

select routine_name, grantee from information_schema.routine_privileges
where specific_schema = 'public' and grantee in ('PUBLIC','anon','authenticated');

-- Review nonzero counts before upgrading. Never auto-delete conflicting rows.
select 'duplicate recurring entries' as issue, count(*) as groups from (
  select 1 from public.transactions where recurring_rule_id is not null and not detached
  group by user_id, recurring_rule_id, date, is_income having count(*) > 1
) d
union all select 'invalid interval', count(*) from public.recurring_rules where interval_every <= 0
union all select 'rule account mismatch', count(*) from public.recurring_rules r
  join public.accounts a on a.id in (r.account_id,r.to_account_id) where r.user_id <> a.user_id
union all select 'transaction account mismatch', count(*) from public.transactions t
  join public.accounts a on a.id=t.account_id where t.user_id <> a.user_id
union all select 'transaction rule mismatch', count(*) from public.transactions t
  join public.recurring_rules r on r.id=t.recurring_rule_id where t.user_id <> r.user_id
union all select 'meal log mismatch', count(*) from public.health_meals m
  join public.health_daily_logs l on l.id=m.daily_log_id where m.user_id <> l.user_id
union all select 'exercise log mismatch', count(*) from public.health_exercises e
  join public.health_daily_logs l on l.id=e.daily_log_id where e.user_id <> l.user_id
union all select 'meal item mismatch', count(*) from public.health_meal_items i
  join public.health_meals m on m.id=i.meal_id where m.user_id <> i.user_id;
rollback;
