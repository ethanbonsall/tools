-- Retain private funnel counts alongside the most recent run.
alter table public.career_discovery add column last_scan jsonb
 check (jsonb_typeof(last_scan)='object' and octet_length(last_scan::text)<2048);
alter table career_private.discovery_requests add column refresh_today boolean not null default false;
create or replace function career_private.discovery_exchange(p_ticket text, p_result jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  owner_id uuid;
  started timestamptz;
  refresh boolean;
  context jsonb;
begin
  if p_ticket is null or length(p_ticket)<>72 then return null; end if;
  select r.user_id,r.issued_at,r.refresh_today into owner_id,started,refresh
    from career_private.discovery_requests r join public.career_discovery d using(user_id)
    where r.digest=encode(sha256(convert_to(p_ticket,'UTF8')),'hex')
      and d.enabled and r.claimed=(p_result is not null) and r.issued_at>now()-interval '3 minutes'
    for update of r;
  if not found then return null; end if;
  if p_result is null then
    update career_private.discovery_requests set claimed=true where user_id=owner_id;
    select jsonb_build_object(
     'region',d.region,'focus',d.focus,'targeting',p.targeting,
     'profile',jsonb_build_object('user_id',p.user_id,'headline',p.headline,'summary',p.summary,
       'skills',p.skills,'experiences',p.experiences,'projects',p.projects,'education',p.education,
       'certifications',p.certifications),'started',started,
     'existing',coalesce((select jsonb_agg(jsonb_build_object('externalId',a.external_job_id,
         'company',a.company,'role',a.role,'url',a.job_url)) from public.career_applications a
         where a.user_id=owner_id),'[]'::jsonb),
     'recent',coalesce((select jsonb_agg(jsonb_build_object('externalId',j->>'externalId',
         'company',j->>'company','role',j->>'role','url',j->>'url')) from public.career_shortlists s,
         jsonb_array_elements(s.jobs) j where s.user_id=owner_id and s.created_at>started-interval '30 days' and j->>'fitMethod'='gemini' and (not refresh or s.run_day<>(started at time zone 'America/New_York')::date)),'[]'::jsonb)
    ) into context from public.career_discovery d join public.career_profiles p using(user_id)
       where d.user_id=owner_id;
    return context;
  end if;
  if octet_length(p_result::text)>8000000 or jsonb_typeof(p_result->'errors') is distinct from 'array' or
    jsonb_typeof(p_result->'jobs') is distinct from 'array' then raise exception 'Invalid discovery result'; end if;
  if (p_result->>'sources')::integer>0 then
    insert into public.career_shortlists(user_id,run_day,jobs,sources)
    values(owner_id,(started at time zone 'America/New_York')::date,p_result->'jobs',(p_result->>'sources')::int)
    on conflict(user_id,run_day) do update set
      jobs=case when refresh then
        -- Only replace evaluated records. Preserve previously saved matches on incomplete scans.
        excluded.jobs || coalesce((select jsonb_agg(old) from jsonb_array_elements(public.career_shortlists.jobs) old
          where not (coalesce(p_result->'assessed','[]'::jsonb) ? (old->>'externalId'))
          and not exists(select from jsonb_array_elements(excluded.jobs) n
            where n->>'url'=old->>'url' or n->>'externalId'=old->>'externalId')), '[]'::jsonb)
        else public.career_shortlists.jobs||excluded.jobs end, sources=excluded.sources;
    delete from public.career_shortlists where user_id=owner_id and created_at<started-interval '31 days';
  end if;
  update public.career_discovery set last_run=now(),last_scan=p_result->'stats',last_errors=p_result->'errors' where user_id=owner_id;
  delete from career_private.discovery_requests where user_id=owner_id;
  return 'true'::jsonb;
end $$;
revoke all on function career_private.discovery_exchange from public,anon,authenticated;

create or replace function career_private.dispatch_discovery(only_owner uuid default null)
returns integer language plpgsql security invoker set search_path='' as $$
declare
  owner_id uuid;
  ticket text;
  sent integer:=0;
  local_clock timestamp:=now() at time zone 'America/New_York';
begin
 if only_owner is null and extract(hour from local_clock)<>17 then return 0; end if;
 for owner_id in
   select d.user_id from public.career_discovery d join public.career_profiles p using(user_id)
    where d.enabled and (only_owner is null or d.user_id=only_owner)
      and (only_owner is not null or (d.last_run at time zone 'America/New_York') < local_clock::date + time '17:00'
      or not exists(select 1 from public.career_shortlists s where s.user_id=d.user_id and s.run_day=local_clock::date)
      or d.last_errors ? 'Gemini comparison incomplete'
      or exists(select from public.career_swelist n where n.user_id=d.user_id and n.details is not null
        and n.imported_at>d.last_run-interval '1 minute'))
      and not exists(select 1 from career_private.discovery_requests r where r.user_id=d.user_id and r.issued_at>now()-interval '3 minutes')
    for update of d skip locked
 loop
   ticket:=gen_random_uuid()::text||gen_random_uuid()::text;
   insert into career_private.discovery_requests(user_id,dispatch_digest,refresh_today)
   values(owner_id,encode(sha256(convert_to(ticket,'UTF8')),'hex'),only_owner is not null)
   on conflict(user_id) do update set refresh_today=excluded.refresh_today,resume_day=null,digest=null,dispatch_digest=excluded.dispatch_digest,issued_at=now(),claimed=false;
   perform net.http_post(url:='https://tclvofuwnfrwbvfsqgly.supabase.co/functions/v1/discovery-dispatch',
      headers:=jsonb_build_object('Content-Type','application/json','x-discovery-nonce',ticket),body:='{}'::jsonb,timeout_milliseconds:=65000);
   sent:=sent+1;
 end loop;
 return sent;
end $$;
revoke all on function career_private.dispatch_discovery from public,anon,authenticated;

