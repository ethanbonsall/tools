import {
  createCipheriv,
  createHash,
  createDecipheriv,
  randomBytes,
  randomUUID,
} from "node:crypto";

export type BankAccount = {
  name: string;
  mask: string | null;
  kind: string;
  balance: number | null;
  currency: string;
};
export type BankTransaction = {
  ledgerKey?: string;
  date: string;
  name: string;
  amount: number;
  currency: string;
  pending: boolean;
  account: string;
  excluded?: boolean;
  category?: string;
  kind?: string;
};
export type BankView = {
  id: string;
  name: string;
  accounts: BankAccount[];
  transactions: BankTransaction[];
  status: "ok" | "preparing" | "login" | "offline";
};
export type BankOverview = {
  mode: "production" | "sandbox" | "disabled";
  source?: "user" | "server" | "none";
  banks: BankView[];
};
export type UserPlaidInput = {
  mode: "production";
  client_id: string;
  secret: string;
  redirect?: string;
};
type Credentials = {
  client_id: string;
  secret: string;
  key: Buffer;
  mode: "production" | "sandbox";
  redirect?: string;
};
type Row = { id: string; envelope: string };
type Secret = { token: string; name: string; institution: string };
type Account = {
  account_id: string;
  name: string;
  mask: string | null;
  type: string;
  balances: { current: number | null; iso_currency_code: string | null };
};
type Activity = {
  total_transactions?: number;
  accounts: Account[];
  transactions: {
    date: string;
    transaction_id: string;
    personal_finance_category?: { primary: string; detailed: string } | null;
    merchant_name: string | null;
    name: string;
    account_id: string;
    amount: number;
    iso_currency_code: string | null;
    pending: boolean;
  }[];
};
type LinkSession = { token: string; expires: number; update?: string };

export function settings(owner: string): Credentials | null {
  const {
    PLAID_ENV: mode,
    PLAID_CLIENT_ID: client_id,
    PLAID_SECRET: secret,
    PLAID_TOKEN_KEY: key,
    PLAID_REDIRECT_URI: redirect,
    PLAID_ALLOWED_USER_IDS: allowed,
  } = process.env;
  if (
    (mode !== "production" && mode !== "sandbox") ||
    !client_id ||
    !secret ||
    !key ||
    !/^[a-f0-9]{64}$/i.test(key)
  )
    return null;
  if (
    !allowed
      ?.split(",")
      .map((s) => s.trim())
      .includes(owner)
  )
    return null;
  if (mode === "production" && !redirect) return null;
  if (redirect && !/^https:\/\/[a-z0-9.-]+\/finances$/i.test(redirect))
    return null;
  return { mode, client_id, secret, key: Buffer.from(key, "hex"), redirect };
}

function resolveEnvKey(): Buffer | null {
  const raw =
    process.env.CREDENTIALS_KEY?.trim() ||
    process.env.PLAID_TOKEN_KEY?.trim() ||
    "";
  if (!/^[a-f0-9]{64}$/i.test(raw)) return null;
  return Buffer.from(raw, "hex");
}

export function resolvePlaidConfig(
  owner: string,
  userCreds?: UserPlaidInput | null,
  keyOverride?: Buffer | null,
): (Credentials & { source: "user" | "server" }) | null {
  if (userCreds) {
    const key = keyOverride ?? resolveEnvKey();
    const { mode, client_id, secret, redirect } = userCreds;
    if (
      !key ||
      mode !== "production" ||
      !client_id?.trim() ||
      !secret?.trim()
    ) {
      return null;
    }
    const cleanRedirect = redirect?.trim() || undefined;
    if (
      cleanRedirect &&
      !/^https:\/\/[a-z0-9.-]+\/finances$/i.test(cleanRedirect)
    ) {
      return null;
    }
    return {
      mode,
      client_id: client_id.trim(),
      secret: secret.trim(),
      key,
      redirect: cleanRedirect,
      source: "user",
    };
  }
  const srv = settings(owner);
  return srv ? { ...srv, source: "server" } : null;
}

export function bankService(config: Credentials, owner: string, jwt: string) {
  const { mode, client_id, secret, key, redirect } = config;
  const context = (id: string) =>
    Buffer.from(JSON.stringify(["homebase-plaid-v1", owner, mode, id]));
  function seal(id: string, value: Secret | LinkSession) {
    const nonce = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, nonce);
    cipher.setAAD(context(id));
    const data = Buffer.concat([
      cipher.update(JSON.stringify(value), "utf8"),
      cipher.final(),
    ]);
    return Buffer.concat([nonce, cipher.getAuthTag(), data]).toString(
      "base64url",
    );
  }
  function open<T>(id: string, value: string): T {
    const raw = Buffer.from(value, "base64url");
    const cipher = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
    cipher.setAAD(context(id));
    cipher.setAuthTag(raw.subarray(12, 28));
    return JSON.parse(
      Buffer.concat([
        cipher.update(raw.subarray(28)),
        cipher.final(),
      ]).toString(),
    );
  }
  async function call<T>(endpoint: string, body: object): Promise<T> {
    const response = await fetch("https://" + mode + ".plaid.com/" + endpoint, {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(18000),
      headers: {
        "Content-Type": "application/json",
        "PLAID-CLIENT-ID": client_id,
        "PLAID-SECRET": secret,
        "Plaid-Version": "2020-09-14",
      },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error_code || "PLAID_ERROR");
    return result;
  }
  async function db(method: "GET" | "POST" | "DELETE", row?: Row) {
    const url = new URL(
      "/rest/v1/plaid_connections",
      process.env.NEXT_PUBLIC_SUPABASE_URL,
    );
    if (method !== "POST") {
      url.searchParams.set("user_id", "eq." + owner);
      url.searchParams.set("environment", "eq." + mode);
      if (row) url.searchParams.set("id", "eq." + row.id);
      url.searchParams.set("select", "id,envelope");
    }
    const response = await fetch(url, {
      method,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        Authorization: "Bearer " + jwt,
        "Content-Type": "application/json",
      },
      body:
        method === "POST"
          ? JSON.stringify({ ...row, user_id: owner, environment: mode })
          : undefined,
    });
    if (!response.ok) throw new Error("STORAGE");
    return method === "GET" ? ((await response.json()) as Row[]) : [];
  }
  async function items() {
    const rows = await db("GET");
    return rows.map((row) => ({ row, ...open<Secret>(row.id, row.envelope) }));
  }
  async function find(id: string) {
    const item = (await items()).find((i) => i.row.id === id);
    if (!item) throw new Error("MISSING");
    return item;
  }
  async function start(update?: string) {
    const connections = await items();
    const existing = connections.find((i) => i.row.id === update);
    if (update && !existing) throw new Error("MISSING");
    const { link_token } = await call<{ link_token: string }>(
      "link/token/create",
      {
        client_name: "Homebase",
        user: { client_user_id: owner },
        country_codes: ["US"],
        language: "en",
        ...(redirect ? { redirect_uri: redirect } : {}),
        ...(existing
          ? { access_token: existing.token }
          : {
              products: ["transactions"],
              transactions: { days_requested: 92 },
            }),
      },
    );
    if (!link_token) throw new Error("LINK_FAILED");
    return {
      token: link_token,
      cookie: seal("link", {
        token: link_token,
        expires: Date.now() + 30 * 60000,
        update,
      }),
    };
  }
  function resume(cookie: string) {
    const session = open<LinkSession>("link", cookie);
    if (session.expires < Date.now()) throw new Error("EXPIRED");
    return session;
  }
  async function remove(token: string) {
    try {
      await call("item/remove", { access_token: token });
    } catch (e) {
      if (!(e instanceof Error && e.message === "INVALID_ACCESS_TOKEN"))
        throw e;
    }
  }
  async function finish(cookie: string, publicToken: string) {
    const session = resume(cookie);
    if (session.update) return;
    if (
      typeof publicToken !== "string" ||
      !publicToken.startsWith("public-" + mode + "-") ||
      publicToken.length > 512
    )
      throw new Error("BAD_TOKEN");
    const prior = await items();
    const { access_token: token } = await call<{ access_token: string }>(
      "item/public_token/exchange",
      { public_token: publicToken },
    );
    if (!token) throw new Error("EXCHANGE");
    try {
      const { item } = await call<{
        item: { institution_id: string; institution_name?: string };
      }>("accounts/get", { access_token: token });
      if (!item.institution_id) throw new Error("NO_INSTITUTION");
      if (prior.some((i) => i.institution === item.institution_id))
        throw new Error("DUPLICATE");
      const id = randomUUID();
      await db("POST", {
        id,
        envelope: seal(id, {
          token,
          institution: item.institution_id,
          name: item.institution_name || "Linked institution",
        }),
      });
    } catch (error) {
      await remove(token);
      throw error;
    }
  }
  async function snapshot(): Promise<BankOverview> {
    const connections = await items();
    const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
    const now = Date.now();
    const banks = await Promise.all(
      connections.map(async ({ row, token, name }): Promise<BankView> => {
        const view: BankView = {
          id: row.id,
          name,
          status: "ok",
          accounts: [],
          transactions: [],
        };
        try {
          let activity: Activity;
          try {
            // Include an entire 90-day chart across UTC day boundaries.
            const page = (offset: number) =>
              call<Activity>("transactions/get", {
                access_token: token,
                start_date: iso(now - 91 * 86400000),
                end_date: iso(now + 86400000),
                options: { count: 500, offset },
              });
            activity = await page(0);
            const total =
              activity.total_transactions ?? activity.transactions.length;
            while (activity.transactions.length < total) {
              const next = await page(activity.transactions.length);
              if (
                !next.transactions.length ||
                next.total_transactions !== total
              )
                throw Error("ACTIVITY_CHANGED");
              activity.transactions.push(...next.transactions);
            }
            if (
              new Set(activity.transactions.map((t) => t.transaction_id))
                .size !== total
            )
              throw Error("ACTIVITY_CHANGED");
          } catch (error) {
            if (
              !(error instanceof Error && error.message === "PRODUCT_NOT_READY")
            )
              throw error;
            const { accounts } = await call<{ accounts: Account[] }>(
              "accounts/get",
              { access_token: token },
            );
            activity = { accounts, transactions: [] };
            view.status = "preparing";
          }
          const accounts = new Map(
            activity.accounts.map((a) => [a.account_id, a.name]),
          );
          view.accounts = activity.accounts.map((a) => ({
            name: a.name,
            mask: a.mask,
            kind: a.type,
            balance: a.balances.current,
            currency: a.balances.iso_currency_code || "XXX",
          }));
          view.transactions = activity.transactions.map((t) => ({
            ledgerKey: createHash("sha256")
              .update(row.id + ":" + t.transaction_id)
              .digest("hex"),
            date: t.date,
            name: t.merchant_name || t.name,
            account: accounts.get(t.account_id) || name,
            amount: t.amount,
            currency: t.iso_currency_code || "XXX",
            category: t.personal_finance_category?.primary
              .toLowerCase()
              .replaceAll("_", " ")
              .replace(/\b\w/g, (c) => c.toUpperCase()),
            excluded:
              ["TRANSFER_IN", "TRANSFER_OUT"].includes(
                t.personal_finance_category?.primary ?? "",
              ) ||
              t.personal_finance_category?.detailed ===
                "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
            pending: t.pending,
          }));
        } catch (error) {
          view.status =
            error instanceof Error && error.message === "ITEM_LOGIN_REQUIRED"
              ? "login"
              : "offline";
        }
        return view;
      }),
    );
    return { mode, banks };
  }
  async function disconnect(id: string) {
    const { row, token } = await find(id);
    await remove(token);
    await db("DELETE", row);
  }
  async function disconnectAll() {
    // Avoid fetching balances/transactions. Only forget a token after a
    // confirmed revocation. An invalid token alone is ambiguous.
    for (const { row, token } of await items()) {
      const result = await call<{ request_id: string }>("item/remove", {
        access_token: token,
      });
      if (!result?.request_id) throw Error("Unconfirmed removal");
      await db("DELETE", row);
    }
    if ((await db("GET")).length) throw Error("Pending bank links");
  }
  return { start, resume, finish, snapshot, disconnect, disconnectAll };
}
