alter table public.career_applications
  drop constraint career_applications_status_check,
  add constraint career_applications_status_check check (
    status in ('Saved','Ready','Applied','Assessment','Interview','Offer','Rejected','Withdrawn','Position closed','No response')
  );
alter table public.career_mail_events
  drop constraint career_mail_events_stage_check,
  add constraint career_mail_events_stage_check check (
    stage in ('Applied','Assessment','Interview','Offer','Rejected','Position closed','No response')
  );

-- A later response can reopen a silent application. A closed opening stays closed.
create or replace function career_private.apply_mail(e public.career_mail_events, confident boolean, manual boolean, target bigint)
returns void language plpgsql security definer set search_path='' as $$
declare
  a public.career_applications;
  matches bigint[];
  history jsonb;
  stages text[] := array['Saved','Ready','Applied','No response','Assessment','Interview','Offer','Rejected','Position closed'];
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
    if a.status<>e.stage and (a.status in ('Rejected','Withdrawn','Offer','Position closed') or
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
