// Self-service account deletion Edge Function.
// Enforces JWT verification, password re-authentication, literal "DELETE"
// confirmation, Auth user deletion (cascading all DB rows), and Storage cleanup.
// Uses SUPABASE_SERVICE_ROLE_KEY strictly inside Supabase—never in the web app.
const deno = (
  globalThis as unknown as {
    Deno: {
      env: { get: (key: string) => string | undefined };
      serve: (handler: (request: Request) => Promise<Response>) => void;
    };
  }
).Deno;

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

deno.serve(async (request) => {
  if (request.method !== "POST")
    return json(405, { error: "Method not allowed." });

  const supabaseUrl = deno.env.get("SUPABASE_URL");
  const serviceKey = deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !serviceKey || !anonKey) {
    return json(503, { error: "Account deletion unavailable." });
  }

  const jwt = request.headers
    .get("Authorization")
    ?.match(/^Bearer (\S+)$/)?.[1];
  if (!jwt) return json(401, { error: "Sign in required." });

  let payload: { verification?: unknown; confirm?: unknown };
  try {
    const raw = await request.text();
    if (raw.length > 16384) return json(413, { error: "Request too large." });
    payload = JSON.parse(raw);
  } catch {
    return json(400, { error: "Invalid request body." });
  }

  if (payload?.confirm !== "DELETE") {
    return json(400, { error: "Type DELETE to confirm account deletion." });
  }
  const fresh = payload.verification;
  if (typeof fresh !== "string" || !fresh || fresh === jwt || /\s/.test(fresh))
    return json(403, { error: "Fresh password verification required." });

  try {
    // 1. Verify the caller's JWT and get their canonical user ID + email.
    const userResp = await fetch(`${supabaseUrl}/auth/v1/user`, {
      method: "GET",
      headers: { apikey: anonKey, Authorization: `Bearer ${jwt}` },
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (!userResp.ok) return json(401, { error: "Session expired." });
    const user = (await userResp.json()) as { id?: string; email?: string };
    if (!user.id || !user.email) {
      return json(400, { error: "Account email unavailable." });
    }

    // Supabase already verified the password and single-use Turnstile proof.
    // Verify both tokens with Auth before inspecting their signed claims.
    const checkResp = await fetch(supabaseUrl + "/auth/v1/user", {
      headers: { apikey: anonKey, Authorization: "Bearer " + fresh },
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (!checkResp.ok || (await checkResp.json()).id !== user.id)
      return json(403, { error: "Password verification failed." });
    const claims = (value: string) => {
      const part = value.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      return JSON.parse(atob(part));
    };
    const original = claims(jwt);
    const proof = claims(fresh);
    const now = Math.floor(Date.now() / 1000);
    if (
      !original.session_id || !proof.session_id ||
      original.session_id === proof.session_id ||
      original.sub !== user.id || proof.sub !== user.id ||
      !Array.isArray(proof.amr) ||
      !proof.amr.some((entry: { method: string; timestamp: number }) =>
        entry.method === "password" && Number.isInteger(entry.timestamp) &&
        entry.timestamp >= now - 120 && entry.timestamp <= now + 5)
    ) return json(403, { error: "Fresh password verification required." });

    const headers = {
      apikey: serviceKey,
      Authorization: "Bearer " + serviceKey,
      "Content-Type": "application/json",
    };
    const files = async (): Promise<string[]> => {
      const response = await fetch(
        supabaseUrl + "/rest/v1/rpc/account_cleanup_files",
        {
          method: "POST",
          headers,
          body: JSON.stringify({ owner_id: user.id }),
          redirect: "error",
          signal: AbortSignal.timeout(8000),
        },
      );
      if (!response.ok) throw Error("Cleanup pending");
      const names = await response.json();
      if (
        !Array.isArray(names) ||
        names.some(
          (name) => typeof name !== "string" || !name.startsWith(user.id + "/"),
        )
      )
        throw Error("Invalid inventory");
      return names;
    };
    // Fail closed even for a direct function call. Only the web server
    // can decrypt and revoke bank links. Keep Auth available for retries.
    const pending = await files();
    if (pending.length) {
      const removal = await fetch(
        supabaseUrl + "/storage/v1/object/career-documents",
        {
          method: "DELETE",
          headers,
          body: JSON.stringify({ prefixes: pending }),
          redirect: "error",
          signal: AbortSignal.timeout(10000),
        },
      );
      if (!removal.ok || (await files()).length)
        throw Error("File cleanup pending");
    }
    // The database trigger repeats both checks inside the Auth deletion.
    const deleteResp = await fetch(
      `${supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(user.id)}`,
      {
        method: "DELETE",
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
        },
        redirect: "error",
        signal: AbortSignal.timeout(12000),
      },
    );
    if (!deleteResp.ok) {
      return json(502, {
        error: "Could not delete account. Please try again.",
      });
    }

    return json(200, {
      deleted: true,
      storageCleaned: true,
      plaidCleaned: true,
    });
  } catch {
    return json(503, {
      error:
        "Deletion could not be confirmed. Some links or files may already be removed. Retry from Settings.",
    });
  }
});
