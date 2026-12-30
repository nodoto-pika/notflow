import { createClient } from "npm:@supabase/supabase-js@2.121.0";

const ORIGIN = "https://nodoto-pika.github.io";
const CALLBACK = ORIGIN + "/notflow/delete-account.html";
const headers = {
  "Access-Control-Allow-Origin": ORIGIN,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Vary": "Origin",
  "Cache-Control": "no-store",
  "Content-Type": "application/json; charset=utf-8",
};
const reply = (status: number, code: string, extra = {}) =>
  new Response(JSON.stringify({ code, ...extra }), { status, headers });
const toHex = (x: Uint8Array) => Array.from(x, b => b.toString(16).padStart(2, "0")).join("");
const hash = async (s: string) => toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))));
const authOptions = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply(405, "method");
  // CORS is a browser restriction, not authorization. Validate every caller's access token.
  if (req.headers.get("origin") && req.headers.get("origin") !== ORIGIN) return reply(403, "forbidden");
  const bearer = req.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!bearer) return reply(401, "unauthorized");
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anon || !service) return reply(503, "unavailable");
    const auth = createClient(url, anon, authOptions);
    const { data: { user }, error: authError } = await auth.auth.getUser(bearer);
    if (authError || !user?.id || !user.email || !user.email_confirmed_at || user.is_anonymous)
      return reply(401, "unauthorized");
    if (Number(req.headers.get("content-length") || 0) > 2048) return reply(413, "invalid");
    const bodyText = await req.text();
    if (bodyText.length > 2048) return reply(413, "invalid");
    let body;
    try { body = JSON.parse(bodyText); } catch { return reply(400, "invalid"); }
    const action = body?.action;
    if (!["request", "preview", "confirm"].includes(action)) return reply(400, "invalid");
    let token: string;
    if (action === "request") {
      // 256-bit unpredictable secret; never return it to the requesting browser.
      token = toHex(crypto.getRandomValues(new Uint8Array(32)));
    } else {
      if (typeof body.token !== "string" || !/^[0-9a-f]{64}$/.test(body.token)) return reply(400, "invalid");
      token = body.token;
      if (action === "confirm" && body.confirm !== true) return reply(400, "invalid");
    }
    const admin = createClient(url, service, authOptions);
    const { data: status, error } = await admin.rpc("notflow_self_delete_action", {
      p_user: user.id, p_email: user.email, p_token_hash: await hash(token), p_action: action,
    });
    if (error) return reply(503, "unavailable");
    if (status === "forbidden") return reply(403, "forbidden");
    if (status === "rate_limited") return reply(429, "rate_limited");
    if (status === "invalid") return reply(400, "invalid");
    if (action === "request" && status === "ready") {
      // Supabase sends the existing magic-link template only to the verified account email.
      const redirect = new URL(CALLBACK);
      redirect.searchParams.set("confirmation", token);
      const { error: emailError } = await auth.auth.signInWithOtp({
        email: user.email, options: { shouldCreateUser: false, emailRedirectTo: redirect.toString() },
      });
      if (emailError) return reply(503, "email_failed");
      return reply(200, "sent");
    }
    if (action === "preview" && status === "ready") return reply(200, "ready", { email: user.email });
    if (action === "confirm" && status === "deleted") return reply(200, "deleted");
    return reply(503, "unavailable");
  } catch { return reply(503, "unavailable"); }
});
