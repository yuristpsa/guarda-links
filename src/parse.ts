// Funções puras (sem APIs do Workers) — testadas em test/parse.test.ts

export const CATEGORIES = [
  "filme", "serie", "curso", "ferramenta", "vaga", "produto", "jogo", "livro", "receita", "lugar", "artigo", "outro",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABEL: Record<Category, string> = {
  filme: "Filme", serie: "Série", curso: "Curso", ferramenta: "Ferramenta/IA", vaga: "Vaga", produto: "Produto", jogo: "Jogo",
  livro: "Livro", receita: "Receita", lugar: "Lugar", artigo: "Artigo", outro: "Outro",
};

const URL_RE = /https?:\/\/[^\s<>"']+/gi;

export function extractUrls(text: string): string[] {
  const found = text.match(URL_RE) ?? [];
  const clean = found.map((u) => u.replace(/[).,;!?]+$/, ""));
  return [...new Set(clean.map(normalizeUrl))];
}

// Remove parâmetros de rastreio para o mesmo post não entrar duas vezes
export function normalizeUrl(raw: string): string {
  try {
    const u = new URL(raw);
    for (const k of [...u.searchParams.keys()]) {
      if (/^(utm_|fbclid|igsh|igshid|si$|mibextid|rcm|trk|ref_?$|ref_src|s$)/i.test(k)) u.searchParams.delete(k);
    }
    u.hash = "";
    let s = u.toString();
    if (s.endsWith("?")) s = s.slice(0, -1);
    return s;
  } catch {
    return raw;
  }
}

export function sourceOf(url: string): string {
  let h = "";
  try { h = new URL(url).hostname.toLowerCase(); } catch { return "web"; }
  const map: [RegExp, string][] = [
    [/(^|\.)instagram\.com$/, "instagram"],
    [/(^|\.)(facebook\.com|fb\.watch|fb\.com)$/, "facebook"],
    [/(^|\.)(linkedin\.com|lnkd\.in)$/, "linkedin"],
    [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"],
    [/(^|\.)(tiktok\.com)$/, "tiktok"],
    [/(^|\.)(x\.com|twitter\.com)$/, "x"],
    [/(^|\.)(amazon\.[a-z.]+|amzn\.to)$/, "amazon"],
    [/(^|\.)(mercadolivre\.com\.br|mercadolibre\.com)$/, "mercadolivre"],
    [/(^|\.)(steampowered\.com)$/, "steam"],
    [/(^|\.)(udemy\.com|coursera\.org|alura\.com\.br)$/, "curso"],
  ];
  for (const [re, name] of map) if (re.test(h)) return name;
  return "web";
}

// Palavras que você escreve junto do link e que forçam a categoria
const HINTS: [RegExp, Category][] = [
  [/\b(filme|movie|assistir)\b/i, "filme"],
  [/\b(s[ée]rie|series|temporada)\b/i, "serie"],
  [/\b(curso|aula|course|treinamento|certifica[çc][ãa]o)\b/i, "curso"],
  [/\b(vaga|vagas|job|hiring|contratando)\b/i, "vaga"],
  [/\b(ferramenta|tool|app|ia|ai|github|open ?source)\b/i, "ferramenta"],
  [/\b(comprar|produto|compra|pre[çc]o|oferta)\b/i, "produto"],
  [/\b(jogo|game|jogar)\b/i, "jogo"],
  [/\b(livro|book|ler)\b/i, "livro"],
  [/\b(receita|recipe)\b/i, "receita"],
  [/\b(lugar|restaurante|viagem|visitar)\b/i, "lugar"],
  [/\b(artigo|ler depois|post)\b/i, "artigo"],
];

export function hintFromNote(note: string): Category | null {
  for (const [re, cat] of HINTS) if (re.test(note)) return cat;
  return null;
}

// Classificação sem IA, usada quando o Workers AI falhar ou a cota acabar
export function heuristicCategory(url: string, text: string): Category {
  const src = sourceOf(url);
  if (src === "amazon" || src === "mercadolivre") return "produto";
  if (src === "steam") return "jogo";
  if (src === "curso") return "curso";
  return hintFromNote(text) ?? "outro";
}

export function coerceCategory(v: unknown): Category {
  const s = String(v ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
  return (CATEGORIES as readonly string[]).includes(s) ? (s as Category) : "outro";
}

// Texto da mensagem sem as URLs = a "nota" do usuário
export function noteWithoutUrls(text: string): string {
  return text.replace(URL_RE, "").replace(/\s+/g, " ").trim();
}

// Título genérico ("Mercado Libre", "Amazon.com") → usa o slug da URL
export function titleFromSlug(url: string): string | undefined {
  try {
    const parts = new URL(url).pathname.split("/").filter((p) => /[a-z]-[a-z]/i.test(p));
    const slug = parts.sort((a, b) => b.length - a.length)[0];
    if (!slug) return undefined;
    const t = decodeURIComponent(slug).replace(/-/g, " ").trim();
    return t.charAt(0).toUpperCase() + t.slice(1, 120);
  } catch { return undefined; }
}

// Números do Brasil aparecem com ou sem o 9 depois do DDD (ex.: 5511987654321 / 551187654321)
export function sameWaNumber(a: string, b: string): boolean {
  const norm = (n: string) => {
    const d = n.replace(/\D/g, "");
    return /^55\d{2}9\d{8}$/.test(d) ? d.slice(0, 4) + d.slice(5) : d;
  };
  return norm(a) === norm(b);
}
