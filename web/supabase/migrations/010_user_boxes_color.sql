-- Panel / box fill color for appearance settings
alter table public.users
  add column if not exists boxes text;

comment on column public.users.boxes is 'Panel / box surface hex color';
