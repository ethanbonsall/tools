-- Only an authenticated owner may opt their current Gmail pairing into follow-ups.
alter table public.career_mail_links add column draft_followups boolean not null default false;
grant select(draft_followups), update(draft_followups) on public.career_mail_links to authenticated;
create policy own_draft_setting on public.career_mail_links for update to authenticated
  using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));

-- Return only the minimal information for verified Jobs threads, never email bodies or recipients.
create function career_private.followup_candidates(p_key text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 owner_id uuid;
 result jsonb;
begin
 if p_key is null or p_key !~ '^[a-f0-9-]{36}:[a-f0-9-]{72}$' then return null; end if;
 select user_id into owner_id from public.career_mail_links
 where user_id::text=left(p_key,36) and draft_followups
   and token_hash=encode(sha256(convert_to(p_key,'UTF8')),'hex');
 if owner_id is null then return null; end if;
 select coalesce(jsonb_agg(jsonb_build_object(
    'company',a.company,'role',a.role,'status',a.status,'applied_at',a.applied_at,
    'name',p.full_name,'message',m.message_id,'thread',m.thread_id
  )),'[]'::jsonb) into result
 from public.career_applications a
 join public.career_profiles p using(user_id)
 join public.career_discovery d using(user_id)
 join lateral (
   select e.thread_id,e.message_id,e.received_at from public.career_mail_events e
   where e.user_id=a.user_id and e.application_id=a.id and e.state='imported'
   order by e.received_at desc,e.message_id desc limit 1
 ) m on m.thread_id=a.gmail_thread_id
 where a.user_id=owner_id and a.status in ('Applied','Assessment','Interview')
 and lower(trim(a.source))<>'return offer' and trim(a.company)<>'' and trim(a.role)<>''
 and greatest(a.last_activity_at,a.last_email_at,a.applied_at,m.received_at)<=now()-interval '7 days'
 and greatest(a.last_activity_at,a.last_email_at,a.applied_at,m.received_at)+interval '1 month'>now()
 and not exists(select from jsonb_array_elements(a.stage_history) h
   where h->>'note'='Follow-up sent' and h->>'stage'=a.status and
     case when pg_input_is_valid(h->>'at','timestamptz') then (h->>'at')::timestamptz >= greatest(a.last_activity_at,a.last_email_at,a.applied_at) else true end)
 and not exists(select from public.career_mail_events other
    where other.user_id=a.user_id and other.thread_id=m.thread_id
      and (other.state='review' or other.application_id<>a.id))
 and a.company !~* '^(confidential|unknown|undisclosed|private company|stealth)( |$)'
 and not exists(select from unnest(d.employer_blocks || array(select jsonb_array_elements_text(p.targeting->'excludedCompanies'))) b
   where length(trim(b))>0 and strpos(
     regexp_replace(lower(concat_ws(' ',a.company,a.role,a.job_url,a.job_description)),'[^a-z0-9]','','g'),
     regexp_replace(lower(b),'[^a-z0-9]','','g'))>0);
 return result;
end $$;
revoke all on function career_private.followup_candidates from public,anon,authenticated;
grant execute on function career_private.followup_candidates to anon;
create function public.career_followup_candidates(p_key text)
returns jsonb language sql security invoker set search_path='' as $$
 select career_private.followup_candidates(p_key)
$$;
revoke all on function public.career_followup_candidates from public,anon,authenticated;
grant execute on function public.career_followup_candidates to anon;
