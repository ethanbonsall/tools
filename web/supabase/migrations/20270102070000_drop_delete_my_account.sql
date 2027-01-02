-- Remove the direct client-callable delete_my_account() RPC so users cannot
-- bypass password re-authentication and Storage/Plaid cleanup.
-- Account deletion now runs strictly through the delete-account Edge Function.
drop function if exists public.delete_my_account();
