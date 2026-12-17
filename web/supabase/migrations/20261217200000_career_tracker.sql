-- Career & Job Tracker Phase 1: Master Experience Bank, Targeting & Application Pipeline
create table public.career_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 180),
  email text not null default '' check (char_length(email) <= 320),
  phone text not null default '' check (char_length(phone) <= 60),
  location text not null default '' check (char_length(location) <= 180),
  headline text not null default '' check (char_length(headline) <= 240),
  summary text not null default '' check (char_length(summary) <= 4000),
  links jsonb not null default '[]'::jsonb,
  experiences jsonb not null default '[]'::jsonb,
  projects jsonb not null default '[]'::jsonb,
  education jsonb not null default '[]'::jsonb,
  skills jsonb not null default '[]'::jsonb,
  certifications jsonb not null default '[]'::jsonb,
  qa_defaults jsonb not null default '[]'::jsonb,
  targeting jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.career_profiles enable row level security;
revoke all on public.career_profiles from public, anon, authenticated;
grant select, insert, update, delete on public.career_profiles to authenticated;
create policy own_career_profiles on public.career_profiles for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create table public.career_applications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  legacy_entry_id bigint,
  company text not null check (char_length(btrim(company)) between 1 and 180),
  role text not null check (char_length(btrim(role)) between 1 and 180),
  status text not null default 'Saved' check (
    status in ('Saved', 'Ready', 'Applied', 'Assessment', 'Interview', 'Offer', 'Rejected', 'Withdrawn')
  ),
  source text not null default 'Manual' check (char_length(source) <= 60),
  external_job_id text check (external_job_id is null or char_length(external_job_id) <= 240),
  job_url text not null default '' check (char_length(job_url) <= 2048),
  location text not null default '' check (char_length(location) <= 240),
  remote_type text not null default '' check (char_length(remote_type) <= 60),
  salary_min integer check (salary_min is null or salary_min >= 0),
  salary_max integer check (salary_max is null or salary_max >= 0),
  salary_currency text not null default 'USD' check (char_length(salary_currency) <= 12),
  job_description text not null default '' check (char_length(job_description) <= 40000),
  fit_score smallint check (fit_score is null or (fit_score between 0 and 100)),
  fit_reasons jsonb not null default '[]'::jsonb,
  applied_at timestamptz,
  last_activity_at timestamptz not null default now(),
  stage_history jsonb not null default '[]'::jsonb,
  resume_snapshot jsonb,
  cover_letter text not null default '' check (char_length(cover_letter) <= 20000),
  qa_answers jsonb not null default '[]'::jsonb,
  notes text not null default '' check (char_length(notes) <= 30000),
  gmail_thread_id text check (gmail_thread_id is null or char_length(gmail_thread_id) <= 240),
  last_email_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.career_applications enable row level security;
revoke all on public.career_applications from public, anon, authenticated;
grant select, insert, update, delete on public.career_applications to authenticated;
create policy own_career_applications on public.career_applications for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create index career_applications_owner_status_idx
  on public.career_applications(user_id, status, last_activity_at desc);
create unique index career_applications_external_uniq
  on public.career_applications(user_id, source, external_job_id)
  where external_job_id is not null;
