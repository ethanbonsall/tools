create table public.career_discovery (
  user_id uuid primary key references auth.users on delete cascade,
  enabled boolean not null default true,
  region text not null default 'us' check(region in ('local_remote','local','us')),
  focus text not null default 'both' check(focus in ('both','data','software')),
  last_run timestamptz,
  last_errors jsonb not null default '[]'
);
create table public.career_shortlists (
  user_id uuid references public.career_discovery on delete cascade,
  run_day date not null,
  created_at timestamptz not null default now(),
  jobs jsonb not null check(jsonb_typeof(jobs)='array' and jsonb_array_length(jobs)<=10),
  sources integer not null check(sources>0),
  primary key(user_id,run_day)
);
alter table public.career_discovery enable row level security;
alter table public.career_shortlists enable row level security;
revoke all on public.career_discovery,public.career_shortlists from public,anon,authenticated;
grant select on public.career_discovery,public.career_shortlists to authenticated;
grant update(enabled,region,focus) on public.career_discovery to authenticated;
create policy own_discovery on public.career_discovery for all to authenticated
  using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy own_shortlists on public.career_shortlists for select to authenticated
  using(user_id=(select auth.uid()));

-- A new short-lived, single-use credential per request. No persistent server key.
create table career_private.discovery_requests (
  user_id uuid primary key references public.career_discovery on delete cascade,
  digest text unique not null,
  issued_at timestamptz not null default now(),
  claimed boolean not null default false
);
revoke all on career_private.discovery_requests from public,anon,authenticated;
alter table career_private.discovery_requests enable row level security;

create function career_private.discovery_exchange(p_ticket text, p_result jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  owner_id uuid;
  started timestamptz;
  context jsonb;
begin
  if p_ticket is null or length(p_ticket)<>72 then return null; end if;
  select r.user_id,r.issued_at into owner_id,started
    from career_private.discovery_requests r join public.career_discovery d using(user_id)
    where r.digest=encode(sha256(convert_to(p_ticket,'UTF8')),'hex')
      and d.enabled and r.claimed=(p_result is not null) and r.issued_at>now()-interval '3 minutes'
    for update of r;
  if not found then return null; end if;
  if p_result is null then
    update career_private.discovery_requests set claimed=true where user_id=owner_id;
    select jsonb_build_object(
     'region',d.region,'focus',d.focus,'targeting',p.targeting,
     'skills',p.skills,'started',started,
     'existing',coalesce((select jsonb_agg(jsonb_build_object('externalId',a.external_job_id,
         'company',a.company,'role',a.role,'url',a.job_url)) from public.career_applications a
         where a.user_id=owner_id),'[]'::jsonb),
     'recent',coalesce((select jsonb_agg(jsonb_build_object('externalId',j->>'externalId',
         'company',j->>'company','role',j->>'role','url',j->>'url')) from public.career_shortlists s,
         jsonb_array_elements(s.jobs) j where s.user_id=owner_id and s.created_at>started-interval '30 days'),'[]'::jsonb)
    ) into context from public.career_discovery d join public.career_profiles p using(user_id)
       where d.user_id=owner_id;
    return context;
  end if;
  if octet_length(p_result::text)>350000 or jsonb_typeof(p_result->'errors') is distinct from 'array' or
    jsonb_typeof(p_result->'jobs') is distinct from 'array' then raise exception 'Invalid discovery result'; end if;
  if (p_result->>'sources')::integer>0 then
    insert into public.career_shortlists(user_id,run_day,jobs,sources)
    values(owner_id,(started at time zone 'America/New_York')::date,p_result->'jobs',(p_result->>'sources')::int)
    on conflict do nothing;
    delete from public.career_shortlists where user_id=owner_id and created_at<started-interval '31 days';
  end if;
  update public.career_discovery set last_run=now(),last_errors=p_result->'errors' where user_id=owner_id;
  delete from career_private.discovery_requests where user_id=owner_id;
  return 'true'::jsonb;
end $$;
revoke all on function career_private.discovery_exchange from public,anon,authenticated;
grant execute on function career_private.discovery_exchange to anon;
create function public.exchange_daily_discovery(p_ticket text,p_result jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select career_private.discovery_exchange(p_ticket,p_result)
$$;
revoke all on function public.exchange_daily_discovery from public,anon,authenticated;
grant execute on function public.exchange_daily_discovery to anon;

-- Only the database scheduler can issue a ticket. The HTTP worker receives
-- no login credentials. An unsuccessful run can retry at 07:15 and 07:30.
create function career_private.dispatch_discovery(only_owner uuid default null)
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
   insert into career_private.discovery_requests(user_id,digest)
   values(owner_id,encode(sha256(convert_to(ticket,'UTF8')),'hex'))
   on conflict(user_id) do update set digest=excluded.digest,issued_at=now(),claimed=false;
   perform net.http_post(url:='https://tools.ethanbonsall.com/api/career/daily',
      body:=jsonb_build_object('ticket',ticket),timeout_milliseconds:=65000);
   sent:=sent+1;
 end loop;
 return sent;
end $$;
revoke all on function career_private.dispatch_discovery from public,anon,authenticated;

-- Embedded Postgres used by the isolation tests has no network or scheduler.
do $install$
begin
 if exists(select from pg_available_extensions where name='pg_cron') then
   create extension if not exists pg_cron;
   create extension if not exists pg_net with schema extensions;
   perform cron.schedule('homebase-discovery','0,15,30 11,12 * * *',
     'select career_private.dispatch_discovery()');
 end if;
end $install$;
