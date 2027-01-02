-- Storage also has an owner_id column. Explicitly reference the RPC argument.
create or replace function public.account_cleanup_files(owner_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.plaid_connections where user_id=$1) then
    raise exception 'Bank cleanup pending';
  end if;
  return (select coalesce(jsonb_agg(name),'[]'::jsonb) from (
    select name from storage.objects where bucket_id='career-documents'
      and starts_with(name,$1::text || '/') order by name limit 100
  ) files);
end $$;
revoke all on function public.account_cleanup_files(uuid) from public,anon,authenticated;
grant execute on function public.account_cleanup_files(uuid) to service_role;
