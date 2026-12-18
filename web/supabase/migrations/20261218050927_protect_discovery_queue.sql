-- Queue contents must never be usable as scan credentials.
alter table career_private.discovery_requests
  alter column digest drop not null,
  add column dispatch_digest text unique,
  add constraint exactly_one_discovery_key check ((digest is null) <> (dispatch_digest is null));
create function career_private.authorize_dispatch(p_nonce text)
returns text language plpgsql security definer set search_path='' as $$
declare
  ticket text:=gen_random_uuid()::text||gen_random_uuid()::text;
begin
  update career_private.discovery_requests set dispatch_digest=null,
    digest=encode(sha256(convert_to(ticket,'UTF8')),'hex')
  where dispatch_digest=encode(sha256(convert_to(p_nonce,'UTF8')),'hex')
    and issued_at > now()-interval '3 minutes' and not claimed;
  if found then return ticket; end if;
  return null;
end $$;
create function public.authorize_discovery_dispatch(p_nonce text)
returns text language sql security invoker set search_path='' as $$
 select career_private.authorize_dispatch(p_nonce)
$$;
revoke all on function career_private.authorize_dispatch, public.authorize_discovery_dispatch from public,anon,authenticated;
grant usage on schema career_private to service_role;
grant execute on function career_private.authorize_dispatch, public.authorize_discovery_dispatch to service_role;

create or replace function career_private.dispatch_discovery(only_owner uuid default null)
returns integer language plpgsql security invoker set search_path='' as $$
declare
  owner_id uuid;
  ticket text;
  sent integer:=0;
  local_clock timestamp:=now() at time zone 'America/New_York';
begin
 if only_owner is null and extract(hour from local_clock)<>7 then return 0; end if;
 for owner_id in
   select d.user_id from public.career_discovery d join public.career_profiles p using(user_id)
    where d.enabled and (only_owner is null or d.user_id=only_owner)
      and not exists(select 1 from public.career_shortlists s where s.user_id=d.user_id and s.run_day=local_clock::date)
      and not exists(select 1 from career_private.discovery_requests r where r.user_id=d.user_id and r.issued_at>now()-interval '3 minutes')
    for update of d skip locked
 loop
   ticket:=gen_random_uuid()::text||gen_random_uuid()::text;
   insert into career_private.discovery_requests(user_id,dispatch_digest)
   values(owner_id,encode(sha256(convert_to(ticket,'UTF8')),'hex'))
   on conflict(user_id) do update set digest=null,dispatch_digest=excluded.dispatch_digest,issued_at=now(),claimed=false;
   perform net.http_post(url:='https://tclvofuwnfrwbvfsqgly.supabase.co/functions/v1/discovery-dispatch',
      headers:=jsonb_build_object('Content-Type','application/json','x-discovery-nonce',ticket),body:='{}'::jsonb,timeout_milliseconds:=65000);
   sent:=sent+1;
 end loop;
 return sent;
end $$;
revoke all on function career_private.dispatch_discovery from public,anon,authenticated;
