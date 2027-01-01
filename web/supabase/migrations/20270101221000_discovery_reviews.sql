-- Keep each scheduled or user-requested scan independent of its shortlist.
create table career_private.discovery_reviews (
  user_id uuid not null references public.career_discovery(user_id) on delete cascade,
  started_at timestamptz not null,
  stats jsonb not null,
  decisions jsonb not null check (jsonb_typeof(decisions) = 'array'),
  primary key (user_id, started_at)
);
alter table career_private.discovery_reviews enable row level security;
revoke all on career_private.discovery_reviews from public, anon, authenticated, service_role;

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
  if p_result ? 'decisions' then
    insert into career_private.discovery_reviews(user_id, started_at, stats, decisions)
    values(owner_id, started, p_result->'stats', p_result->'decisions');
    delete from career_private.discovery_reviews
      where user_id=owner_id and started_at < started - interval '31 days';
  end if;
  update public.career_discovery set last_run=now(),last_scan=p_result->'stats',last_errors=p_result->'errors' where user_id=owner_id;
  delete from career_private.discovery_requests where user_id=owner_id;
  return 'true'::jsonb;
end $$;
revoke all on function career_private.discovery_exchange from public,anon,authenticated;
