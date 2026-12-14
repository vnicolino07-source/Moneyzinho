// Moneyzinho — notificações inteligentes
// Ações: {action:"public"} devolve a chave pública; {action:"test"} manda um teste pro próprio usuário;
// {action:"run"} (agendado de hora em hora) decide e envia no máximo 1 notificação por pessoa por dia.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const APP = "https://vnicolino07-source.github.io/moneyzinho/";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

async function keys() {
  const { data } = await sb.from("app_keys").select("id,value");
  let pub = data?.find((r) => r.id === "vapid_public")?.value;
  let priv = data?.find((r) => r.id === "vapid_private")?.value;
  if (!pub || !priv) {
    const k = webpush.generateVAPIDKeys();
    pub = k.publicKey; priv = k.privateKey;
    await sb.from("app_keys").upsert([{ id: "vapid_public", value: pub }, { id: "vapid_private", value: priv }]);
  }
  webpush.setVapidDetails(APP, pub, priv);
  return pub;
}

// ---------- datas no horário de Brasília ----------
const pad = (n: number) => String(n).padStart(2, "0");
function spNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", weekday: "short", hour12: false })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday);
  return { today: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) % 24, wd };
}
const shift = (d: string, n: number) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const diff = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5);
const dim = (k: string) => { const [y, m] = k.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const brl = (v: number) => "R$ " + Math.round(v).toLocaleString("pt-BR");
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

type Tx = { id: string; d: string; k: "g" | "e" | "i"; c: string; s?: string; v: number };
type Msg = { kind: string; title: string; body: string; url: string };

function decide(docs: Record<string, any>, sent: Set<string>, now: ReturnType<typeof spNow>): Msg | null {
  const cfg = docs["config"] || {}, game = docs["game"] || {};
  const nome = String(cfg.name || "").trim().split(" ")[0];
  const oi = nome ? nome + ", " : "";
  const tx: Tx[] = Object.entries(docs).filter(([k]) => k.startsWith("m-")).flatMap(([, v]) => (v?.tx || []) as Tx[]);
  const { today, hour, wd } = now, ym = today.slice(0, 7), yest = shift(today, -1);
  const out: Msg[] = [];
  const add = (m: Msg) => { if (!sent.has(m.kind)) out.push({ ...m, body: m.body.charAt(0).toUpperCase() + m.body.slice(1) }); };

  // 1. contas vencendo (manhã)
  if (hour <= 12) for (const b of cfg.bills || []) {
    const due = `${ym}-${pad(Math.min(Number(b.day) || 1, dim(ym)))}`;
    if ((b.paid && b.paid[ym]) || (b.created && b.created > due)) continue;
    const left = diff(today, due);
    if (left === 0) add({ kind: `bill:${b.id}:${due}`, title: "Conta vence hoje", body: `${b.n} (${brl(b.v)}) vence hoje. Já pagou? Marque no app.`, url: "./#inicio" });
    if (left === 1) add({ kind: `bill:${b.id}:${due}`, title: "Conta vence amanhã", body: `${oi}${b.n} de ${brl(b.v)} vence amanhã. Não deixa passar!`, url: "./#inicio" });
  }
  // 2. desafios em andamento
  for (const c of (game.ch || []).filter((c: any) => c.st === "ativo")) {
    const left = diff(today, c.end);
    if (left === 0) add({ kind: `ch_last:${c.id}`, title: "Último dia do desafio!", body: `${oi}hoje é o último dia de “${c.name}”. Segura firme que a vitória é sua.`, url: "./#desafios" });
    else if (left === 2) add({ kind: `ch_2:${c.id}`, title: "Falta pouco!", body: `Faltam 2 dias pro desafio “${c.name}”. Bora fechar com chave de ouro?`, url: "./#desafios" });
  }
  // 3. dias sem lançar
  const last = tx.map((t) => t.d).filter((d) => d <= today).sort().pop();
  if (last) {
    const gap = diff(last, today);
    if (gap >= 2 && gap < 5) add({ kind: `idle:${last}`, title: "Seu controle te espera", body: pick([
      `${oi}não esquece do seu controle financeiro! Dois minutinhos e tá tudo em dia.`,
      `${oi}faz ${gap} dias que você não lança nada. Bora anotar os gastos de ontem e de hoje?`,
      `Um cafezinho aqui, um lanche ali… ${oi}lança seus gastos antes que eles sumam da memória.`,
    ]), url: "./#inicio" });
    if (gap >= 5 && gap < 30) add({ kind: `idle5:${last}`, title: "Sentimos sua falta", body: `${oi}seu Moneyzinho tá parado há ${gap} dias. Recomeçar leva 1 minuto: fala “gastei 30 no mercado” e pronto.`, url: "./#inicio" });
  }
  // 4. reforço do dia anterior (manhã)
  if (hour <= 12) {
    const inv = tx.filter((t) => t.d === yest && t.k === "i").reduce((a, t) => a + (Number(t.v) || 0), 0);
    const inc = tx.filter((t) => t.d === yest && t.k === "e").reduce((a, t) => a + (Number(t.v) || 0), 0);
    if (inv > 0) add({ kind: `inv:${yest}`, title: "Mandou bem!", body: pick([`Ontem você investiu ${brl(inv)}. Seu eu do futuro agradece!`, `${oi}${brl(inv)} investidos ontem. É assim que o dinheiro começa a trabalhar pra você.`]), url: "./#investir" });
    else if (inc > 0) add({ kind: `inc:${yest}`, title: "Caiu dinheiro!", body: `${oi}entrou ${brl(inc)} ontem. Que tal separar a parte do investimento antes de gastar?`, url: "./#investir" });
  }
  // 5. meta de investimento da semana (quinta e sexta à tarde)
  const g = cfg.invGoal;
  if (g && g.per === "semana" && Number(g.v) > 0 && (wd === 4 || wd === 5) && hour >= 13) {
    const ws = shift(today, -((wd + 6) % 7));
    const inv = tx.filter((t) => t.k === "i" && t.d >= ws && t.d <= today).reduce((a, t) => a + (Number(t.v) || 0), 0);
    if (inv < g.v) add({ kind: `wk:${ws}`, title: "Meta da semana", body: `Faltam ${brl(g.v - inv)} pra bater sua meta de investimento da semana. Ainda dá tempo!`, url: "./#investir" });
  }
  // 6. resumo de domingo (fim de tarde)
  if (wd === 0 && hour >= 17) {
    const ws = shift(today, -6), wk = tx.filter((t) => t.d >= ws && t.d <= today);
    const gastos = wk.filter((t) => t.k === "g").reduce((a, t) => a + (Number(t.v) || 0), 0);
    const inv = wk.filter((t) => t.k === "i").reduce((a, t) => a + (Number(t.v) || 0), 0);
    if (wk.length) add({ kind: `sum:${today}`, title: "Sua semana no Moneyzinho", body: `Você gastou ${brl(gastos)} e investiu ${brl(inv)} nos últimos 7 dias. Toque pra ver onde foi cada real.`, url: "./#relatorio" });
  }
  // 7. sugestão de desafio novo (segunda ou terça)
  if ((wd === 1 || wd === 2) && !(game.ch || []).some((c: any) => c.st === "ativo")) {
    const ws = shift(today, -((wd + 6) % 7));
    add({ kind: `chnew:${ws}`, title: "Desafio novo pra você", body: pick([`${oi}tem desafio te esperando no Moneyzinho. Que tal 7 dias sem delivery?`, `Semana nova, desafio novo! Escolha um no app e ganhe pontos.`]), url: "./#desafios" });
  }
  return out[0] || null;
}

async function sendTo(userId: string, subs: any[], m: Msg, log = true) {
  let ok = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title: m.title, body: m.body, url: m.url, tag: m.kind.split(":")[0] }), { TTL: 60 * 60 * 6 });
      ok++;
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) await sb.from("push_subs").delete().eq("endpoint", s.endpoint);
    }
  }
  if (ok && log) await sb.from("notif_log").insert({ user_id: userId, kind: m.kind });
  return ok;
}

async function run() {
  const now = spNow();
  if (now.hour < 9 || now.hour >= 21) return { skipped: "fora do horário", hour: now.hour };
  await keys();
  const { data: all } = await sb.from("push_subs").select("endpoint,user_id,p256dh,auth");
  const { data: act } = await sb.rpc("active_user_ids");
  const ok = new Set((act || []).map((r: any) => typeof r === "string" ? r : r.active_user_ids));
  const subs = (all || []).filter((s) => ok.has(s.user_id));
  if (!subs.length) return { users: 0 };
  const byUser = new Map<string, any[]>();
  for (const s of subs) byUser.set(s.user_id, [...(byUser.get(s.user_id) || []), s]);
  const ids = [...byUser.keys()];
  const { data: docs } = await sb.from("docs").select("user_id,id,data").in("user_id", ids);
  const { data: logs } = await sb.from("notif_log").select("user_id,kind,sent_at").in("user_id", ids).gte("sent_at", new Date(Date.now() - 40 * 864e5).toISOString());
  let sent = 0;
  for (const uid of ids) {
    const mine = (logs || []).filter((l) => l.user_id === uid);
    if (mine.some((l) => Date.now() - Date.parse(l.sent_at) < 20 * 3600e3)) continue; // no máximo 1 por dia
    const d: Record<string, any> = {};
    for (const r of (docs || []).filter((r) => r.user_id === uid)) d[r.id] = r.data;
    const m = decide(d, new Set(mine.map((l) => l.kind)), now);
    if (m && (await sendTo(uid, byUser.get(uid)!, m))) sent++;
  }
  return { users: ids.length, sent };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    if (body.action === "public") return json({ key: await keys() });
    if (body.action === "test") {
      const token = (req.headers.get("Authorization") || "").replace("Bearer ", "");
      const { data: u } = await sb.auth.getUser(token);
      if (!u?.user) return json({ error: "entre na sua conta" }, 401);
      await keys();
      const { data: subs } = await sb.from("push_subs").select("endpoint,p256dh,auth").eq("user_id", u.user.id);
      const nome = String(u.user.user_metadata?.name || "").split(" ")[0];
      const ok = await sendTo(u.user.id, subs || [], { kind: "test", title: "Notificações ativadas!", body: `${nome ? nome + ", a" : "A"}gora o Moneyzinho te lembra do que importa. No máximo 1 aviso por dia.`, url: "./#inicio" }, false);
      return json({ sent: ok });
    }
    if (body.action === "run") return json(await run());
    return json({ error: "ação desconhecida" }, 400);
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
