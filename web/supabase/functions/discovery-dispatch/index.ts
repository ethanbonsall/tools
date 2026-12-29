// The queue supplies a one-time dispatch nonce. Only this worker can exchange
// it for the short-lived ticket sent directly to the Homebase scanner.
declare const Deno: {
  env: { get: (key: string) => string | undefined };
  serve: (handler: (request: Request) => Promise<Response>) => void;
};
Deno.serve(async (request) => {
  const finish = (status: number) =>
    new Response(null, { status, headers: { "Cache-Control": "no-store" } });
  const nonce = request.headers.get("x-discovery-nonce") ?? "";
  if (request.method !== "POST" || !/^[a-f0-9-]{72}$/.test(nonce))
    return finish(403);
  try {
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const host = Deno.env.get("SUPABASE_URL");
    if (!key || !host) return finish(503);
    const result = await fetch(
      host + "/rest/v1/rpc/authorize_discovery_dispatch",
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(8000),
        headers: {
          apikey: key,
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ p_nonce: nonce }),
      },
    );
    if (!result.ok) return finish(503);
    const ticket = await result.json();
    if (typeof ticket !== "string" || !/^[a-f0-9-]{72}$/.test(ticket))
      return finish(403);
    // Only the authenticated dispatch can forward optional public snapshots.
    const body = await request.json().catch(() => null);
    const scan = await fetch(
      "https://tools.ethanbonsall.com/api/career/daily",
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(55000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticket, replay: body?.replay }),
      },
    );
    return finish(scan.status === 204 ? 204 : 502);
  } catch {
    return finish(503);
  }
});
