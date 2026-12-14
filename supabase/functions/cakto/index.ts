// Moneyzinho: recebe os avisos da Cakto e liga/desliga o acesso de cada assinante.
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const DAY = 864e5;
const GIVE = ["purchase_approved", "subscription_created", "subscription_renewed", "subscription_late_recovered", "subscription_resumed"];
const CUT = ["refund", "chargeback", "subscription_paused"];
const STOP = ["subscription_canceled"]; // mantém até o fim do período já pago
const LATE = ["subscription_renewal_refused", "subscription_late"];

function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
async function key(id: string) {
  const { data } = await sb.from("app_keys").select("value").eq("id", id).maybeSingle();
  return (data?.value as string) || "";
}
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: true, info: "Moneyzinho webhook" });
  const url = new URL(req.url);
  const hookKey = await key("cakto_hook_key");
  if (!hookKey || !same(url.searchParams.get("k") || "", hookKey)) return json({ error: "unauthorized" }, 401);

  let p: any;
  try { p = await req.json(); } catch { return json({ error: "bad json" }, 400); }
  const secret = await key("cakto_secret");
  if (secret && !same(String(p?.secret || ""), secret)) return json({ error: "bad secret" }, 401);

  const event = String(p?.event || "");
  const items = Array.isArray(p?.data) ? p.data : [p?.data];
  const out: unknown[] = [];
  for (const d of items) {
    if (!d) continue;
    const email = String(d?.customer?.email || d?.customerEmail || "").trim().toLowerCase();
    const id = `${event}:${d?.id || d?.refId || crypto.randomUUID()}`;
    const { error: dup } = await sb.from("cakto_events").insert({ id, event, email, payload: d });
    if (dup) { out.push({ id, skipped: "repetido" }); continue; }
    if (!email) { out.push({ id, skipped: "sem email" }); continue; }

    const { data: cur } = await sb.from("subscriptions").select("*").eq("email", email).maybeSingle();
    if (cur?.lifetime) { out.push({ email, skipped: "vitalício" }); continue; }
    const now = Date.now();
    const curUntil = cur?.paid_until ? Date.parse(cur.paid_until) : 0;
    let row: Record<string, unknown> | null = null;
    if (GIVE.includes(event)) row = { status: "active", paid_until: new Date(Math.max(curUntil, now + 33 * DAY)).toISOString() };
    else if (CUT.includes(event)) row = { status: event === "subscription_paused" ? "paused" : "refunded", paid_until: new Date(now).toISOString() };
    else if (STOP.includes(event)) row = { status: "canceled" };
    else if (LATE.includes(event)) row = { status: "late" };
    if (row) {
      await sb.from("subscriptions").upsert({ email, ...row, last_event: event, updated_at: new Date(now).toISOString() });
      out.push({ email, event, ...row });
    } else out.push({ email, event, skipped: "evento ignorado" });
  }
  return json({ ok: true, out });
});
