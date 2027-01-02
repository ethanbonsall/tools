-- Older installations predate the bootstrap foreign keys. Leave historical
-- orphans untouched. NOT VALID still enforces new writes and owner deletions.
do $$
declare t text;
begin
  foreach t in array array['users','todos','goals','expenses','subscriptions'] loop
    if to_regclass('public.' || t) is not null and not exists (
      select 1 from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid
        and c.conkey=array[a.attnum]
      where c.conrelid=to_regclass('public.' || t) and a.attname='user_id'
        and c.confrelid='auth.users'::regclass and c.confdeltype='c'
    ) then
      execute format('alter table public.%I add constraint account_owner_fk foreign key(user_id) references auth.users(id) on delete cascade not valid',t);
    end if;
  end loop;
end $$;

-- Service-only preflight. Return exact file paths (including nested objects).
create function public.account_cleanup_files(owner_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.plaid_connections where user_id=owner_id) then
    raise exception 'Bank cleanup pending';
  end if;
  return (select coalesce(jsonb_agg(name),'[]'::jsonb) from (
    select name from storage.objects where bucket_id='career-documents'
      and starts_with(name,owner_id::text || '/') order by name limit 100
  ) files);
end $$;
revoke all on function public.account_cleanup_files(uuid) from public,anon,authenticated;
grant execute on function public.account_cleanup_files(uuid) to service_role;

create function public.guard_account_cleanup() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if public.account_cleanup_files(old.id) <> '[]'::jsonb then
    raise exception 'File cleanup pending';
  end if;
  return old;
end $$;
revoke all on function public.guard_account_cleanup() from public,anon,authenticated;
create trigger guard_account_cleanup before delete on auth.users
for each row execute function public.guard_account_cleanup();

-- Archived finance tables have no client grants. No owner argument or
-- grants to the underlying tables. Some fresh installations have neither.
create function public.export_restricted_records(source_name text, page_start integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  if auth.uid() is null or page_start is null or page_start < 0 then raise exception 'Invalid export'; end if;
  if source_name='discovery_requests' then
    return (select coalesce(jsonb_agg(r),'[]'::jsonb) from
      (select user_id,issued_at,claimed,resume_day,refresh_today from career_private.discovery_requests
       where user_id=auth.uid() order by issued_at limit 100 offset page_start) r);
  elsif source_name='discovery_reviews' then
    return (select coalesce(jsonb_agg(r),'[]'::jsonb) from
      (select user_id,started_at,stats,decisions from career_private.discovery_reviews
       where user_id=auth.uid() order by started_at limit 100 offset page_start) r);
  elsif source_name not in ('expenses','subscriptions') then
    raise exception 'Invalid export';
  end if;
  if to_regclass('public.' || source_name) is null then return '[]'::jsonb; end if;
  execute format('select coalesce(jsonb_agg(r),''[]''::jsonb) from
    (select * from public.%I where user_id=$1 order by id limit 100 offset $2) r',source_name)
    into result using auth.uid(),page_start;
  return result;
end $$;
revoke all on function public.export_restricted_records(text,integer) from public,anon;
grant execute on function public.export_restricted_records(text,integer) to authenticated;
