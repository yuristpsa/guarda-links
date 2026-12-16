import { CATEGORIES, CATEGORY_LABEL, type Category, extractUrls, noteWithoutUrls, sourceOf, normalizeUrl, sameWaNumber } from "./parse.ts";
import { fetchMeta } from "./extract.ts";
import { classify } from "./classify.ts";
import { markRead, parseWebhook, sendText as sendTextRaw, verifySignature } from "./whatsapp.ts";

// Número de teste americano não pode enviar mensagens para o Brasil (erro 130497): REPLIES = "off" desliga as respostas
const sendText = (env: Env, to: string, body: string, replyTo?: string) =>
  env.REPLIES === "off" ? Promise.resolve() : sendTextRaw(env, to, body, replyTo);
import { enrichItem } from "./enrich.ts";

type Ingested = { status: "novo"; id: number; category: Category; title: string } | { status: "repetido"; title: string };

async function ingest(env: Env, userId: number, rawUrl: string, note: string, waMessageId?: string): Promise<Ingested> {
  const url = normalizeUrl(rawUrl);
  const existing = await env.DB.prepare("SELECT title FROM items WHERE user_id = ? AND url = ?")
    .bind(userId, url).first<{ title: string }>();
  if (existing) return { status: "repetido", title: existing.title ?? url };

  const meta = await fetchMeta(url);
  const c = await classify(env.AI, url, meta, note);
  const needsReview = !meta.title && !meta.description && !note ? 1 : 0;
  const row = await env.DB.prepare(
    `INSERT INTO items (user_id, url, source, title, description, image, category, tags, note, subject, needs_review, wa_message_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, url) DO NOTHING RETURNING id`,
  ).bind(
    userId, url, sourceOf(meta.finalUrl || url), c.title, meta.description ?? null, meta.image ?? null,
    c.category, JSON.stringify(c.tags), note || null, c.subject ?? null, needsReview, waMessageId ?? null,
  ).first<{ id: number }>();
  if (!row) return { status: "repetido", title: c.title };
  return { status: "novo", id: row.id, category: c.category, title: c.title };
}

async function handleMessage(env: Env, userId: number, from: string, text: string, msgId: string) {
  const urls = extractUrls(text);
  await markRead(env, msgId);
  if (urls.length === 0) {
    if (/^\s*(resumo|status)\s*$/i.test(text)) return sendText(env, from, await summary(env, userId), msgId);
    return sendText(env, from, "Não achei nenhum link nessa mensagem. Mande um link (pode escrever uma dica junto, ex.: \"filme\").", msgId);
  }
  const note = noteWithoutUrls(text);
  const lines: string[] = [];
  for (const u of urls) {
    try {
      const r = await ingest(env, userId, u, note, msgId);
      lines.push(r.status === "novo" ? `✅ ${CATEGORY_LABEL[r.category]}: ${r.title}` : `↩️ Já estava salvo: ${r.title}`);
    } catch (e) {
      console.error("ingest failed", u, e);
      lines.push(`⚠️ Não consegui salvar ${u}`);
    }
  }
  await sendText(env, from, lines.join("\n"), msgId);
}

async function summary(env: Env, userId: number): Promise<string> {
  const { results } = await env.DB.prepare(
    "SELECT category, COUNT(*) n FROM items WHERE user_id = ? AND status = 'novo' GROUP BY category ORDER BY n DESC",
  ).bind(userId).all<{ category: Category; n: number }>();
  if (!results.length) return "Nada pendente 🎉";
  return "Pendentes:\n" + results.map((r) => `• ${CATEGORY_LABEL[r.category] ?? r.category}: ${r.n}`).join("\n");
}

// ---------- API do app web ----------
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8" } });

async function sha256(text: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// A senha do app identifica o usuário (guardamos só o hash)
async function userFromAuth(req: Request, env: Env): Promise<number | null> {
  const token = (req.headers.get("authorization") ?? "").match(/^Bearer (.+)$/)?.[1];
  if (!token) return null;
  const row = await env.DB.prepare("SELECT id FROM users WHERE token_hash = ?").bind(await sha256(token)).first<{ id: number }>();
  return row?.id ?? null;
}

async function userFromWhatsApp(env: Env, from: string): Promise<number | null> {
  const { results } = await env.DB.prepare("SELECT id, wa_id FROM users").all<{ id: number; wa_id: string }>();
  return results.find((u) => sameWaNumber(from, u.wa_id))?.id ?? null;
}

async function api(req: Request, env: Env, path: string): Promise<Response> {
  const userId = await userFromAuth(req, env);
  if (!userId) return json({ error: "unauthorized" }, 401);

  if (path === "/api/items" && req.method === "GET") {
    const p = new URL(req.url).searchParams;
    const where: string[] = ["user_id = ?"];
    const args: unknown[] = [userId];
    const cat = p.get("category");
    if (cat) { where.push("category = ?"); args.push(cat); }
    where.push("status = ?"); args.push(p.get("status") ?? "novo");
    const q = p.get("q");
    if (q) { where.push("(title LIKE ? OR description LIKE ? OR note LIKE ? OR tags LIKE ?)"); args.push(...Array(4).fill(`%${q}%`)); }
    const { results } = await env.DB.prepare(
      `SELECT * FROM items WHERE ${where.join(" AND ")} ORDER BY created_at DESC LIMIT 500`,
    ).bind(...args).all();
    return json(results);
  }

  if (path === "/api/stats" && req.method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT category, status, COUNT(*) n FROM items WHERE user_id = ? GROUP BY category, status",
    ).bind(userId).all();
    return json(results);
  }

  if (path === "/api/items" && req.method === "POST") {
    const body: any = await req.json().catch(() => ({}));
    const text = `${body.url ?? ""} ${body.text ?? ""}`;
    const urls = extractUrls(text);
    if (!urls.length) return json({ error: "nenhum link" }, 400);
    const note = noteWithoutUrls(text);
    const out = [];
    for (const u of urls) out.push(await ingest(env, userId, u, note));
    return json(out, 201);
  }

  // Busca "onde assistir" / preço na hora, opcionalmente com o nome corrigido
  const e = path.match(/^\/api\/items\/(\d+)\/enrich$/);
  if (e && req.method === "POST") {
    const id = Number(e[1]);
    const body: any = await req.json().catch(() => ({}));
    const it = await env.DB.prepare("SELECT id, url, category, COALESCE(subject, title, '') AS subject FROM items WHERE id = ? AND user_id = ?")
      .bind(id, userId).first<{ id: number; url: string; category: string; subject: string }>();
    if (!it) return json({ error: "not found" }, 404);
    if (typeof body.subject === "string" && body.subject.trim()) {
      it.subject = body.subject.trim().slice(0, 200);
      await env.DB.prepare("UPDATE items SET subject = ? WHERE id = ?").bind(it.subject, id).run();
    }
    const data = await enrichItem(env, it.category, it.subject, it.url).catch(() => null);
    await env.DB.prepare("UPDATE items SET enriched_json = ?, enriched_at = datetime('now') WHERE id = ?")
      .bind(data ? JSON.stringify(data) : null, id).run();
    return json(await env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(id).first());
  }

  const m = path.match(/^\/api\/items\/(\d+)$/);
  if (m && req.method === "PATCH") {
    const body: any = await req.json().catch(() => ({}));
    const sets: string[] = [];
    const args: unknown[] = [];
    if (body.category && (CATEGORIES as readonly string[]).includes(body.category)) {
      // categoria mudou → refazer o enriquecimento
      sets.push("category = ?", "needs_review = 0", "enriched_at = NULL", "enriched_json = NULL"); args.push(body.category);
    }
    if (["novo", "visto", "arquivado"].includes(body.status)) { sets.push("status = ?"); args.push(body.status); }
    if (typeof body.title === "string") { sets.push("title = ?"); args.push(body.title.slice(0, 200)); }
    if (typeof body.subject === "string") { sets.push("subject = ?", "enriched_at = NULL"); args.push(body.subject.slice(0, 200)); }
    if (!sets.length) return json({ error: "nada para alterar" }, 400);
    const r = await env.DB.prepare(`UPDATE items SET ${sets.join(", ")} WHERE id = ? AND user_id = ?`).bind(...args, Number(m[1]), userId).run();
    if (!r.meta.changes) return json({ error: "not found" }, 404);
    return json(await env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(Number(m[1])).first());
  }

  // Diagnóstico: inscrição da conta do WhatsApp (WABA) neste app. ?subscribe=1 inscreve.
  if (path === "/api/admin/subscription" && userId === 1) {
    const waba = new URL(req.url).searchParams.get("waba");
    if (!waba || !env.WA_TOKEN) return json({ error: "waba e WA_TOKEN são necessários" }, 400);
    const sub = new URL(req.url).searchParams.get("subscribe") === "1";
    const r = await fetch(`https://graph.facebook.com/${env.GRAPH_VERSION}/${waba}/subscribed_apps`, {
      method: sub ? "POST" : "GET",
      headers: { authorization: `Bearer ${env.WA_TOKEN}` },
    });
    return json(await r.json(), r.status);
  }

  return json({ error: "not found" }, 404);
}

export default {
  async fetch(req, env, ctx): Promise<Response> {
    const url = new URL(req.url);

    if (url.pathname === "/webhook" && req.method === "GET") {
      const ok = url.searchParams.get("hub.mode") === "subscribe" &&
        !!env.WA_VERIFY_TOKEN && url.searchParams.get("hub.verify_token") === env.WA_VERIFY_TOKEN;
      return ok ? new Response(url.searchParams.get("hub.challenge") ?? "") : new Response("forbidden", { status: 403 });
    }

    if (url.pathname === "/webhook" && req.method === "POST") {
      const raw = await req.text();
      if (env.WA_APP_SECRET && !(await verifySignature(raw, req.headers.get("x-hub-signature-256"), env.WA_APP_SECRET))) {
        return new Response("bad signature", { status: 401 });
      }
      let body: unknown;
      try { body = JSON.parse(raw); } catch { return new Response("bad json", { status: 400 }); }
      for (const st of (body as any)?.entry?.[0]?.changes?.[0]?.value?.statuses ?? []) {
        if (st.status === "failed") console.warn("envio falhou", JSON.stringify(st.errors));
      }
      // Cada mensagem vai para a conta de quem enviou; números não cadastrados são ignorados
      ctx.waitUntil((async () => {
        for (const msg of parseWebhook(body)) {
          const userId = await userFromWhatsApp(env, msg.from);
          if (!userId) { console.warn("ignorado: remetente", msg.from); continue; }
          await handleMessage(env, userId, msg.from, msg.text, msg.id);
        }
      })());
      // A Meta reenvia se não receber 200 rápido; o processamento continua em background
      return new Response("ok");
    }

    if (url.pathname.startsWith("/api/")) return api(req, env, url.pathname);

    return env.ASSETS.fetch(req);
  },

  async scheduled(_event, env, _ctx) {
    const { results } = await env.DB.prepare(
      `SELECT id, url, category, COALESCE(subject, title, '') AS subject FROM items
       WHERE category IN ('filme', 'serie', 'jogo') AND enriched_at IS NULL AND status != 'arquivado'
       ORDER BY created_at DESC LIMIT 15`,
    ).all<{ id: number; url: string; category: string; subject: string }>();
    for (const it of results) {
      if (it.category !== "jogo" && !env.TMDB_TOKEN) continue;
      let data = null;
      try { data = await enrichItem(env, it.category, it.subject, it.url); } catch (e) { console.warn("enrich failed", it.id, e); }
      await env.DB.prepare("UPDATE items SET enriched_json = ?, enriched_at = datetime('now') WHERE id = ?")
        .bind(data ? JSON.stringify(data) : null, it.id).run();
    }
  },
} satisfies ExportedHandler<Env>;
