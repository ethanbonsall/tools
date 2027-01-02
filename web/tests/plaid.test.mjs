import { test } from "node:test";
import assert from "node:assert/strict";
import { bankService, settings } from "../lib/plaidServer.ts";
import { appleStatement } from "../lib/appleCard.ts";

test("Wallet CSV handles quotes, payments, invalid dates and bad amounts", () => {
  const header =
    "\ufeffTransaction Date,Clearing Date,Description,Merchant,Category,Type,Amount (USD),Purchased By\r\n";
  const row =
    '2/12/2026,02/13/2026,STORE,"Cafe, ""North""",Food,Purchase,12.52,A';
  const result = appleStatement(
    header + row + "\r\n2/14/2026,,Payment,,,Payment,-10.00,A",
  );
  assert.equal(result[0].amount, -10);
  assert.equal(result[1].name, 'Cafe, "North"');
  assert.equal(result[1].date, "2026-02-12");
  for (const bad of [
    row.replace("2/12", "2/31"),
    row.replace("12.52", ""),
    row.replace("12.52", "12x"),
  ])
    assert.throws(() => appleStatement(header + bad));
});

test("Plaid configuration fails closed", () => {
  Object.assign(process.env, {
    PLAID_CLIENT_ID: "fixture",
    PLAID_SECRET: "fixture",
    PLAID_ALLOWED_USER_IDS: "alice",
    PLAID_TOKEN_KEY: "1".repeat(64),
    PLAID_ENV: "production",
    PLAID_REDIRECT_URI: "",
  });
  assert.equal(settings("alice"), null);
  process.env.PLAID_REDIRECT_URI = "https://tools.ethanbonsall.com/finances";
  assert.equal(settings("bob"), null);
  assert.equal(settings("alice").mode, "production");
});

test("Link exchange, encrypted storage, duplicate cleanup, delayed transactions, reauth and removal", async (t) => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.example";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
  const config = {
    mode: "sandbox",
    key: Buffer.alloc(32, 42),
    client_id: "example",
    secret: "fixture",
  };
  const service = bankService(config, "alice", "jwt");
  const other = bankService(config, "bob", "jwt2");
  let row,
    issue,
    serial = 0;
  const removed = [];
  const accounts = [
    {
      account_id: "private-id",
      name: "Checking",
      mask: "1234",
      type: "depository",
      balances: { current: 22, iso_currency_code: "USD" },
    },
  ];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const body = JSON.parse(options.body || "{}");
    const { hostname, pathname } = new URL(url);
    if (hostname === "db.example") {
      assert.equal(options.headers.Authorization, "Bearer jwt");
      if (options.method === "POST") row = body;
      if (options.method === "DELETE") row = undefined;
      return Response.json(row ? [row] : []);
    }
    assert.equal(hostname, "sandbox.plaid.com");
    switch (pathname) {
      case "/link/token/create":
        if (body.access_token) assert.equal(body.access_token, "sensitive-1");
        else assert.deepEqual(body.products, ["transactions"]);
        return Response.json({ link_token: "link-test" });
      case "/item/public_token/exchange":
        return Response.json({ access_token: "sensitive-" + ++serial });
      case "/accounts/get":
        return Response.json({
          accounts,
          item: { institution_id: "bank-id", institution_name: "Bank Name" },
        });
      case "/transactions/get":
        if (issue === "paged") {
          const offset = body.options.offset;
          assert.equal(body.options.count, 500);
          return Response.json({
            accounts,
            total_transactions: 501,
            transactions: Array.from(
              { length: offset === 0 ? 500 : 1 },
              (_, i) => ({
                transaction_id: String(offset + i),
                account_id: "private-id",
                name: "Activity",
                date: "2026-12-15",
                amount: 1,
                iso_currency_code: "USD",
                pending: false,
                personal_finance_category:
                  offset === 500
                    ? {
                        primary: "LOAN_PAYMENTS",
                        detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
                      }
                    : {
                        primary: "FOOD_AND_DRINK",
                        detailed: "FOOD_AND_DRINK_COFFEE",
                      },
              }),
            ),
          });
        }
        return issue
          ? Response.json({ error_code: issue }, { status: 400 })
          : Response.json({
              accounts,
              transactions: [
                {
                  account_id: "private-id",
                  amount: 5,
                  merchant_name: "Shop",
                  pending: true,
                },
              ],
            });
      case "/item/remove":
        if(issue==="fail") return Response.json({error_code:"INVALID_ACCESS_TOKEN"},{status:400});
        removed.push(body.access_token);
        return Response.json({request_id:"test"});
      default:
        throw Error("unexpected request");
    }
  });
  const { cookie } = await service.start();
  assert.equal(service.resume(cookie).token, "link-test");
  assert.throws(() => other.resume(cookie));
  assert.throws(() =>
    bankService({ ...config, mode: "production" }, "alice", "jwt").resume(
      cookie,
    ),
  );
  await service.finish(cookie, "public-sandbox-example");
  assert.doesNotMatch(JSON.stringify(row), /sensitive|Bank Name|Checking/);
  assert.equal(row.user_id, "alice");
  await assert.rejects(
    service.finish((await service.start()).cookie, "public-sandbox-two"),
    /DUPLICATE/,
  );
  assert.deepEqual(removed, ["sensitive-2"]);
  const view = await service.snapshot();
  assert.doesNotMatch(JSON.stringify(view), /private-id|sensitive|bank-id/);
  assert.equal(view.banks[0].transactions[0].account, "Checking");
  issue = "paged";
  const bank = (await service.snapshot()).banks[0];
  assert.equal(bank.transactions.length, 501);
  assert.equal(bank.transactions[0].category, "Food And Drink");
  assert.equal(bank.transactions[500].excluded, true);
  assert.equal(bank.transactions[500].transaction_id, undefined);
  issue = "PRODUCT_NOT_READY";
  assert.equal((await service.snapshot()).banks[0].status, "preparing");
  issue = "ITEM_LOGIN_REQUIRED";
  assert.equal((await service.snapshot()).banks[0].status, "login");
  await service.finish((await service.start(row.id)).cookie, "");
  assert.equal(serial, 2);
  issue="fail";
  await assert.rejects(service.disconnectAll(),/INVALID_ACCESS_TOKEN/);
  assert.ok(row);
  issue=undefined;
  await service.disconnectAll();
  await service.disconnectAll();
  assert.equal(row, undefined);
  assert.deepEqual(removed, ["sensitive-2", "sensitive-1"]);
});
