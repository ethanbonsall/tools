-- Keep the DDL event trigger itself in place. Browser roles do not need
-- permission to execute the trigger function as a public API routine.
do $$
begin
  if exists (
    select 1 from pg_catalog.pg_event_trigger e
    join pg_catalog.pg_proc p on p.oid = e.evtfoid
    where p.oid = to_regprocedure('public.rls_auto_enable()')
      and p.prorettype = 'event_trigger'::regtype
      and e.evtname = 'ensure_rls'
      and e.evtevent = 'ddl_command_end'
  ) then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
