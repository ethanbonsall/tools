-- Keep results bounded by payload size, not by the number of matches.
alter table public.career_shortlists drop constraint career_shortlists_jobs_check,
 add constraint career_shortlists_jobs_check check(jsonb_typeof(jobs)='array' and octet_length(jobs::text)<=8000000);
alter table public.career_swelist drop constraint career_swelist_details_check,
 add constraint career_swelist_details_check check(details is null or
 (jsonb_typeof(details)='object' and octet_length(details::text)<8000 and
 (details @> '{"pending":true}' or (details ? 'score' and jsonb_typeof(details->'score')='number'
 and (details->>'score')::numeric between 60 and 100))));
-- Late newsletter arrivals can join the same day's scan.
alter table public.career_swelist add column imported_at timestamptz not null default now();
create or replace function career_private.discovery_exchange(p_ticket text, p_result jsonb)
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
     'profile',jsonb_build_object('user_id',p.user_id,'headline',p.headline,'summary',p.summary,
       'skills',p.skills,'experiences',p.experiences,'projects',p.projects,'education',p.education,
       'certifications',p.certifications),'started',started,
     'existing',coalesce((select jsonb_agg(jsonb_build_object('externalId',a.external_job_id,
         'company',a.company,'role',a.role,'url',a.job_url)) from public.career_applications a
         where a.user_id=owner_id),'[]'::jsonb),
     'recent',coalesce((select jsonb_agg(jsonb_build_object('externalId',j->>'externalId',
         'company',j->>'company','role',j->>'role','url',j->>'url')) from public.career_shortlists s,
         jsonb_array_elements(s.jobs) j where s.user_id=owner_id and s.created_at>started-interval '30 days' and j->>'fitMethod'='gemini'),'[]'::jsonb)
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
      jobs=public.career_shortlists.jobs||excluded.jobs, sources=excluded.sources;
    delete from public.career_shortlists where user_id=owner_id and created_at<started-interval '31 days';
  end if;
  update public.career_discovery set last_run=now(),last_errors=p_result->'errors' where user_id=owner_id;
  delete from career_private.discovery_requests where user_id=owner_id;
  return 'true'::jsonb;
end $$;
revoke all on function career_private.discovery_exchange from public,anon,authenticated;

create or replace function career_private.route_daily(p_ticket text,p_result jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 owner_id uuid;
 context jsonb;
begin
 if p_ticket is null or length(p_ticket)<>72 then return null; end if;
 select user_id into owner_id from career_private.discovery_requests
 where digest=encode(sha256(convert_to(p_ticket,'UTF8')),'hex');
 if not found then return null; end if;
 context:=career_private.route_before_swelist(p_ticket,p_result);
 if p_result is not null or context is null then return context; end if;
 if context ? 'kind' then return context; end if;
 return context || jsonb_build_object('newsletter',coalesce((
   select jsonb_agg(jsonb_build_object('listing_id',s.listing_id,'received',s.received,'details',s.details))
   from public.career_swelist s where s.user_id=owner_id and s.received>=current_date-4
   and (s.details @> '{"pending":true}' or (s.details->>'score')::numeric >= 70)
 ),'[]'::jsonb));
end $$;
revoke all on function career_private.route_daily from public,anon,authenticated;
grant execute on function career_private.route_daily to anon;
-- Preserve ticket handling and the existing retry windows across Eastern DST changes.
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
      and (not exists(select 1 from public.career_shortlists s where s.user_id=d.user_id and s.run_day=local_clock::date)
      or d.last_errors ? 'Gemini comparison incomplete'
      or exists(select from public.career_swelist n where n.user_id=d.user_id and n.details is not null
        and n.imported_at>d.last_run-interval '1 minute'))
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
 if only_owner is null and extract(hour from local_clock)<>17 then return 0; end if;
 for owner_id in
   select d.user_id from public.career_discovery d join public.career_profiles p using(user_id)
    join public.career_shortlists s using(user_id)
    where d.enabled and d.daily_resumes and (only_owner is null or d.user_id=only_owner)
      and s.run_day=local_clock::date
      and exists(select from jsonb_array_elements(s.jobs) j where j->>'fitMethod'='gemini' and not exists(
        select from public.career_daily_resumes a where a.user_id=d.user_id and a.run_day=s.run_day
        and a.external_id=j->>'externalId'))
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


-- Keep PDF work in small requests, moving on to unsaved jobs each pass.
do $$ begin
 if exists(select from pg_extension where extname='pg_cron') then
   perform cron.schedule('homebase-discovery','0,15,30,45 21,22 * * *','select career_private.dispatch_discovery()');
   perform cron.schedule('homebase-daily-resumes','5,10,20,25,35,40,50,55 21,22 * * *','select career_private.dispatch_resumes()');
 end if;
end $$;
create or replace function career_private.route_before_swelist(p_ticket text,p_result jsonb)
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
 if target_day is null then
   context:=career_private.discovery_exchange(p_ticket,p_result);
   if p_result is not null then return context; end if;
   return context || jsonb_build_object('employerBlocks',(select employer_blocks from public.career_discovery where user_id=owner_id));
 end if;
 if p_result is null then
   update career_private.discovery_requests set claimed=true where user_id=owner_id;
   select jsonb_build_object('kind','resumes',
     'employerBlocks',(select employer_blocks from public.career_discovery where user_id=owner_id),
     'profile',to_jsonb(p)-'qa_defaults'-'targeting',
     'jobs',coalesce((select jsonb_agg(j order by ord) from jsonb_array_elements(s.jobs) with ordinality entries(j,ord)
      where (j->>'fitMethod'='gemini' or not (j ? 'fitMethod')) and not exists(select from public.career_daily_resumes a where a.user_id=owner_id and a.run_day=target_day
         and a.external_id=j->>'externalId' and (j->>'fitMethod'='gemini' or (a.snapshot->>'mode'='posting' and a.snapshot->>'layoutVersion'='2')))),'[]'::jsonb))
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
 where excluded.snapshot->>'mode'='posting' and excluded.snapshot->>'layoutVersion'='2'
   and (saved.snapshot->>'mode'='deterministic' or saved.snapshot->>'layoutVersion' is distinct from '2');
 delete from career_private.discovery_requests where user_id=owner_id;
 return 'true'::jsonb;
end $$;
revoke all on function career_private.route_before_swelist from public,anon,authenticated;

-- Conservative comparison for automatic mail links. Never guess between two records.
create function career_private.mail_key(v text, employer boolean)
returns text language sql immutable strict set search_path='' as $$
 select trim(regexp_replace(
   case when employer then regexp_replace(trim(t),' (incorporated|inc|corp|corporation|llc|ltd)$','')
   else regexp_replace(regexp_replace(t,'\m(swe|sde)\M','software engineer','g'),
     '\m(new grad(uate)?|entry level|early career|20[0-9]{2})\M','','g') end,
   ' +',' ','g'))
 from (select regexp_replace(lower(v),'[^a-z0-9]+',' ','g') t) w
$$;
revoke all on function career_private.mail_key from public,anon,authenticated;
create or replace function career_private.apply_mail(e public.career_mail_events, confident boolean, manual boolean, target bigint)
returns void language plpgsql security definer set search_path='' as $$
declare
  a public.career_applications;
  matches bigint[];
  history jsonb;
  employer text:=career_private.mail_key(e.company,true);
  title text:=career_private.mail_key(e.role,false);
  stages text[] := array['Saved','Ready','Applied','No response','Assessment','Interview','Offer','Rejected','Position closed'];
begin
  if e.stage is null then return; end if;
  if not manual then
    select array_agg(c.id) into matches from public.career_applications c
    where c.user_id=e.user_id and (
      exists(select 1 from public.career_mail_events m where m.user_id=e.user_id
        and m.thread_id=e.thread_id and m.application_id=c.id)
      or (employer<>'' and title<>'' and (confident or e.stage='Rejected')
        and career_private.mail_key(c.company,true)=employer and career_private.mail_key(c.role,false)=title));
    if cardinality(matches)>1 then return; end if;
    target:=matches[1];
    if target is null and (not confident or e.stage <> 'Applied') then return; end if;
  end if;
  history:=jsonb_build_array(jsonb_build_object('stage',e.stage,'at',e.received_at,'note','Gmail · Jobs'));
  if target is null then
    insert into public.career_applications(user_id,company,role,status,source,external_job_id,
      gmail_thread_id,last_email_at,applied_at,last_activity_at,stage_history)
    values(e.user_id,e.company,e.role,e.stage,'Gmail',e.message_id,
      e.thread_id,e.received_at,e.received_at,e.received_at,history) returning id into target;
  else
    select * into strict a from public.career_applications where user_id=e.user_id and id=target for update;
    if not manual and ((employer<>'' and career_private.mail_key(a.company,true)<>employer)
       or (title<>'' and career_private.mail_key(a.role,false)<>title)) then return; end if;
    if a.status<>e.stage and (a.status in ('Rejected','Withdrawn','Offer','Position closed','Accepted') or
      e.received_at<a.last_activity_at or array_position(stages,e.stage)<array_position(stages,a.status)) then
      if not manual then return; end if;
      -- A reviewed historical message links without rolling back the current stage.
    else
      update public.career_applications set status=e.stage,updated_at=now(),
        last_activity_at=greatest(last_activity_at,e.received_at),
        applied_at=coalesce(applied_at,e.received_at), gmail_thread_id=e.thread_id,
        last_email_at=greatest(last_email_at,e.received_at),
        stage_history=case when status=e.stage then stage_history else stage_history||history end
      where user_id=e.user_id and id=target;
    end if;
  end if;
  update public.career_mail_events set state='imported',application_id=target
    where user_id=e.user_id and message_id=e.message_id;
end $$;
revoke all on function career_private.apply_mail from public,anon,authenticated;
