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
 if only_owner is null and extract(hour from local_clock)<>17 then return 0; end if;
 for owner_id in
   select d.user_id from public.career_discovery d join public.career_profiles p using(user_id)
    join public.career_shortlists s using(user_id)
    where d.enabled and d.daily_resumes and (only_owner is null or d.user_id=only_owner)
      and s.run_day=local_clock::date
      and exists(select from jsonb_array_elements(s.jobs) j where not exists(
        select from public.career_daily_resumes a where a.user_id=d.user_id and a.run_day=s.run_day
        and a.external_id=j->>'externalId' and a.snapshot->>'mode'='posting' and a.snapshot->>'layoutVersion'='2'))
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

-- Retain the original activity timestamp so a delayed reply can still advance the stage.
create or replace function career_private.mark_silent()
returns void language sql security invoker set search_path='' as $$
  update public.career_applications a set status='No response',updated_at=now(),
    stage_history=stage_history || jsonb_build_array(jsonb_build_object(
      'stage','No response','at',now(),'note','One calendar month without activity'))
  where a.status in ('Applied','Assessment','Interview')
    and lower(trim(a.source)) <> 'return offer'
    and (greatest(a.applied_at,a.last_activity_at,a.last_email_at) at time zone 'America/New_York')
        + interval '1 month' <= (now() at time zone 'America/New_York')
    and exists(select from public.career_discovery d where d.user_id=a.user_id and d.enabled);
$$;
revoke all on function career_private.mark_silent() from public,anon,authenticated;

do $$ begin
 if exists(select from pg_extension where extname='pg_cron') then
   perform cron.schedule('homebase-discovery','0,15,30 21,22 * * *','select career_private.dispatch_discovery()');
   perform cron.schedule('homebase-daily-resumes','5,20,35 21,22 * * *','select career_private.dispatch_resumes()');
   perform cron.schedule('homebase-career-silence','0 21,22 * * *',
     $task$select career_private.mark_silent() where extract(hour from now() at time zone 'America/New_York')=17$task$);
 end if;
end $$;
