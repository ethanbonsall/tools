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
   and (s.details->>'score')::numeric >= 70
 ),'[]'::jsonb));
end $$;
revoke all on function career_private.route_daily from public,anon,authenticated;
grant execute on function career_private.route_daily to anon;
