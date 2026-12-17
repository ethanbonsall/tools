import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("event trigger still enables RLS after removing client execution privileges", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create function public.rls_auto_enable() returns event_trigger
    language plpgsql security definer set search_path = '' as $$
    declare command record;
    begin
      for command in select * from pg_event_trigger_ddl_commands() loop
        if command.object_type = 'table' and command.schema_name = 'public' then
          execute format('alter table %s enable row level security', command.objid::regclass);
        end if;
      end loop;
    end $$;
    create event trigger ensure_rls on ddl_command_end when tag in ('CREATE TABLE')
      execute function public.rls_auto_enable();
  `);
  await db.exec(await readFile(new URL("../supabase/migrations/014_event_trigger_privileges.sql", import.meta.url), "utf8"));
  await db.exec("create table public.example(id int)");
  const { rows } = await db.query(`
    select rowsecurity,
      has_function_privilege('anon','public.rls_auto_enable()','execute') as guest,
      has_function_privilege('authenticated','public.rls_auto_enable()','execute') as member
    from pg_tables where schemaname='public' and tablename='example'
  `);
  assert.deepEqual(rows, [{ rowsecurity: true, guest: false, member: false }]);
});
