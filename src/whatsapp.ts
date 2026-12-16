// Meta WhatsApp Cloud API — webhook e envio de resposta
export interface IncomingText {
  id: string;
  from: string;
  text: string;
}

export function parseWebhook(body: any): IncomingText[] {
  const out: IncomingText[] = [];
  for (const entry of body?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      for (const m of change?.value?.messages ?? []) {
        const text =
          m.type === "text" ? m.text?.body :
          m.type === "image" || m.type === "video" ? m[m.type]?.caption :
          m.type === "interactive" ? null : null;
        if (text) out.push({ id: m.id, from: m.from, text });
      }
    }
  }
  return out;
}

export async function verifySignature(rawBody: string, header: string | null, appSecret: string): Promise<boolean> {
  if (!header?.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(appSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody));
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const given = header.slice(7);
  if (given.length !== hex.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

export async function sendText(env: Env, to: string, body: string, replyTo?: string): Promise<void> {
  if (!env.WA_TOKEN || !env.WA_PHONE_ID) return;
  const res = await fetch(`https://graph.facebook.com/${env.GRAPH_VERSION}/${env.WA_PHONE_ID}/messages`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.WA_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { body, preview_url: false },
      ...(replyTo ? { context: { message_id: replyTo } } : {}),
    }),
  });
  if (!res.ok) console.warn("sendText failed", res.status, await res.text());
}

// Tiques azuis: confirmação que não conta como mensagem enviada
export async function markRead(env: Env, messageId: string): Promise<void> {
  if (!env.WA_TOKEN || !env.WA_PHONE_ID) return;
  const res = await fetch(`https://graph.facebook.com/${env.GRAPH_VERSION}/${env.WA_PHONE_ID}/messages`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.WA_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", status: "read", message_id: messageId }),
  });
  if (!res.ok) console.warn("markRead failed", res.status, await res.text());
}
