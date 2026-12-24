-- User-initiated scans append to the scheduled queue using the same one-time worker ticket.
create function career_private.queue_refresh()
returns boolean language plpgsql security definer set search_path='' as $$
declare
 owner_id uuid := auth.uid();
begin
 if owner_id is null then return false; end if;
 perform 1 from public.career_discovery d where d.user_id=owner_id and d.enabled for update;
 if not found then return false; end if;
 if career_private.dispatch_discovery(owner_id) <> 1 then return false; end if;
 -- Reuse previous results, even if a later feed omits them. Admin rescoring remains separate.
 update career_private.discovery_requests set refresh_today=false where user_id=owner_id and resume_day is null;
 return true;
end $$;
revoke all on function career_private.queue_refresh from public,anon,authenticated;
grant execute on function career_private.queue_refresh to authenticated;
create function public.refresh_career_queue()
returns boolean language sql security invoker set search_path='' as $$
 select career_private.queue_refresh()
$$;
revoke all on function public.refresh_career_queue from public,anon,authenticated;
grant execute on function public.refresh_career_queue to authenticated;
