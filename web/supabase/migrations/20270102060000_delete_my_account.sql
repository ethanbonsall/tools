-- Allow an authenticated user to permanently delete their own account.
-- Deleting from auth.users cascades across every user_id foreign key.
-- Storage files (career-documents) and Plaid links are cleaned up in the API route before calling this RPC.
create or replace function public.delete_my_account()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  delete from auth.users where id = v_uid;
  return found;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
