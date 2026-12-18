import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export type CredentialProvider = "plaid" | "gemini";

export type PlaidUserCreds = {
  client_id: string;
  secret: string;
  mode: "production";
  redirect?: string;
};

export type GeminiUserCreds = {
  api_key: string;
  mode: "posting" | "profile";
  model?: string;
};

export type CredentialPayload = PlaidUserCreds | GeminiUserCreds;

export type IntegrationStatus = {
  isOwner: boolean;
  encryptionReady: boolean;
  plaid: {
    configured: boolean;
    source: "user" | "server" | "none";
    mode: "sandbox" | "production" | "disabled";
    hint: string | null;
    clientIdHint: string | null;
    redirect: string | null;
  };
  gemini: {
    configured: boolean;
    source: "user" | "server" | "none";
    mode: "off" | "posting" | "profile";
    hint: string | null;
    model: string | null;
  };
};

export function credentialsKey(): Buffer | null {
  const raw =
    process.env.CREDENTIALS_KEY?.trim() ||
    process.env.PLAID_TOKEN_KEY?.trim() ||
    "";
  if (!/^[a-f0-9]{64}$/i.test(raw)) return null;
  return Buffer.from(raw, "hex");
}

function aad(owner: string, provider: CredentialProvider): Buffer {
  return Buffer.from(JSON.stringify(["homebase-cred-v1", owner, provider]));
}

export function sealCredential(
  owner: string,
  provider: CredentialProvider,
  payload: CredentialPayload,
  key?: Buffer,
): string {
  const activeKey = key ?? credentialsKey();
  if (!activeKey) throw new Error("NO_KEY");
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", activeKey, nonce);
  cipher.setAAD(aad(owner, provider));
  const data = Buffer.concat([
    cipher.update(JSON.stringify(payload), "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([nonce, cipher.getAuthTag(), data]).toString(
    "base64url",
  );
}

export function openCredential<T extends CredentialPayload>(
  owner: string,
  provider: CredentialProvider,
  envelope: string,
  key?: Buffer,
): T {
  const activeKey = key ?? credentialsKey();
  if (!activeKey) throw new Error("NO_KEY");
  const raw = Buffer.from(envelope, "base64url");
  if (raw.length < 29) throw new Error("BAD_ENVELOPE");
  const cipher = createDecipheriv(
    "aes-256-gcm",
    activeKey,
    raw.subarray(0, 12),
  );
  cipher.setAAD(aad(owner, provider));
  cipher.setAuthTag(raw.subarray(12, 28));
  return JSON.parse(
    Buffer.concat([
      cipher.update(raw.subarray(28)),
      cipher.final(),
    ]).toString("utf8"),
  ) as T;
}

export function maskSecret(value: string): string {
  const clean = value.trim();
  if (!clean) return "";
  if (clean.length <= 4) return "••••";
  return `••••${clean.slice(-4)}`;
}

export function validatePlaidCreds(input: unknown): PlaidUserCreds | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  if (raw.mode !== undefined && raw.mode !== "production") return null;
  const client_id =
    typeof raw.client_id === "string" ? raw.client_id.trim() : "";
  const secret = typeof raw.secret === "string" ? raw.secret.trim() : "";
  const redirect =
    typeof raw.redirect === "string" ? raw.redirect.trim() : "";

  if (!client_id || client_id.length > 128 || /\s/.test(client_id)) return null;
  if (!secret || secret.length > 128 || /\s/.test(secret)) return null;
  if (redirect && !/^https:\/\/[a-z0-9.-]+\/finances$/i.test(redirect)) {
    return null;
  }
  return redirect
    ? { mode: "production", client_id, secret, redirect }
    : { mode: "production", client_id, secret };
}

export function validateGeminiCreds(input: unknown): GeminiUserCreds | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  const api_key = typeof raw.api_key === "string" ? raw.api_key.trim() : "";
  const mode = raw.mode === "profile" ? "profile" : "posting";
  const model = typeof raw.model === "string" ? raw.model.trim() : "";

  if (!api_key || api_key.length < 16 || api_key.length > 256 || /\s/.test(api_key)) {
    return null;
  }
  if (model && (model.length > 100 || !/^[a-zA-Z0-9._-]+$/.test(model))) {
    return null;
  }
  return model ? { api_key, mode, model } : { api_key, mode };
}

function tableUrl(owner: string, provider?: CredentialProvider): URL {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) throw new Error("NO_DB");
  const url = new URL("/rest/v1/user_credentials", base);
  url.searchParams.set("user_id", "eq." + owner);
  if (provider) url.searchParams.set("provider", "eq." + provider);
  return url;
}

export async function getUserCredential<T extends CredentialPayload>(
  owner: string,
  provider: CredentialProvider,
  jwt: string | undefined,
  key?: Buffer,
): Promise<T | null> {
  if (!owner || !jwt) return null;
  const activeKey = key ?? credentialsKey();
  if (!activeKey) return null;
  try {
    const url = tableUrl(owner, provider);
    url.searchParams.set("select", "envelope");
    const response = await fetch(url, {
      method: "GET",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: {
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        Authorization: "Bearer " + jwt,
      },
    });
    if (!response.ok) return null;
    const rows = (await response.json()) as { envelope?: string }[];
    const envelope = rows[0]?.envelope;
    if (!envelope) return null;
    return openCredential<T>(owner, provider, envelope, activeKey);
  } catch {
    return null;
  }
}

export async function saveUserCredential(
  owner: string,
  provider: CredentialProvider,
  payload: CredentialPayload,
  jwt: string,
  key?: Buffer,
): Promise<void> {
  const activeKey = key ?? credentialsKey();
  if (!activeKey) throw new Error("NO_KEY");
  const envelope = sealCredential(owner, provider, payload, activeKey);
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) throw new Error("NO_DB");
  const url = new URL("/rest/v1/user_credentials", base);
  url.searchParams.set("on_conflict", "user_id,provider");
  const response = await fetch(url, {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: {
      apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      Authorization: "Bearer " + jwt,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify({
      user_id: owner,
      provider,
      envelope,
      updated_at: new Date().toISOString(),
    }),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    if (/PGRST205|42P01|does not exist/i.test(text)) {
      throw new Error("MIGRATION_REQUIRED");
    }
    throw new Error("STORAGE");
  }
}

export async function deleteUserCredential(
  owner: string,
  provider: CredentialProvider,
  jwt: string,
): Promise<void> {
  const url = tableUrl(owner, provider);
  const response = await fetch(url, {
    method: "DELETE",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: {
      apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      Authorization: "Bearer " + jwt,
    },
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    if (/PGRST205|42P01|does not exist/i.test(text)) {
      throw new Error("MIGRATION_REQUIRED");
    }
    throw new Error("STORAGE");
  }
}
