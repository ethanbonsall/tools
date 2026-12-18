alter table public.career_discovery add column daily_resumes boolean not null default false;
grant update(daily_resumes) on public.career_discovery to authenticated;
create table public.career_daily_resumes (
 user_id uuid not null, run_day date not null, external_id text not null,
 snapshot jsonb not null check(snapshot->>'mode' in ('posting','deterministic')),
 description text not null check(length(description) between 180 and 6000),
 pdf text not null check(left(pdf,7)='JVBERi0' and length(pdf)<200000),
 generated_at timestamptz not null default now(),
 primary key(user_id,run_day,external_id),
 foreign key(user_id,run_day) references public.career_shortlists on delete cascade
);
alter table public.career_daily_resumes enable row level security;
revoke all on public.career_daily_resumes from public,anon,authenticated;
grant select on public.career_daily_resumes to authenticated;
create policy own_daily_resumes on public.career_daily_resumes for select to authenticated
 using(user_id=(select auth.uid()));

-- Reuse the nonce exchange and lock. A scan ticket cannot read a résumé profile.
alter table career_private.discovery_requests add column resume_day date;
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
   on conflict(user_id) do update set resume_day=null,digest=null,dispatch_digest=excluded.dispatch_digest,issued_at=now(),claimed=false;
   perform net.http_post(url:='https://tclvofuwnfrwbvfsqgly.supabase.co/functions/v1/discovery-dispatch',
      headers:=jsonb_build_object('Content-Type','application/json','x-discovery-nonce',ticket),body:='{}'::jsonb,timeout_milliseconds:=65000);
   sent:=sent+1;
 end loop;
 return sent;
end $$;
revoke all on function career_private.dispatch_discovery from public,anon,authenticated;

create or replace function career_private.dispatch_resumes(only_owner uuid default null)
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
    join public.career_shortlists s using(user_id)
    where d.enabled and d.daily_resumes and (only_owner is null or d.user_id=only_owner)
      and s.run_day=local_clock::date
      and exists(select from jsonb_array_elements(s.jobs) j where not exists(
        select from public.career_daily_resumes a where a.user_id=d.user_id and a.run_day=s.run_day
        and a.external_id=j->>'externalId' and a.snapshot->>'mode'='posting'))
      and not exists(select 1 from career_private.discovery_requests r where r.user_id=d.user_id and r.issued_at>now()-interval '3 minutes')
    for update of d skip locked
 loop
   ticket:=gen_random_uuid()::text||gen_random_uuid()::text;
   insert into career_private.discovery_requests(user_id,resume_day,dispatch_digest)
   values(owner_id,local_clock::date,encode(sha256(convert_to(ticket,'UTF8')),'hex'))
   on conflict(user_id) do update set resume_day=excluded.resume_day,digest=null,dispatch_digest=excluded.dispatch_digest,issued_at=now(),claimed=false;
   perform net.http_post(url:='https://tclvofuwnfrwbvfsqgly.supabase.co/functions/v1/discovery-dispatch',
      headers:=jsonb_build_object('Content-Type','application/json','x-discovery-nonce',ticket),body:='{}'::jsonb,timeout_milliseconds:=65000);
   sent:=sent+1;
 end loop;
 return sent;
end $$;
revoke all on function career_private.dispatch_resumes from public,anon,authenticated;

create function career_private.route_daily(p_ticket text,p_result jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 owner_id uuid;
 target_day date;
 context jsonb;
begin
 if p_ticket is null or length(p_ticket)<>72 then return null; end if;
 select r.user_id,r.resume_day into owner_id,target_day
 from career_private.discovery_requests r join public.career_discovery d using(user_id)
 where r.digest=encode(sha256(convert_to(p_ticket,'UTF8')),'hex')
 and d.enabled and (r.resume_day is null or d.daily_resumes)
 and r.claimed=(p_result is not null) and r.issued_at>now()-interval '3 minutes'
 for update of r;
 if not found then return null; end if;
 if target_day is null then return career_private.discovery_exchange(p_ticket,p_result); end if;
 if p_result is null then
   update career_private.discovery_requests set claimed=true where user_id=owner_id;
   select jsonb_build_object('kind','resumes','profile',to_jsonb(p)-'qa_defaults'-'targeting',
     'jobs',coalesce((select jsonb_agg(j order by ord) from jsonb_array_elements(s.jobs) with ordinality entries(j,ord)
      where not exists(select from public.career_daily_resumes a where a.user_id=owner_id and a.run_day=target_day
         and a.external_id=j->>'externalId' and a.snapshot->>'mode'='posting')),'[]'::jsonb))
   into context from public.career_profiles p join public.career_shortlists s using(user_id)
   where p.user_id=owner_id and s.run_day=target_day;
   return context;
 end if;
 if octet_length(p_result::text)>3000000 or jsonb_typeof(p_result->'drafts') is distinct from 'array'
    or jsonb_array_length(p_result->'drafts')>10 then raise exception 'Invalid drafts'; end if;
 insert into public.career_daily_resumes as saved(user_id,run_day,external_id,snapshot,description,pdf)
 select owner_id,target_day,a->>'externalId',a->'snapshot',a->>'description',a->>'pdf'
 from jsonb_array_elements(p_result->'drafts') a
 where exists(select from public.career_shortlists s,jsonb_array_elements(s.jobs) j
   where s.user_id=owner_id and s.run_day=target_day and j->>'externalId'=a->>'externalId')
 on conflict(user_id,run_day,external_id) do update set snapshot=excluded.snapshot,
 description=excluded.description,pdf=excluded.pdf,generated_at=now()
 where saved.snapshot->>'mode'='deterministic' and excluded.snapshot->>'mode'='posting';
 delete from career_private.discovery_requests where user_id=owner_id;
 return 'true'::jsonb;
end $$;
revoke all on function career_private.route_daily,career_private.discovery_exchange from public,anon,authenticated;
grant execute on function career_private.route_daily to anon;
create or replace function public.exchange_daily_discovery(p_ticket text,p_result jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select career_private.route_daily(p_ticket,p_result)
$$;

do $$ begin
 if exists(select from pg_extension where extname='pg_cron') then
   perform cron.schedule('homebase-daily-resumes','5,20,35 11,12 * * *','select career_private.dispatch_resumes()');
 end if;
end $$;
