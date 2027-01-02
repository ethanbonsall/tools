-- Supply only an OpenPGP public key in place of PUBLIC_KEY_BASE64.
-- Encrypt one consistent read of the app tables before returning anything.
with app_tables as (
  select c.oid, c.relname, c.relrowsecurity
  from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='r'
),
catalog as (
  select relname, relrowsecurity,
    (select jsonb_agg(jsonb_build_object('name', a.attname, 'type', format_type(a.atttypid,a.atttypmod),
       'required', a.attnotnull, 'identity',a.attidentity, 'default',pg_get_expr(d.adbin,d.adrelid)) order by a.attnum)
     from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
     where a.attrelid=t.oid and a.attnum>0 and not a.attisdropped) as columns,
    (select jsonb_agg(jsonb_build_object('name',conname,'type',contype,'definition',pg_get_constraintdef(oid)))
     from pg_constraint where conrelid=t.oid) as constraints,
    (select jsonb_agg(indexdef) from pg_indexes where schemaname='public' and tablename=t.relname) as indexes,
    (select jsonb_agg(to_jsonb(p)) from pg_policies p where schemaname='public' and tablename=t.relname) as policies,
    (select jsonb_agg(jsonb_build_array(grantee,privilege_type,column_name)) from information_schema.column_privileges
      where table_schema='public' and table_name=t.relname and grantee='authenticated'
        and table_name='users') as column_grants,
    (select jsonb_agg(pg_get_triggerdef(oid)) from pg_trigger where tgrelid=t.oid and not tgisinternal) as triggers,
    (select jsonb_agg(jsonb_build_array(grantee,privilege_type)) from information_schema.table_privileges
      where table_schema='public' and table_name=t.relname) as grants
  from app_tables t
),
snapshot as (
  select jsonb_build_object(
    'version',1,'timestamp',now(),'schema',(select jsonb_agg(to_jsonb(catalog)) from catalog),
    'functions',(select jsonb_agg(pg_get_functiondef(oid)) from pg_proc where pronamespace='public'::regnamespace and prokind='f'),
    'rows',jsonb_build_object(
      'workspace_entries',(select jsonb_agg(t) from public.workspace_entries t),
      'accounts',(select jsonb_agg(t) from public.accounts t),
      'expenses',(select jsonb_agg(t) from public.expenses t),
      'finance_profiles',(select jsonb_agg(t) from public.finance_profiles t),
      'goals',(select jsonb_agg(t) from public.goals t),
      'health_daily_logs',(select jsonb_agg(t) from public.health_daily_logs t),
      'health_events',(select jsonb_agg(t) from public.health_events t),
      'health_exercises',(select jsonb_agg(t) from public.health_exercises t),
      'health_meal_items',(select jsonb_agg(t) from public.health_meal_items t),
      'health_meals',(select jsonb_agg(t) from public.health_meals t),
      'health_profiles',(select jsonb_agg(t) from public.health_profiles t),
      'health_weight_goals',(select jsonb_agg(t) from public.health_weight_goals t),
      'recurring_rules',(select jsonb_agg(t) from public.recurring_rules t),
      'subscriptions',(select jsonb_agg(t) from public.subscriptions t),
      'todos',(select jsonb_agg(t) from public.todos t),
      'transactions',(select jsonb_agg(t) from public.transactions t),
      'users',(select jsonb_agg(t) from public.users t)
    )
  ) as payload
)
select replace(encode(extensions.pgp_pub_encrypt(payload::text,decode('PUBLIC_KEY_BASE64','base64'),
  'cipher-algo=aes256,compress-algo=1'),'base64'),E'\n','') as archive from snapshot;
