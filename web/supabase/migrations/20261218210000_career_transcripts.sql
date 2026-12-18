-- Private per-user career document metadata (transcripts) and Supabase Storage bucket.
-- Files are stored privately under <user_id>/transcript.pdf with strict owner-only RLS.
-- No public URLs are created; all browser access goes through /api/career/transcript.
create table public.career_documents (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('transcript')),
  filename text not null check (length(filename) between 5 and 120 and filename ~* '\.pdf$'),
  size_bytes integer not null check (size_bytes between 5 and 5242880),
  updated_at timestamptz not null default now(),
  primary key (user_id, kind)
);

alter table public.career_documents enable row level security;
revoke all on public.career_documents from public, anon, authenticated;
grant select, insert, update, delete on public.career_documents to authenticated;

create policy career_documents_owner on public.career_documents for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Guard storage schema operations so disposable PostgreSQL tests without Supabase Storage succeed.
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'storage' and table_name = 'buckets'
  ) then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('career-documents', 'career-documents', false, 5242880, array['application/pdf'])
    on conflict (id) do update set
      public = false,
      file_size_limit = 5242880,
      allowed_mime_types = array['application/pdf'];
  end if;

  if exists (
    select 1 from information_schema.tables
    where table_schema = 'storage' and table_name = 'objects'
  ) then
    execute 'drop policy if exists career_docs_owner_select on storage.objects';
    execute 'drop policy if exists career_docs_owner_insert on storage.objects';
    execute 'drop policy if exists career_docs_owner_update on storage.objects';
    execute 'drop policy if exists career_docs_owner_delete on storage.objects';

    execute $p$
      create policy career_docs_owner_select on storage.objects
        for select to authenticated
        using (bucket_id = 'career-documents' and (storage.foldername(name))[1] = (select auth.uid())::text)
    $p$;
    execute $p$
      create policy career_docs_owner_insert on storage.objects
        for insert to authenticated
        with check (bucket_id = 'career-documents' and (storage.foldername(name))[1] = (select auth.uid())::text)
    $p$;
    execute $p$
      create policy career_docs_owner_update on storage.objects
        for update to authenticated
        using (bucket_id = 'career-documents' and (storage.foldername(name))[1] = (select auth.uid())::text)
        with check (bucket_id = 'career-documents' and (storage.foldername(name))[1] = (select auth.uid())::text)
    $p$;
    execute $p$
      create policy career_docs_owner_delete on storage.objects
        for delete to authenticated
        using (bucket_id = 'career-documents' and (storage.foldername(name))[1] = (select auth.uid())::text)
    $p$;
  end if;
end $$;
