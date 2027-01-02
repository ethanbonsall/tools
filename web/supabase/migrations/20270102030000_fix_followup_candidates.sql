-- Fix 57014 statement timeout (anon role = 3s) and PG15 compatibility.
-- Materialize normalized block tokens into a PL/pgSQL array once (~17ms)
-- and compute each eligible candidate haystack once (~44ms total).
create or replace function career_private.try_timestamptz(p_val text)
returns timestamptz language plpgsql immutable set search_path='' as $$
begin
  if p_val is null or btrim(p_val) = '' then return null; end if;
  return p_val::timestamptz;
exception when others then
  return null;
end $$;
revoke all on function career_private.try_timestamptz(text) from public, anon, authenticated;

create or replace function career_private.followup_candidates(p_key text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  owner_id uuid;
  v_tokens text[];
  result jsonb;
begin
  if p_key is null or p_key !~ '^[a-f0-9-]{36}:[a-f0-9-]{72}$' then return null; end if;
  select user_id into owner_id from public.career_mail_links
  where user_id::text=left(p_key,36) and draft_followups
    and token_hash=encode(sha256(convert_to(p_key,'UTF8')),'hex');
  if owner_id is null then return null; end if;

  select coalesce(array_agg(distinct tok) filter (where tok is not null),'{}'::text[])
    into v_tokens
  from public.career_profiles p
  join public.career_discovery d using(user_id)
  cross join lateral unnest(
    coalesce(d.employer_blocks,'{}'::text[]) ||
    coalesce(
      case when jsonb_typeof(p.targeting->'excludedCompanies')='array'
        then array(select jsonb_array_elements_text(p.targeting->'excludedCompanies'))
        else '{}'::text[]
      end,
      '{}'::text[]
    )
  ) as b
  cross join lateral (
    select nullif(regexp_replace(lower(b),'[^a-z0-9]','','g'),'') as tok
  ) norm
  where p.user_id=owner_id and length(trim(b))>0;

  select coalesce(jsonb_agg(jsonb_build_object(
    'company',e.company,'role',e.role,'status',e.status,'applied_at',e.applied_at,
    'name',e.name,'message',e.message_id,'thread',e.thread_id
  )),'[]'::jsonb) into result
  from (
    select
      a.company,
      a.role,
      a.status,
      a.applied_at,
      coalesce(p.full_name,'') as name,
      m.message_id,
      m.thread_id,
      regexp_replace(lower(concat_ws(' ',a.company,a.role,a.job_url,a.job_description)),'[^a-z0-9]','','g') as haystack
    from public.career_applications a
    join public.career_profiles p using(user_id)
    join lateral (
      select e.thread_id,e.message_id,e.received_at from public.career_mail_events e
      where e.user_id=a.user_id and e.application_id=a.id and e.state='imported'
      order by e.received_at desc,e.message_id desc limit 1
    ) m on m.thread_id=a.gmail_thread_id
    where a.user_id=owner_id and a.status in ('Applied','Assessment','Interview')
    and lower(trim(coalesce(a.source,'')))<>'return offer' and trim(a.company)<>'' and trim(a.role)<>''
    and greatest(a.last_activity_at,a.last_email_at,a.applied_at,m.received_at)<=now()-interval '7 days'
    and greatest(a.last_activity_at,a.last_email_at,a.applied_at,m.received_at)+interval '1 month'>now()
    and not exists(
      select from jsonb_array_elements(
        case when jsonb_typeof(a.stage_history)='array' then a.stage_history else '[]'::jsonb end
      ) h
      where h->>'note'='Follow-up sent' and h->>'stage'=a.status and
        case
          when career_private.try_timestamptz(h->>'at') is not null
            then career_private.try_timestamptz(h->>'at') >= greatest(a.last_activity_at,a.last_email_at,a.applied_at)
          else true
        end
    )
    and not exists(select from public.career_mail_events other
       where other.user_id=a.user_id and other.thread_id=m.thread_id
         and (other.state='review' or other.application_id<>a.id))
    and a.company !~* '^(confidential|unknown|undisclosed|private company|stealth)( |$)'
  ) e
  where not exists(
    select 1 from unnest(v_tokens) as t where strpos(e.haystack,t)>0
  );
  return result;
end $$;
revoke all on function career_private.followup_candidates(text) from public,anon,authenticated;
grant execute on function career_private.followup_candidates(text) to anon;
