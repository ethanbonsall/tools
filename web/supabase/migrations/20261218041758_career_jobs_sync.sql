create schema career_private;
revoke all on schema career_private from public, anon, authenticated;
grant usage on schema career_private to anon, authenticated;

create table public.career_mail_links (
  user_id uuid primary key references auth.users on delete cascade,
  token_hash text unique not null check(token_hash ~ '^[a-f0-9]{64}$'),
  last_sync_at timestamptz
);
create table public.career_mail_events (
  user_id uuid references auth.users on delete cascade,
  message_id text check(message_id ~ '^[a-f0-9]{1,32}$'),
  thread_id text not null check(thread_id ~ '^[a-f0-9]{1,32}$'),
  received_at timestamptz not null,
  subject text not null check(length(subject)<=200),
  company text not null check(length(company)<=180),
  role text not null check(length(role)<=180),
  stage text check(stage in ('Applied','Assessment','Interview','Offer','Rejected')),
  state text not null default 'review' check(state in ('review','ignored','imported')),
  application_id bigint references public.career_applications on delete set null,
  primary key(user_id,message_id)
);
create index career_mail_threads on public.career_mail_events(user_id,thread_id);
create index career_mail_app on public.career_mail_events(application_id);
alter table public.career_mail_links enable row level security;
alter table public.career_mail_events enable row level security;
revoke all on public.career_mail_links, public.career_mail_events from public, anon, authenticated;
grant select(user_id,last_sync_at),insert(user_id,token_hash),delete on public.career_mail_links to authenticated;
grant select on public.career_mail_events to authenticated;
create policy own_link on public.career_mail_links for all to authenticated
  using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy own_mail on public.career_mail_events for select to authenticated
  using(user_id=(select auth.uid()));

-- Internal only. A null manual target explicitly requests a new application.
create function career_private.apply_mail(e public.career_mail_events, confident boolean, manual boolean, target bigint)
returns void language plpgsql security definer set search_path='' as $$
declare
  a public.career_applications;
  matches bigint[];
  history jsonb;
  stages text[] := array['Saved','Ready','Applied','Assessment','Interview','Offer','Rejected'];
begin
  if e.stage is null then return; end if;
  if not manual then
    select array_agg(c.id) into matches from public.career_applications c
    where c.user_id=e.user_id and (
      exists(select 1 from public.career_mail_events m where m.user_id=e.user_id
        and m.thread_id=e.thread_id and m.application_id=c.id)
      or (confident and lower(c.company)=lower(e.company) and lower(c.role)=lower(e.role)));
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
    if not manual and confident and (lower(a.company)<>lower(e.company) or lower(a.role)<>lower(e.role)) then return; end if;
    if a.status<>e.stage and (a.status in ('Rejected','Withdrawn','Offer') or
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

create function career_private.ingest_mail(p_key text,p_events jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  owner_id uuid;
  item jsonb;
  e public.career_mail_events;
begin
  if p_key is null or p_key !~ '^[a-f0-9-]{36}:[a-f0-9-]{72}$' then return false; end if;
  select user_id into owner_id from public.career_mail_links
    where token_hash=encode(sha256(convert_to(p_key,'UTF8')),'hex')
    and user_id::text=left(p_key,36) for update;
  if not found then return false; end if;
  if p_events is null then return true; end if;
  if jsonb_array_length(p_events)>200 then raise exception 'Batch too large'; end if;
  for item in select value from jsonb_array_elements(p_events) order by (value->>'at')::timestamptz loop
    insert into public.career_mail_events(user_id,message_id,thread_id,received_at,subject,company,role,stage)
      values(owner_id,item->>'id',item->>'thread',(item->>'at')::timestamptz,item->>'subject',
        btrim(item->>'company'),btrim(item->>'role'),item->>'stage')
      on conflict do nothing returning * into e;
    if found then
      perform career_private.apply_mail(e, (item->>'clear') is not distinct from 'true'
        and e.company<>'' and e.role<>'',false,null);
    end if;
  end loop;
  update public.career_mail_links set last_sync_at=now() where user_id=owner_id;
  return true;
end $$;
revoke all on function career_private.ingest_mail from public,anon,authenticated;
grant execute on function career_private.ingest_mail to anon;
create function public.ingest_career_mail(p_key text,p_events jsonb)
returns boolean language sql security invoker set search_path='' as $$
  select career_private.ingest_mail(p_key,p_events)
$$;
revoke all on function public.ingest_career_mail from public,anon,authenticated;
grant execute on function public.ingest_career_mail to anon;

create function career_private.review_mail(p_message text,p_target bigint,p_company text,p_role text,p_stage text,p_ignore boolean)
returns void language plpgsql security definer set search_path='' as $$
declare e public.career_mail_events;
begin
  select * into strict e from public.career_mail_events
    where user_id=auth.uid() and message_id=p_message and state='review' for update;
  if p_ignore then
    update public.career_mail_events set state='ignored',subject='',company='',role=''
      where user_id=e.user_id and message_id=e.message_id;
    return;
  end if;
  if p_stage is null then raise exception 'Select a stage'; end if;
  update public.career_mail_events set stage=p_stage,company=btrim(p_company),role=btrim(p_role)
    where user_id=e.user_id and message_id=e.message_id returning * into e;
  perform career_private.apply_mail(e,true,true,p_target);
end $$;
revoke all on function career_private.review_mail from public,anon,authenticated;
grant execute on function career_private.review_mail to authenticated;
create function public.review_career_mail(p_message text,p_target bigint,p_company text,p_role text,p_stage text,p_ignore boolean)
returns void language sql security invoker set search_path='' as $$
  select career_private.review_mail(p_message,p_target,p_company,p_role,p_stage,p_ignore)
$$;
revoke all on function public.review_career_mail from public,anon,authenticated;
grant execute on function public.review_career_mail to authenticated;
