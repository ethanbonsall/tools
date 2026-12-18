-- Existing accounts (including Apple Card) remain unchanged and unclassified.
alter table public.accounts add column manual_kind text,
  add constraint manual_account_kind_valid check (
    manual_kind is null or (
      length(btrim(name)) between 1 and 100 and lower(btrim(name)) <> 'apple card'
      and starting_balance between -99999999999.99 and 99999999999.99
      and starting_balance = round(starting_balance, 2)
      and ((account_type = 'bank' and manual_kind in ('checking','savings','cash'))
        or (account_type = 'debt' and manual_kind in ('student','auto','mortgage','card','loan')))
    )
  );
