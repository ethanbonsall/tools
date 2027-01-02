// Never forward plaintext records or database errors to stdout/stderr.
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { readMessage, decrypt } from "openpgp";
import { PGlite } from "@electric-sql/pglite";
import { privateKey } from "./keys.mjs";

let stage = "reading archive";
const name = value => '"' + String(value).replaceAll('"', '""') + '"';
const matches = (condition) => { if (!condition) throw new Error("verification failed"); };

async function verify() {
  const path = process.argv[2];
  const encrypted = await readFile(path);
  matches(createHash("sha256").update(encrypted).digest("hex") ===
    (await readFile(path + ".sha256", "utf8")).split(/\s/)[0]);
  stage = "decrypting with login Keychain";
  const key = await privateKey();
  const { data } = await decrypt({
    message: await readMessage({ binaryMessage: encrypted }),
    decryptionKeys: key, format: "utf8",
  });
  stage = "opening isolated database";
  const db = new PGlite();
  try {
    await db.exec(`
      create schema auth;
      create role anon;
      create role authenticated;
      create role service_role;
      create table auth.users (id uuid primary key);
      grant usage on schema auth to authenticated,anon;
      create function auth.uid() returns uuid language sql stable as
        $$ select current_setting('request.jwt.claim.sub', true)::uuid $$;
      create temporary table snapshot(payload jsonb);
    `);
    await db.query("insert into snapshot values ($1::jsonb)", [data]);
    const rows = async (q, values = []) => (await db.query(q, values)).rows;
    const [meta] = await rows("select payload->'schema' as tables, payload->>'timestamp' as stamp, payload->>'version' as version from snapshot");
    matches(meta.version === "1" && [16,17].includes(meta.tables.length));
    let total = 0;
    for (const table of meta.tables) {
      stage = "restoring " + table.relname;
      const t = name(table.relname);
      const columns = table.columns.map(c => {
        matches(/^(time without time zone|bigint|integer|smallint|text|boolean|uuid|numeric|date|real|double precision|timestamp with time zone|date\[\])$/.test(c.type));
        return name(c.name) + " " + c.type + (c.required ? " not null" : "");
      });
      await db.exec("create table public." + t + "(" + columns.join(",") + ")");
      await db.query(`insert into public.${t}
        select r.* from snapshot, lateral jsonb_populate_recordset(null::public.${t},
          coalesce(nullif(payload->'rows'->$1::text,'null'::jsonb),'[]'::jsonb)) r`, [table.relname]);
      const [result] = await rows(`
        select count(*)::int as count, (
          select coalesce(jsonb_agg(v order by v), '[]'::jsonb)
          from snapshot, jsonb_array_elements(coalesce(nullif(payload->'rows'->$1::text,'null'::jsonb),'[]'::jsonb)) v
        ) = coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)), '[]'::jsonb) as identical
        from public.${t} t`, [table.relname]);
      matches(result.identical);
      total += result.count;
      await db.exec(`insert into auth.users select distinct user_id from public.${t} where user_id is not null on conflict do nothing`);
    }
    console.log("Verified exact data round trip:", meta.stamp, meta.tables.length, "tables,", total, "records");
    // Rehearse on a disposable clone. Identity placeholders preserve foreign
    // keys without copying Auth secrets or granting any real user access.
    for (const foreign of [false, true]) {
      for (const table of meta.tables) {
        const t = name(table.relname);
        stage = "checking constraints on " + table.relname;
        for (const c of table.constraints ?? []) {
          if ((c.type === "f") !== foreign || !["p","u","c","f"].includes(c.type)) continue;
          await db.exec(`alter table public.${t} add constraint ${name(c.name)} ${c.definition}`);
        }
        if (foreign) continue;
        // Composite foreign keys can reference standalone unique indexes.
        // The recurring entry index is installed with its guard below.
        for (const definition of table.indexes ?? []) {
          if (!definition.startsWith("CREATE UNIQUE INDEX ") ||
              definition.includes("recurring_entry_per_direction")) continue;
          await db.exec(definition.replace("CREATE UNIQUE INDEX ", "CREATE UNIQUE INDEX IF NOT EXISTS "));
        }
        for (const [role, privilege] of table.grants ?? []) {
          if (!["anon", "authenticated", "PUBLIC"].includes(role)) continue;
          if (!["SELECT","INSERT","UPDATE","DELETE","REFERENCES","TRIGGER","TRUNCATE"].includes(privilege)) continue;
          await db.exec(`grant ${privilege} on public.${t} to ${role === "PUBLIC" ? "public" : name(role)}`);
        }
        for (const [role, privilege, column] of table.column_grants ?? []) {
          if (role === "authenticated" && ["SELECT","INSERT","UPDATE"].includes(privilege)) {
            await db.exec(`grant ${privilege} (${name(column)}) on public.${t} to authenticated`);
          }
        }
        if (table.relrowsecurity) await db.exec("alter table public." + t + " enable row level security");
        for (const policy of table.policies ?? []) {
          const roles = policy.roles.map(r => r === "public" ? "public" : name(r)).join(",");
          await db.exec(`create policy ${name(policy.policyname)} on public.${t} as ${policy.permissive}
            for ${policy.cmd} to ${roles}
            ${policy.qual ? "using ("+policy.qual+")" : ""}
            ${policy.with_check ? "with check ("+policy.with_check+")" : ""}`);
        }
      }
    }
    const migrated = meta.tables.find(t => t.relname === "transactions").columns.some(c => c.name === "occurrence_guard");
    if (!migrated) {
      stage = "rehearsing migration 012";
      await db.exec(await readFile(new URL("../../web/supabase/migrations/012_account_isolation.sql", import.meta.url), "utf8"));
    }
    stage = "verifying historical recurring entries";
    const countSQL = "select count(*)::int as n from public.transactions";
    const before = (await rows(countSQL))[0].n;
    const guard = await readFile(new URL("../../web/supabase/migrations/013_recurring_uniqueness.sql", import.meta.url), "utf8");
    await db.exec(migrated ? guard.slice(guard.indexOf("create unique index")) : guard);
    matches(before === (await rows(countSQL))[0].n);
    const testInsert = `insert into public.transactions(id, user_id, name, amount, date, is_income, recurring_rule_id, detached)
      select -100, user_id, name, amount, date, is_income, recurring_rule_id, false from public.transactions
      where recurring_rule_id is not null and not detached and occurrence_guard is null limit 1`;
    const [historical] = await rows("select count(*)::int as n from public.transactions where recurring_rule_id is not null and not detached and occurrence_guard is null");
    let blocked = historical.n === 0;
    try { await db.exec(testInsert); } catch (err) { blocked = err.code === "23505"; }
    matches(blocked);
    await db.exec(await readFile(new URL("../../web/supabase/migrations/014_event_trigger_privileges.sql", import.meta.url), "utf8"));
    const [result] = await rows(`select count(*)::int as tables from pg_tables where schemaname='public' and rowsecurity`);
    matches(result.tables === meta.tables.length);
    await db.exec("set role authenticated; set request.jwt.claim.sub='00000000-0000-4000-8000-000000000001'");
    for (const t of meta.tables) {
      if (["expenses","subscriptions"].includes(t.relname)) continue;
      stage = "testing owner isolation on " + t.relname;
      const [row] = await rows(`select count(*)::int as leaked from public.${name(t.relname)} where user_id is distinct from auth.uid()`);
      matches(row.leaked === 0);
    }
    console.log("Duplicate prevention and synthetic account isolation passed in memory.");
  } finally {
    await db.close();
  }
}
verify().catch(err => {
  console.error("Stopped at", stage, "code", err.code ?? err.name);
  process.exitCode = 1;
});
