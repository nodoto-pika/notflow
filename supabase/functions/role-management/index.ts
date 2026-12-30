import { createClient } from "npm:@supabase/supabase-js@2.121.0";

const origin = "https://nodoto-pika.github.io";
const callback = origin + "/notflow/role-confirm.html";
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Vary": "Origin", "Cache-Control": "no-store",
  "Content-Type": "application/json; charset=utf-8",
};
const reply = (status: number, code: string, extra = {}) =>
  new Response(JSON.stringify({ code, ...extra }), { status, headers });
const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
const secret = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const hash = async (s: string) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))));
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const actions = ["grant_admin", "revoke_admin", "transfer_owner"];

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply(405, "invalid");
  if (req.headers.get("origin") && req.headers.get("origin") !== origin) return reply(403, "forbidden");
  const jwt = req.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!jwt) return reply(401, "unauthorized");
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anon || !service) return reply(503, "unavailable");
    const auth = createClient(url, anon, options);
    const { data: { user }, error: authError } = await auth.auth.getUser(jwt);
    if (authError || !user?.id || !user.email || !user.email_confirmed_at || user.is_anonymous)
      return reply(401, "unauthorized");
    if (Number(req.headers.get("content-length") || 0) > 2048) return reply(413, "invalid");
    const raw = await req.text();
    if (raw.length > 2048) return reply(413, "invalid");
    let body;
    try { body=JSON.parse(raw); } catch { return reply(400, "invalid"); }
    const step=body?.step;
    if (!["request","preview","confirm"].includes(step)) return reply(400, "invalid");
    let token: string;
    let action: string|null=null, target: string|null=null;
    if (step==="request") {
      if (!actions.includes(body.action) || typeof body.target!=="string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(body.target)) return reply(400,"invalid");
      token=secret(); action=body.action; target=body.target;
    } else {
      if (typeof body.token!=="string" || !/^[0-9a-f]{64}$/.test(body.token) || (step==="confirm"&&body.confirm!==true)) return reply(400,"invalid");
      token=body.token;
    }
    const next=step==="confirm"?secret():null;
    const admin=createClient(url, service, options);
    const {data,error}=await admin.rpc("notflow_role_action",{
      p_actor:user.id,p_email:user.email,p_step:step,p_action:action,p_target:target,p_hash:await hash(token),p_next_hash:next?await hash(next):null
    });
    if (error || !data?.code) return reply(503,"unavailable");
    if (data.code==="send" || data.code==="send_recipient") {
      // Never send a secret, or the internal email returned by the RPC, back to the caller.
      const receiverToken=data.code==="send"?token:next;
      if (!receiverToken || typeof data.email!=="string") return reply(503,"unavailable");
      const redirect=new URL(callback);redirect.searchParams.set("confirmation",receiverToken);
      const {error:mailError}=await auth.auth.signInWithOtp({email:data.email,options:{shouldCreateUser:false,emailRedirectTo:redirect.toString()}});
      if (mailError) return reply(503,"email_failed");
      return reply(200,data.code==="send"?"sent":"recipient_sent");
    }
    if(data.code==="ready")return reply(200,"ready",{stage:data.stage,action:data.action,ownerEmail:data.ownerEmail,targetEmail:data.targetEmail});
    if(data.code==="completed")return reply(200,"completed",{action:data.action});
    if(data.code==="forbidden")return reply(403,"forbidden");
    if(data.code==="rate_limited")return reply(429,"rate_limited");
    return reply(400,"invalid");
  } catch { return reply(503,"unavailable"); }
});
