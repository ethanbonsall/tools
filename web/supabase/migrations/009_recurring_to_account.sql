-- Destination account for recurring rules (supports from → to transfers)
alter table public.recurring_rules
  add column if not exists to_account_id bigint references public.accounts(id) on delete set null;

comment on column public.recurring_rules.account_id is
  'Source account money is taken from (optional)';
comment on column public.recurring_rules.to_account_id is
  'Destination account money is added to (optional)';
