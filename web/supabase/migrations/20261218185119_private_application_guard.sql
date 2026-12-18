-- Private, server-managed rules survive profile edits. Existing owner RLS applies.
alter table public.career_discovery add column employer_blocks text[] not null default '{}';
alter table public.career_shortlists add column review_forms jsonb not null default '{}'
  check(jsonb_typeof(review_forms)='object' and octet_length(review_forms::text)<1000000);
grant select(user_id,enabled,daily_resumes,employer_blocks) on public.career_discovery to service_role;
grant select(user_id,run_day,jobs,review_forms),update(review_forms) on public.career_shortlists to service_role;

create or replace function career_private.route_daily(p_ticket text,p_result jsonb)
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
      where not exists(select from public.career_daily_resumes a where a.user_id=owner_id and a.run_day=target_day
         and a.external_id=j->>'externalId' and a.snapshot->>'mode'='posting' and a.snapshot->>'layoutVersion'='2')),'[]'::jsonb))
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
revoke all on function career_private.route_daily,career_private.discovery_exchange from public,anon,authenticated;
grant execute on function career_private.route_daily to anon;
