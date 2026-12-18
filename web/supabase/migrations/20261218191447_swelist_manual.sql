-- Below-threshold listings retain only deduplication keys to keep them manual-only.
create table public.career_swelist (
 user_id uuid references auth.users on delete cascade,
 listing_id uuid not null,
 received date not null,
 manual_keys text[] not null check(cardinality(manual_keys) between 1 and 3),
 details jsonb check(details is null or (
   jsonb_typeof(details)='object' and details ? 'score' and jsonb_typeof(details->'score')='number'
   and (details->>'score')::numeric between 60 and 100 and octet_length(details::text)<8000)),
 primary key(user_id,listing_id)
);
create index swelist_inbox on public.career_swelist(user_id,received desc);
alter table public.career_swelist enable row level security;
revoke all on public.career_swelist from public,anon,authenticated;
grant select on public.career_swelist to authenticated;
grant select,insert,update,delete on public.career_swelist to service_role;
create policy read_own_swelist on public.career_swelist for select to authenticated
 using (user_id=(select auth.uid()));

-- Supply only manual listing identities to the discovery and PDF workers.
alter function career_private.route_daily(text,jsonb) rename to route_before_swelist;
revoke all on function career_private.route_before_swelist from public,anon,authenticated;
create function career_private.route_daily(p_ticket text,p_result jsonb)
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
 return context || jsonb_build_object('manualKeys',coalesce((
   select jsonb_agg(distinct k) from public.career_swelist s,
   unnest(s.manual_keys || array[s.listing_id::text]) k
   where s.user_id=owner_id and s.received>=current_date-45
 ),'[]'::jsonb));
end $$;
revoke all on function career_private.route_daily from public,anon,authenticated;
grant execute on function career_private.route_daily to anon;
create or replace function public.exchange_daily_discovery(p_ticket text,p_result jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select career_private.route_daily(p_ticket,p_result)
$$;
