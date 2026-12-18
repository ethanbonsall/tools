-- Persist color mode (system/dark/light) and surface style (minimal/glass) per user.
-- Defaults to system color mode and soft glass across all pages and devices.
alter table public.users
  add column if not exists theme_mode text not null default 'system'
    check (theme_mode in ('system', 'dark', 'light')),
  add column if not exists surface_style text not null default 'glass'
    check (surface_style in ('minimal', 'glass'));

grant select (theme_mode, surface_style),
      insert (theme_mode, surface_style),
      update (theme_mode, surface_style)
  on public.users to authenticated;
