import { test } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const first = "00000000-0000-4000-8000-000000000001";
const second = "00000000-0000-4000-8000-000000000002";
const migrations = new URL("../supabase/migrations/", import.meta.url);

test("upgrade and enforce ownership in a disposable PostgreSQL database", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const rows = async (sql) => (await db.query(sql)).rows;
  // Simulate the pre-repository tables and Supabase's verified JWT subject.
  await db.exec(`
    create role anon;
    create role service_role;
    create role authenticated;
    create schema auth;
    grant usage on schema auth to anon, authenticated;
    create function auth.uid() returns uuid language sql stable as
      $$ select current_setting('request.jwt.claim.sub', true)::uuid $$;
    create table auth.users(id uuid primary key);
    insert into auth.users values ('${first}'), ('${second}');
    create schema storage;
    grant usage on schema storage to authenticated;
    create table storage.buckets(
      id text primary key,
      name text not null,
      public boolean not null default false,
      file_size_limit bigint,
      allowed_mime_types text[]
    );
    create table storage.objects(
      owner_id text,
      id uuid primary key default gen_random_uuid(),
      bucket_id text not null references storage.buckets(id),
      name text not null
    );
    alter table storage.objects enable row level security;
    grant select, insert, update, delete on storage.objects to authenticated;
    create function storage.foldername(name text) returns text[] language sql immutable as
      $$ select string_to_array(trim(both '/' from name), '/') $$;
  `);
  await db.exec(await readFile(new URL("../bootstrap.sql", migrations), "utf8"));
  await db.exec(`
    alter table public.users add column internal_flag boolean default false;
    create policy "Enable read access for all users" on public.users for select using (true);
    create policy "Enable read access for all users" on public.goals for select using (true);
    insert into public.goals(user_id,goal_title,hit) values ('${first}','A',false),('${second}','B',false);
    insert into public.users(user_id) values ('${first}');
    create table public.expenses(user_id uuid);
    create policy old_policy on public.todos using (true);
    grant all on all tables in schema public to anon, authenticated;
    insert into public.todos(id,user_id,priority,task_date,title) overriding system value values
      (1,'${first}',1,'2026-01-01','test'), (2,'${second}',1,'2026-01-01','test'),
      (3,'${first}',2,'2026-01-01','test');
  `);
  for (const file of (await readdir(migrations)).sort()) {
    // 000 is a historical bundle. 006 imports optional legacy finance data.
    if (!file.endsWith(".sql") || /^(000|006)_/.test(file)) continue;
    if (file.startsWith("011_")) {
      const result = await db.exec(await readFile(new URL("../preflight.sql", migrations), "utf8"));
      assert.ok(result.at(-2).rows.every(({ groups }) => Number(groups) === 0));
    }
    await db.exec(await readFile(new URL(file, migrations), "utf8"));
    if (file.startsWith("011_")) {
      await t.test("standalone privacy patch limits both legacy tables to owners", async () => {
        await db.exec("set role anon");
        for (const table of ["users", "goals"]) {
          await assert.rejects(rows("select * from " + table), { code: "42501" });
        }
        await db.exec(`set role authenticated; set request.jwt.claim.sub = '${second}'`);
        assert.deepEqual(await rows("select user_id from goals"), [{ user_id: second }]);
        assert.deepEqual(await rows("select user_id from users"), []);
        await db.exec("reset role; delete from public.users");
      });
    }
  }

  await t.test("budget plans are owner-only and cannot be reassigned",async()=>{
    await db.exec("set role anon");
    await assert.rejects(rows("select * from finance_plans"),{code:"42501"});
    await db.exec(`set role authenticated; set request.jwt.claim.sub = '${first}'; insert into finance_plans(user_id,plan) values ('${first}','{"version":1}')`);
    await assert.rejects(rows(`update finance_plans set user_id='${second}'`),{code:"42501"});
    await db.exec(`set request.jwt.claim.sub = '${second}'`);
    assert.deepEqual(await rows("select * from finance_plans"),[]);
    assert.deepEqual(await rows("update finance_plans set revision=gen_random_uuid() returning user_id"),[]);
    await db.exec("reset role");
  });
  await t.test("Plaid envelopes are private, immutable and isolated", async () => {
    const id = "77777777-7777-4777-8777-777777777777";
    const insert = "insert into plaid_connections(id,user_id,environment,envelope) values ('"+id+"','"+first+"','sandbox',repeat('x',64))";
    await db.exec("set role anon");
    await assert.rejects(rows("select * from plaid_connections"), {code:"42501"});
    await db.exec(`set role authenticated; set request.jwt.claim.sub = '${second}'`);
    await assert.rejects(rows(insert), {code:"42501"});
    await db.exec(`set request.jwt.claim.sub = '${first}'`);
    await rows(insert);
    await assert.rejects(rows("update plaid_connections set environment='production'"), {code:"42501"});
    await db.exec(`set request.jwt.claim.sub = '${second}'`);
    assert.deepEqual(await rows("select * from plaid_connections"), []);
    assert.deepEqual(await rows("delete from plaid_connections returning id"), []);
    await db.exec(`set request.jwt.claim.sub = '${first}'`);
    assert.deepEqual(await rows("delete from plaid_connections returning id"), [{id}]);
    await db.exec("reset role");
  });

  await t.test("user_credentials envelopes are private and isolated per owner", async () => {
    const insert = `insert into user_credentials(user_id,provider,envelope) values ('${first}','plaid',repeat('a',64))`;
    await db.exec("set role anon");
    await assert.rejects(rows("select * from user_credentials"), {code:"42501"});
    await db.exec(`set role authenticated; set request.jwt.claim.sub = '${second}'`);
    await assert.rejects(rows(insert), {code:"42501"});
    await db.exec(`set request.jwt.claim.sub = '${first}'`);
    await rows(insert);
    await assert.rejects(rows(`insert into user_credentials(user_id,provider,envelope) values ('${first}','other',repeat('a',64))`), {code:"23514"});
    await db.exec(`set request.jwt.claim.sub = '${second}'`);
    assert.deepEqual(await rows("select * from user_credentials"), []);
    assert.deepEqual(await rows("delete from user_credentials returning provider"), []);
    await db.exec(`set request.jwt.claim.sub = '${first}'`);
    assert.deepEqual(await rows("delete from user_credentials returning provider"), [{provider:"plaid"}]);
    await db.exec("reset role");
  });

  await t.test("career_documents metadata is private, validated, and isolated per owner", async () => {
    const insert = `insert into career_documents(user_id,kind,filename,size_bytes) values ('${first}','transcript','UNC_Transcript.pdf',1024)`;
    await db.exec("set role anon");
    await assert.rejects(rows("select * from career_documents"), {code:"42501"});
    await db.exec(`set role authenticated; set request.jwt.claim.sub = '${second}'`);
    await assert.rejects(rows(insert), {code:"42501"});
    await db.exec(`set request.jwt.claim.sub = '${first}'`);
    await rows(insert);
    await assert.rejects(rows(`insert into career_documents(user_id,kind,filename,size_bytes) values ('${first}','other','a.pdf',1024)`), {code:"23514"});
    await assert.rejects(rows(`insert into career_documents(user_id,kind,filename,size_bytes) values ('${first}','transcript','bad.txt',1024)`), {code:"23514"});
    await assert.rejects(rows(`insert into career_documents(user_id,kind,filename,size_bytes) values ('${first}','transcript','huge.pdf',9999999)`), {code:"23514"});
    await db.exec(`set request.jwt.claim.sub = '${second}'`);
    assert.deepEqual(await rows("select * from career_documents"), []);
    assert.deepEqual(await rows("delete from career_documents returning kind"), []);
    await db.exec(`set request.jwt.claim.sub = '${first}'`);
    assert.deepEqual(await rows("delete from career_documents returning kind"), [{kind:"transcript"}]);
    await db.exec("reset role");
  });

  await t.test("user theme_mode and surface_style default to system/glass and enforce constraints", async () => {
    await db.exec(`set role authenticated; set request.jwt.claim.sub = '${first}'`);
    await rows(`insert into users(user_id) values ('${first}') on conflict (user_id) do nothing`);
    assert.deepEqual(await rows(`select theme_mode, surface_style from users where user_id='${first}'`), [
      { theme_mode: "system", surface_style: "glass" },
    ]);
    await rows(`update users set theme_mode='light', surface_style='minimal' where user_id='${first}'`);
    await assert.rejects(rows(`update users set theme_mode='invalid' where user_id='${first}'`), { code: "23514" });
    await assert.rejects(rows(`update users set surface_style='invalid' where user_id='${first}'`), { code: "23514" });
    await db.exec(`set request.jwt.claim.sub = '${second}'`);
    assert.deepEqual(await rows(`select theme_mode, surface_style from users where user_id='${first}'`), []);
    await db.exec("reset role; delete from public.users");
  });

  await t.test("anonymous access and the public email lookup are disabled", async () => {
    await db.exec("set role anon");
    assert.deepEqual(await rows("select to_regprocedure('public.email_for_login(text)') as fn"), [{ fn: null }]);
    await assert.rejects(rows("select * from todos"), { code: "42501" });
    await assert.rejects(rows("select * from goal_progress"), { code: "42501" });
    await assert.rejects(rows("select * from users"), { code: "42501" });
    await assert.rejects(rows("select move_todos('[]')"), { code: "42501" });
  });

  await db.exec(`
    set role authenticated;
    set request.jwt.claim.sub = '${second}';
    insert into users(user_id,username) values(auth.uid(),'second');
    insert into accounts(user_id,name,account_type) values(auth.uid(),'B','bank');
    insert into health_daily_logs(user_id,log_date) values(auth.uid(),current_date);
    set request.jwt.claim.sub = '${first}';
  `);

  await t.test("goal progress is writable only by the owner", async () => {
    assert.deepEqual(await rows("update goals set curr_num_value=4,goal_num_val=8 returning goal_title"), [{goal_title:"A"}]);
    assert.deepEqual(await rows("delete from goals where goal_title='B' returning id"), []);
    await assert.rejects(rows(`update goals set user_id='${second}'`), {code:"42501"});
  });

  await t.test("goal history preserves legacy totals and enforces owner and tracking constraints", async () => {
    assert.deepEqual(await rows("select frequency,curr_num_value from goals"), [{frequency:"One-time",curr_num_value:4}]);
    for (const invalid of [0, 1.25, 11])
      await assert.rejects(rows(`update goals set tracking='Checkboxes', target_amount=${invalid}`), {code:"23514"});
    const log = (owner, goal, amount) => `insert into goal_progress(event_id,user_id,goal_id,logged_on,frequency,amount)
      values(gen_random_uuid(),'${owner}',${goal},current_date,'Weekly',${amount})`;
    await db.exec(log(first,1,1.25));
    await assert.rejects(rows(log(first,2,1)), {code:"23503"});
    await assert.rejects(rows(log(second,2,1)), {code:"42501"});
    await assert.rejects(rows("delete from goal_progress"), {code:"42501"});
    assert.deepEqual(await rows("select amount::float as amount from goal_progress"), [{amount:1.25}]);
    await db.exec(`set request.jwt.claim.sub = '${second}'`);
    assert.deepEqual(await rows("select * from goal_progress"), []);
    await db.exec(`set request.jwt.claim.sub = '${first}'`);
  });

  await t.test("workspace entries are private and daily checks are unique", async () => {
    await db.exec("insert into workspace_entries(user_id,section,title,day) values(auth.uid(),'games','Wordle',current_date)");
    await assert.rejects(rows("insert into workspace_entries(user_id,section,title,day) values(auth.uid(),'games','Wordle',current_date)"), { code: "23505" });
    await assert.rejects(rows("insert into workspace_entries(user_id,section,title) values(auth.uid(),'calendar','No time')"), { code: "23514" });
    await db.exec(`set request.jwt.claim.sub = '${second}'`);
    assert.deepEqual(await rows("select id from workspace_entries"), []);
    assert.deepEqual(await rows("delete from workspace_entries returning id"), []);
    await assert.rejects(rows(`insert into workspace_entries(user_id,section,title) values('${first}','ideas','Invalid')`), { code: "42501" });
    await db.exec("set role anon");
    await assert.rejects(rows("select id from workspace_entries"), { code: "42501" });
    await db.exec(`set role authenticated; set request.jwt.claim.sub = '${first}'`);
  });

  await t.test("career profiles and applications are isolated to the owner", async () => {
    await db.exec(`
      insert into career_profiles(user_id, full_name) values(auth.uid(), 'Alice');
      insert into career_applications(user_id, company, role, status, source, external_job_id)
        values(auth.uid(), 'Acme', 'Engineer', 'Applied', 'Greenhouse', 'gh-123');
    `);
    await assert.rejects(
      rows("insert into career_applications(user_id, company, role, status, source, external_job_id) values(auth.uid(), 'Acme', 'Engineer', 'Applied', 'Greenhouse', 'gh-123')"),
      { code: "23505" },
    );
    await db.exec(`set request.jwt.claim.sub = '${second}'`);
    assert.deepEqual(await rows("select user_id from career_profiles"), []);
    assert.deepEqual(await rows("select id from career_applications"), []);
    await assert.rejects(
      rows(`insert into career_applications(user_id, company, role, status) values('${first}', 'Evil', 'Role', 'Saved')`),
      { code: "42501" },
    );
    await db.exec("set role anon");
    await assert.rejects(rows("select * from career_profiles"), { code: "42501" });
    await assert.rejects(rows("select * from career_applications"), { code: "42501" });
    await db.exec(`set role authenticated; set request.jwt.claim.sub = '${first}'`);
  });

  await t.test("a broad old policy cannot expose another user's records", async () => {
    for (const table of ["users","accounts","health_daily_logs"]) {
      assert.deepEqual(await rows("select user_id from " + table), []);
    }
    assert.deepEqual(await rows("delete from todos where id=2 returning id"), []);
    await assert.rejects(rows(`update todos set user_id='${second}' where id=1`), { code: "42501" });
    await assert.rejects(rows(`insert into expenses values(auth.uid())`), { code: "42501" });
  });

  await t.test("profile upserts work without granting access to extra columns", async () => {
    await db.exec(`
      insert into users(user_id,username,email) values(auth.uid(),'first','a@example.test')
        on conflict(user_id) do update set username=excluded.username, user_id=excluded.user_id;
      update users set boxes='blue' where user_id=auth.uid();
    `);
    assert.deepEqual(await rows("select boxes from users"), [{ boxes: "blue" }]);
    await assert.rejects(rows("update users set internal_flag=true"), { code: "42501" });
  });

  await t.test("cross-owner financial and health links fail", async () => {
    await assert.rejects(rows(`insert into transactions(user_id,account_id,name,amount,date)
      values(auth.uid(),1,'item',1,current_date)`), { code: "23503" });
    await assert.rejects(rows(`insert into health_meals(user_id,daily_log_id,meal_type)
      values(auth.uid(),1,'lunch')`), { code: "23503" });
  });

  await t.test("same-owner links still support set-null and cascade deletes", async () => {
    await db.exec(`
      insert into accounts(user_id,name,account_type) values(auth.uid(),'A','bank');
      insert into transactions(user_id,account_id,name,amount,date) values(auth.uid(),2,'item',1,current_date);
      delete from accounts where id=2;
      insert into health_daily_logs(user_id,log_date) values(auth.uid(),current_date);
      insert into health_meals(user_id,daily_log_id,meal_type) values(auth.uid(),2,'lunch');
      delete from health_daily_logs where id=2;
    `);
    assert.deepEqual(await rows("select account_id from transactions"), [{ account_id: null }]);
    assert.deepEqual(await rows("select * from health_meals"), []);
  });

  await t.test("recurring transfers allow both directions but reject duplicates", async () => {
    await db.exec(`
      insert into recurring_rules(user_id,name,amount,start_date,interval_unit)
        values(auth.uid(),'transfer',10,current_date,'months');
      insert into transactions(user_id,recurring_rule_id,name,amount,date,is_income)
        values(auth.uid(),1,'out',10,current_date,false),(auth.uid(),1,'in',10,current_date,true);
    `);
    await assert.rejects(rows(`insert into transactions(user_id,recurring_rule_id,name,amount,date,is_income)
      values(auth.uid(),1,'duplicate',10,current_date,false)`), { code: "23505" });
    await db.exec("delete from recurring_rules where id=1");
    assert.deepEqual(await rows("select * from transactions where recurring_rule_id=1"), []);
  });

  await t.test("mixed-owner, missing and duplicate batches roll back, valid moves persist", async () => {
    const move = (id) => db.query("select move_todos($1::jsonb)", [JSON.stringify([
      { id: 1, priority: 2, task_date: null },
      { id, priority: 1, task_date: "2026-01-02" },
    ])]);
    for (const id of [2, 999, 1]) {
      await assert.rejects(move(id), /Task list changed/);
      assert.deepEqual(await rows("select priority,task_date::text from todos where id=1"),
        [{ priority: 1, task_date: "2026-01-01" }]);
    }
    await move(3);
    assert.deepEqual(await rows("select priority,task_date::text from todos order by id"),
      [{ priority: 2, task_date: null }, { priority: 1, task_date: "2026-01-02" }]);
  });

  await t.test("restoring a disposable database preserves task state and access policies", async () => {
    await db.exec("reset role");
    const backup = await db.dumpDataDir();
    const restored = new PGlite({ loadDataDir: backup });
    try {
      const tasks = async () => (await restored.query(
        "select priority, task_date::text from todos order by id"
      )).rows;
      assert.equal((await tasks()).length, 3);
      await restored.exec("set role anon");
      await assert.rejects(tasks(), { code: "42501" });
      await restored.exec(`set role authenticated; set request.jwt.claim.sub = '${first}'`);
      assert.deepEqual(await tasks(), [
        { priority: 2, task_date: null },
        { priority: 1, task_date: "2026-01-02" },
      ]);
      await restored.exec(`set request.jwt.claim.sub = '${second}'`);
      assert.deepEqual(await tasks(), [{ priority: 1, task_date: "2026-01-01" }]);
    } finally {
      await restored.close();
    }
  });
  await t.test("manual balances are owner-only and legacy accounts remain separate", async () => {
    await db.exec(`set role authenticated; set request.jwt.claim.sub = '${first}'`);
    const insert = (name,kind) => rows(`insert into accounts(user_id,name,account_type,starting_balance,manual_kind)
      values(auth.uid(),'${name}','debt',100,${kind}) returning id,manual_kind`);
    const [legacy] = await insert("Apple Card","null");
    assert.equal(legacy.manual_kind,null);
    const [loan] = await insert("College","'student'");
    await assert.rejects(insert("Apple Card","'student'"),{code:"23514"});
    await assert.rejects(insert("Cash","'checking'"),{code:"23514"});
    await db.exec(`set request.jwt.claim.sub = '${second}'`);
    for (const statement of ["select * from accounts","update accounts set starting_balance=0","delete from accounts"]) {
      assert.deepEqual(await rows(statement+` where id=${loan.id}`+(statement.startsWith("select")?"":" returning id")),[]);
    }
    await db.exec(`set request.jwt.claim.sub = '${first}'; delete from accounts where id in (${loan.id},${legacy.id}); reset role`);
  });

  await t.test("Jobs pairing, replay, status safety, review and revocation", async () => {
    const key = first + ":" + "a".repeat(72);
    await db.exec(`set role authenticated; set request.jwt.claim.sub = '${first}';
      insert into career_mail_links(user_id, token_hash) values(auth.uid(),encode(sha256(convert_to('${key}','UTF8')),'hex'));
      set role anon`);
    const send = async (batch, secret=key) => (await rows(`select ingest_career_mail('${secret}','${JSON.stringify(batch)}') as ok`))[0].ok;
    await assert.rejects(rows("select * from career_mail_events"),{code:"42501"});
    await assert.rejects(rows("select career_private.apply_mail(null,true,true,null)"),{code:"42501"});
    assert.equal(await send([],key.slice(0,-1)+"b"),false);
    const event = {id:"ab",thread:"aa",at:"2026-01-01",company:"Example",role:"Engineer",stage:"Applied",subject:"Received",clear:true};
    const batch = [event,{...event,id:"bc",at:"2026-01-03",clear:false,stage:"Interview",role:""},
      {...event,id:"cd",thread:"dd",clear:false,stage:null}];
    assert.ok(await send(batch));
    assert.ok(await send(batch));
    assert.ok(await send([{...event,id:"de",at:"2026-01-02",stage:"Rejected"}]));
    await db.exec(`set role authenticated;set request.jwt.claim.sub = '${second}'`);
    assert.deepEqual(await rows("select * from career_mail_events"),[]);
    assert.deepEqual(await rows("select last_sync_at from career_mail_links"),[]);
    const review = "select review_career_mail('cd',null,'New','Role','Applied',false)";
    await assert.rejects(rows(review));
    await db.exec(`set request.jwt.claim.sub = '${first}'`);
    assert.deepEqual(await rows("select status,jsonb_array_length(stage_history) n from career_applications where source='Gmail'"),[{status:"Interview",n:2}]);
    assert.equal((await rows("select * from career_mail_events where state='review'")).length,2);
    await db.exec("insert into career_applications(user_id,company,role,status,last_activity_at) values(auth.uid(),'Widget, Inc.','Software Engineer - New Grad 2027','Applied','2026-01-01'); set role anon");
    assert.ok(await send([{...event,id:"f1",thread:"f1",company:"Widget",role:"SWE",at:"2026-01-02",stage:"Rejected",clear:false}]));
    await db.exec("set role authenticated");
    assert.deepEqual(await rows("select status from career_applications where company='Widget, Inc.'"),[{status:"Rejected"}]);
    await db.exec("insert into career_applications(user_id,company,role,status,last_activity_at) values(auth.uid(),'Widget','Software Engineer','Applied','2026-01-01'); set role anon");
    assert.ok(await send([{...event,id:"f2",thread:"f2",company:"Widget",role:"Software Engineer",at:"2026-01-03",stage:"Rejected"}]));
    await db.exec("set role authenticated");
    assert.deepEqual(await rows("select state from career_mail_events where message_id='f2'"),[{state:"review"}]);
    assert.deepEqual(await rows("select status from career_applications where company='Widget'"),[{status:"Applied"}]);
    await db.exec("delete from career_applications where company like 'Widget%'");
    await db.exec("update career_applications set status='No response' where source='Gmail'; set role anon");
    assert.ok(await send([{...event,id:"ef",at:"2026-01-04",stage:"Interview"}]));
    await db.exec("set role authenticated");
    assert.equal((await rows("select status from career_applications where source='Gmail'"))[0].status,"Interview");
    await db.exec("update career_applications set status='Position closed' where source='Gmail'; set role anon");
    assert.ok(await send([{...event,id:"ff",at:"2026-01-05",stage:"Rejected"}]));
    await db.exec("set role authenticated");
    assert.equal((await rows("select status from career_applications where source='Gmail'"))[0].status,"Position closed");
    await db.exec("update career_applications set status='Accepted' where source='Gmail'; set role anon");
    assert.ok(await send([{...event,id:"fff",at:"2026-01-06",stage:"Rejected"}]));
    await db.exec("set role authenticated");
    assert.equal((await rows("select status from career_applications where source='Gmail'"))[0].status,"Accepted");
    await rows(review);
    await assert.rejects(rows(review));
    await db.exec("delete from career_mail_links where user_id=auth.uid(); set role anon");
    assert.equal(await send([]),false);
    await db.exec("reset role");
  });
  await t.test("follow-ups require owner consent, pairing and a quiet, eligible Jobs thread", async () => {
    const key = first + ":" + "c".repeat(72);
    const candidates = async (secret = key) =>
      (await rows(`select career_followup_candidates('${secret}') result`))[0].result;
    await db.exec(`reset role;
      insert into career_discovery(user_id) values('${first}');
      insert into career_mail_links(user_id,token_hash) values('${first}',encode(sha256(convert_to('${key}','UTF8')),'hex'));
      set role anon;
      select ingest_career_mail('${key}',jsonb_build_array(jsonb_build_object(
        'id','abc123','thread','abc123','stage','Applied','at',now()-interval '9 days',
        'clear',true,'subject','Received','company','Demo','role','Engineer')));`);
    assert.equal(await candidates(), null);
    await db.exec(`set role authenticated; set request.jwt.claim.sub = '${second}'`);
    assert.deepEqual(await rows("update career_mail_links set draft_followups=true returning draft_followups"),[]);
    await db.exec(`set request.jwt.claim.sub = '${first}'; update career_mail_links set draft_followups=true; set role anon`);
    assert.equal(await candidates(key.slice(0,-1)+"a"),null);
    assert.deepEqual((await candidates()).map(x=>x.message),["abc123"]);
    await db.exec("reset role;update career_discovery set employer_blocks=array['Demo'];set role anon");
    assert.deepEqual(await candidates(),[]);
    await db.exec(`reset role; update career_discovery set employer_blocks='{}';
      update career_applications set stage_history=stage_history||jsonb_build_array(jsonb_build_object(
        'note','Follow-up sent','stage','Applied','at',now())) where company='Demo'; set role anon`);
    assert.deepEqual(await candidates(),[]);
    await db.exec(`reset role;delete from career_mail_events where message_id='abc123';delete from career_applications where company='Demo';
      delete from career_discovery where user_id='${first}';delete from career_mail_links where user_id='${first}'`);
  });

  await t.test("silent applications age once, with recent replies and terminal decisions protected",async()=>{
    await db.exec(`reset role;
      insert into career_discovery(user_id,enabled) values('${first}',true);
      insert into career_applications(user_id,company,role,status,last_activity_at,last_email_at)
      select '${first}','Timing',stage,stage,now()-interval '32 days',
        case when stage='Interview' then now()-interval '2 days' end
      from unnest(array['Applied','Assessment','Interview','Accepted','Saved','Offer']) stage;
      select career_private.mark_silent(); select career_private.mark_silent();`);
    assert.deepEqual(await rows("select role,jsonb_array_length(stage_history) as n from career_applications where company='Timing' and status='No response' order by role"),[{role:'Applied',n:1},{role:'Assessment',n:1}]);
    await db.exec("set role authenticated");
    await assert.rejects(rows("select career_private.mark_silent()"),{code:"42501"});
    await db.exec(`reset role;delete from career_applications where company='Timing';delete from career_discovery where user_id='${first}'`);
  });
  await t.test("newsletter jobs are owner-only and enforce the score threshold",async()=>{
    await db.exec(`reset role;insert into career_swelist values('${first}','${first}',current_date,'{manual}','{"score":60}');`);
    await assert.rejects(rows(`insert into career_swelist values('${first}','${second}',current_date,'{manual}','{"score":59}')`));
    await db.exec(`set role authenticated;set request.jwt.claim.sub='${second}'`);
    assert.deepEqual(await rows("select * from career_swelist"),[]);
    await db.exec(`set request.jwt.claim.sub='${first}'`);
    assert.equal((await rows("select * from career_swelist")).length,1);
    await assert.rejects(rows("delete from career_swelist"),{code:"42501"});
    await db.exec("set role anon");
    await assert.rejects(rows("select * from career_swelist"),{code:"42501"});
    await db.exec("reset role");
  });
  await t.test("daily discovery is owner-only, tickets expire and successful runs cannot replay",async()=>{
    let key="a".repeat(72);
    await db.exec(`reset role;
      insert into career_discovery(user_id) values('${first}');
      insert into career_private.discovery_requests(user_id,digest,issued_at)
       values('${first}',encode(sha256(convert_to('${key}','UTF8')),'hex'),now()-interval '4 minutes');
      set role anon`);
    const exchange=async (result="null",ticket=key)=>(await rows(`select exchange_daily_discovery('${ticket}',${result}) as v`))[0].v;
    assert.equal(await exchange(),null);
    await assert.rejects(rows("select career_private.dispatch_discovery()"),{code:"42501"});
    await assert.rejects(rows("select * from career_shortlists"),{code:"42501"});
    await db.exec("reset role;update career_private.discovery_requests set issued_at=now();set role anon");
    assert.equal(await exchange("null","b".repeat(72)),null);
    await db.exec("reset role;update career_private.discovery_requests set dispatch_digest=digest,digest=null;set role anon");
    assert.equal(await exchange(),null);
    const authorize=()=> rows(`select authorize_discovery_dispatch('${key}') ticket`);
    await assert.rejects(authorize(),{code:"42501"});
    await db.exec("set role service_role");
    const [{ticket}]=await authorize();
    assert.equal((await authorize())[0].ticket,null);
    await db.exec("set role anon");
    assert.equal(await exchange(),null);
    key=ticket;
    const save=`'{"jobs":[],"errors":[],"sources":2}'`;
    assert.equal(await exchange(save),null);
    await db.exec(`reset role;
      insert into career_swelist values ('${first}','${second}',current_date,'{sample}','{"score":70}'),
        ('${second}','${first}',current_date,'{other}','{"score":88}');
      set role anon;`);
    const context=await exchange();
    assert.equal(context.region,"us");
    assert.deepEqual(context.newsletter.map(j=>j.details.score),[70]);
    assert.deepEqual(context.employerBlocks,[]);
    assert.ok(!JSON.stringify(context).includes("Alice"));
    assert.equal(await exchange(),null);
    assert.equal(context.profile.user_id,first);
    assert.equal(context.profile.qa_defaults,undefined);
    assert.equal(context.profile.email,undefined);
    const big={sources:2,errors:[],jobs:Array.from({length:31},(_,i)=>({externalId:String(i),fitMethod:"gemini"}))};
    assert.equal(await exchange("'"+JSON.stringify(big)+"'"),true);
    assert.equal(await exchange(save),null);
    await db.exec(`set role authenticated; set request.jwt.claim.sub='${second}'`);
    assert.deepEqual(await rows("select * from career_shortlists"),[]);
    assert.deepEqual(await rows("update career_discovery set enabled=false returning user_id"),[]);
    await db.exec(`set request.jwt.claim.sub='${first}'`);
    assert.equal((await rows("select * from career_shortlists"))[0].jobs.length,31);
    await db.exec(`reset role;
      insert into career_private.discovery_requests(user_id,digest,refresh_today)
      values('${first}',encode(sha256(convert_to('${key}','UTF8')),'hex'),true);
      set role anon`);
    assert.equal((await exchange()).recent.length,0);
    const rerun={jobs:[{externalId:"0",fitMethod:"gemini",fitScore:81}],assessed:["0","1"],sources:3,errors:[],stats:{matched:1,evaluated:2}};
    const decisions=[{externalId:"1",stage:"gemini",reason:"skills",review:{modelScore:82,score:0,note:"Missing required tool"}}];
    assert.equal(await exchange("'"+JSON.stringify({...rerun,decisions})+"'"),true);
    await assert.rejects(rows("select * from career_private.discovery_reviews"),{code:"42501"});
    await db.exec("set role authenticated");
    await assert.rejects(rows("select * from career_private.discovery_reviews"),{code:"42501"});
    await db.exec("reset role");
    assert.deepEqual(await rows("select user_id,decisions from career_private.discovery_reviews"),[{user_id:first,decisions}]);
    await db.exec("set role authenticated");
    const refreshed=(await rows("select jobs from career_shortlists"))[0].jobs;
    assert.equal(refreshed.length,30);
    assert.equal(refreshed[0].fitScore,81);
    assert.equal(refreshed.some(j=>j.externalId==="1"),false);
    assert.deepEqual((await rows("select last_scan from career_discovery"))[0].last_scan,rerun.stats);
    await assert.rejects(rows("delete from career_shortlists"),{code:"42501"});
    await assert.rejects(rows("update career_discovery set employer_blocks='{}'"),{code:"42501"});
    await assert.rejects(rows("update career_shortlists set review_forms='{}'"),{code:"42501"});
    assert.equal((await rows("update career_discovery set enabled=false returning enabled"))[0].enabled,false);
    await db.exec("reset role");
  });
  await t.test("manual queue refresh is owner-only, incremental and does not replace an active request",async()=>{
    await db.exec("reset role;create schema if not exists net;create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer) returns bigint language sql as $$select 1::bigint$$; update career_discovery set enabled=true;set role anon");
    const refresh=()=>rows("select refresh_career_queue() ok");
    await assert.rejects(refresh(),{code:"42501"});
    await db.exec("set role authenticated;set request.jwt.claim.sub='00000000-0000-4000-8000-000000000002'");
    assert.deepEqual(await refresh(),[{ok:false}]);
    await db.exec("set request.jwt.claim.sub='00000000-0000-4000-8000-000000000001'");
    assert.deepEqual(await refresh(),[{ok:true}]);
    assert.deepEqual(await refresh(),[{ok:false}]);
    await db.exec("reset role");
    assert.deepEqual(await rows("select user_id,refresh_today from career_private.discovery_requests"),[{user_id:first,refresh_today:false}]);
    await db.exec("delete from career_private.discovery_requests");
  });
  await t.test("daily drafts require owner opt-in, a fresh ticket and a matching shortlist entry",async()=>{
    const token="f".repeat(72);
    await db.exec(`reset role;
      update career_shortlists set jobs='[{"externalId":"listed"}]';
      update career_discovery set enabled=true;
      insert into career_private.discovery_requests(user_id,resume_day,digest)
        select user_id,run_day,encode(sha256(convert_to('${token}','UTF8')),'hex') from career_shortlists;
      set role anon`);
    const exchange=async(result="null")=>(await rows(`select exchange_daily_discovery('${token}',${result}) as v`))[0].v;
    assert.equal(await exchange(),null);
    await assert.rejects(rows("select * from career_daily_resumes"),{code:"42501"});
    await db.exec("reset role;update career_discovery set daily_resumes=true;set role anon");
    const request=await exchange();
    assert.equal(request.profile.full_name,"Alice");
    assert.deepEqual(request.employerBlocks,[]);
    assert.equal(request.profile.qa_defaults,undefined);
    assert.equal(await exchange(),null);
    const draft={externalId:"listed",description:"a".repeat(200),pdf:"JVBERi0x",snapshot:{mode:"posting"}};
    const batch="'"+JSON.stringify({drafts:[draft,{...draft,externalId:"other"}]})+"'";
    assert.equal(await exchange(batch),true);
    assert.equal(await exchange(batch),null);
    await db.exec(`set role authenticated;set request.jwt.claim.sub='${second}'`);
    assert.deepEqual(await rows("select * from career_daily_resumes"),[]);
    await db.exec(`set request.jwt.claim.sub='${first}'`);
    assert.deepEqual(await rows("select external_id from career_daily_resumes"),[{external_id:"listed"}]);
    await assert.rejects(rows("delete from career_daily_resumes"),{code:"42501"});
    // A new layout can replace a legacy draft without losing it on failed runs.
    const refresh=()=>db.exec(`reset role;
      insert into career_private.discovery_requests(user_id,resume_day,digest)
        select user_id,run_day,encode(sha256(convert_to('${token}','UTF8')),'hex') from career_shortlists;
      set role anon`);
    await refresh();
    assert.equal((await exchange()).jobs.length,1);
    assert.equal(await exchange(`'{"drafts":[]}'`),true);
    await refresh();
    assert.equal((await exchange()).jobs.length,1);
    draft.snapshot.layoutVersion=2;
    assert.equal(await exchange("'"+JSON.stringify({drafts:[draft]})+"'"),true);
    await refresh();
    assert.deepEqual((await exchange()).jobs,[]);
    await db.exec("reset role");
  });

  await t.test("suggestions can be submitted by any member and read/deleted only by admin", async () => {
    const admin = "7717bda8-8ec1-4e9a-b60d-d44b11780730";
    await db.exec(`reset role; insert into auth.users values ('${admin}')`);
    await db.exec("set role anon");
    await assert.rejects(rows("select * from suggestions"), { code: "42501" });
    await assert.rejects(
      rows(`insert into suggestions(user_id, description) values ('${first}', 'anon try')`),
      { code: "42501" },
    );

    await db.exec(`set role authenticated; set request.jwt.claim.sub = '${first}'`);
    await rows(`insert into suggestions(user_id, description) values ('${first}', 'Add keyboard shortcuts')`);
    await assert.rejects(
      rows(`insert into suggestions(user_id, description) values ('${second}', 'Spoofed user')`),
      { code: "42501" },
    );
    assert.deepEqual(await rows("select * from suggestions"), []);
    assert.deepEqual(await rows("delete from suggestions returning id"), []);

    await db.exec(`set request.jwt.claim.sub = '${admin}'`);
    const all = await rows("select user_id, description from suggestions");
    assert.deepEqual(all, [{ user_id: first, description: "Add keyboard shortcuts" }]);
    const removed = await rows("delete from suggestions returning description");
    assert.deepEqual(removed, [{ description: "Add keyboard shortcuts" }]);
    await db.exec("reset role");
  });

  await t.test("users.dismissed_guides syncs per account and cannot be read or changed by another user", async () => {
    await db.exec(`set role authenticated; set request.jwt.claim.sub = '${first}'`);
    await rows(`insert into users(user_id) values ('${first}') on conflict (user_id) do nothing`);
    assert.deepEqual(
      await rows(`select dismissed_guides from users where user_id='${first}'`),
      [{ dismissed_guides: [] }],
    );
    await rows(`update users set dismissed_guides = array['home','career'] where user_id='${first}'`);
    await db.exec(`set request.jwt.claim.sub = '${second}'`);
    assert.deepEqual(
      await rows(`select dismissed_guides from users where user_id='${first}'`),
      [],
    );
    assert.deepEqual(
      await rows(`update users set dismissed_guides = array[]::text[] where user_id='${first}' returning user_id`),
      [],
    );
    await db.exec(`set role anon`);
    await assert.rejects(rows("select dismissed_guides from users"), { code: "42501" });
    await db.exec(`set role authenticated; set request.jwt.claim.sub = '${first}'`);
    assert.deepEqual(
      await rows(`select dismissed_guides from users where user_id='${first}'`),
      [{ dismissed_guides: ["home", "career"] }],
    );
    await db.exec("reset role");
  });

  await t.test("Storage career-documents bucket enforces owner-only RLS for files", async () => {
    await db.exec("reset role");
    const [bucket] = await rows(`select public, file_size_limit, allowed_mime_types from storage.buckets where id='career-documents'`);
    assert.equal(bucket.public, false);
    assert.equal(Number(bucket.file_size_limit), 5242880);
    assert.deepEqual(bucket.allowed_mime_types, ["application/pdf"]);

    await db.exec(`set role authenticated; set request.jwt.claim.sub = '${first}'`);
    await rows(`insert into storage.objects(bucket_id, name) values ('career-documents', '${first}/transcript.pdf')`);
    // User A cannot upload into User B's folder.
    await assert.rejects(
      rows(`insert into storage.objects(bucket_id, name) values ('career-documents', '${second}/transcript.pdf')`),
      { code: "42501" },
    );

    // User B cannot list, update, rename into own folder, or delete User A's file.
    await db.exec(`set request.jwt.claim.sub = '${second}'`);
    assert.deepEqual(await rows(`select name from storage.objects where bucket_id='career-documents'`), []);
    assert.deepEqual(
      await rows(`update storage.objects set name='${second}/stolen.pdf' where name='${first}/transcript.pdf' returning name`),
      [],
    );
    assert.deepEqual(
      await rows(`delete from storage.objects where name='${first}/transcript.pdf' returning name`),
      [],
    );
    await assert.rejects(
      rows(`insert into storage.objects(bucket_id, name) values ('career-documents', '${first}/spoof.pdf')`),
      { code: "42501" },
    );

    // Anonymous role has no access to Storage objects.
    await db.exec("set role anon");
    await assert.rejects(rows(`select name from storage.objects`), { code: "42501" });

    // Owner A can still read and delete their own file.
    await db.exec(`set role authenticated; set request.jwt.claim.sub = '${first}'`);
    assert.deepEqual(
      await rows(`select name from storage.objects where bucket_id='career-documents'`),
      [{ name: `${first}/transcript.pdf` }],
    );
    assert.deepEqual(
      await rows(`delete from storage.objects where name='${first}/transcript.pdf' returning name`),
      [{ name: `${first}/transcript.pdf` }],
    );
    await db.exec("reset role");
  });

  await t.test("direct delete_my_account RPC is removed and auth.users deletion cascades only the deleted user", async () => {
    await db.exec("reset role");
    assert.deepEqual(
      await rows("select to_regprocedure('public.delete_my_account()') as fn"),
      [{ fn: null }],
    );
    await db.exec(`insert into public.todos(id,user_id,priority,task_date,title) overriding system value values (100,'${first}',1,'2026-01-02','bye'), (101,'${second}',1,'2026-01-02','keep')`);
    await db.exec(`insert into public.plaid_connections values(gen_random_uuid(),'${first}','sandbox',repeat('x',64),now())`);
    await assert.rejects(rows(`delete from auth.users where id='${first}'`), /Bank cleanup pending/);
    await db.exec(`delete from public.plaid_connections where user_id='${first}';
      insert into storage.objects(bucket_id,name) values ('career-documents','${first}/nested/test.pdf')`);
    await assert.rejects(rows(`delete from auth.users where id='${first}'`), /File cleanup pending/);
    await db.exec(`delete from storage.objects where name='${first}/nested/test.pdf';
      alter table public.expenses add column id bigint;
      insert into public.expenses values ('${first}',1),('${second}',2);
      set role authenticated;set request.jwt.claim.sub='${first}'`);
    await assert.rejects(rows('select public.delete_my_account()'),{code:'42883'});
    await assert.rejects(rows(`select public.account_cleanup_files('${second}')`),{code:'42501'});
    assert.deepEqual(await rows("select public.export_restricted_records('expenses',0) as r"),[{r:[{user_id:first,id:1}]}]);
    await assert.rejects(rows("select public.export_restricted_records('user_credentials',0)"));
    await db.exec("reset role");
    // Admin deletion of User A cascades only User A's rows; User B stays intact.
    await db.exec(`delete from auth.users where id = '${first}'`);
    assert.deepEqual(await rows(`select id from auth.users where id='${first}'`), []);
    assert.deepEqual(await rows(`select id from auth.users where id='${second}'`), [{ id: second }]);
    assert.deepEqual(await rows(`select id from expenses order by id`), [{id:2}]);
    assert.deepEqual(await rows(`select title from public.todos where user_id='${first}'`), []);
    assert.ok((await rows(`select title from public.todos where user_id='${second}'`)).length >= 1);
  });
});
