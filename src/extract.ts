import { titleFromSlug } from "./parse.ts";
// Busca título/descrição/imagem de um link via tags OpenGraph
export interface PageMeta {
  finalUrl: string;
  title?: string;
  description?: string;
  image?: string;
  siteName?: string;
}

const UA = "Mozilla/5.0 (compatible; GuardaLinks/1.0; link preview)";

export async function fetchMeta(url: string): Promise<PageMeta> {
  const meta: PageMeta = { finalUrl: url };
  let res: Response;
  try {
    res = await fetch(url, {
      redirect: "follow",
      headers: { "user-agent": UA, "accept-language": "pt-BR,pt;q=0.9,en;q=0.8", accept: "text/html" },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return meta;
  }
  meta.finalUrl = res.url || url;
  if (!res.ok || !(res.headers.get("content-type") ?? "").includes("html")) {
    meta.title = titleFromSlug(url) ?? titleFromSlug(meta.finalUrl);
    return meta;
  }

  let docTitle = "";
  const set = (k: keyof PageMeta, v: string | null) => {
    if (v && !meta[k]) (meta as any)[k] = decode(v).trim();
  };
  await new HTMLRewriter()
    .on("meta", {
      element(el) {
        const key = (el.getAttribute("property") ?? el.getAttribute("name") ?? "").toLowerCase();
        const val = el.getAttribute("content");
        if (key === "og:title" || key === "twitter:title") set("title", val);
        else if (key === "og:description" || key === "twitter:description" || key === "description") set("description", val);
        else if (key === "og:image" || key === "twitter:image") set("image", val);
        else if (key === "og:site_name") set("siteName", val);
      },
    })
    .on("title", { text(t) { docTitle += t.text; } })
    .transform(res)
    .arrayBuffer();

  if (!meta.title && docTitle.trim()) meta.title = decode(docTitle).trim();
  if (meta.title && /^(mercado libre|mercado livre|amazon(\.com(\.br)?)?|account verification|verifica[çc][ãa]o.*|just a moment.*|access denied)$/i.test(meta.title)) meta.title = titleFromSlug(url) ?? titleFromSlug(meta.finalUrl) ?? meta.title;
  // Páginas de login genéricas não contam como título
  if (meta.title && /^(instagram|facebook|linkedin|log in|entrar|login)\b/i.test(meta.title) && !meta.description) {
    meta.title = undefined;
  }
  return meta;
}

function decode(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}
