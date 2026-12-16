import { CATEGORIES, type Category, coerceCategory, heuristicCategory, hintFromNote } from "./parse.ts";
import type { PageMeta } from "./extract.ts";

export interface Classification {
  category: Category;
  title: string;
  tags: string[];
  // nome "limpo" da obra/produto, usado no enriquecimento (ex.: título do filme)
  subject?: string;
}

const MODEL = "@cf/meta/llama-3.1-8b-instruct-fast";

export async function classify(ai: Ai | undefined, url: string, meta: PageMeta, note: string): Promise<Classification> {
  const hint = hintFromNote(note);
  const fallback: Classification = {
    category: hint ?? heuristicCategory(url, `${meta.title ?? ""} ${meta.description ?? ""}`),
    title: meta.title ?? url,
    tags: [],
  };
  const content = [
    `URL: ${url}`,
    meta.siteName && `Site: ${meta.siteName}`,
    meta.title && `Título: ${meta.title}`,
    meta.description && `Descrição: ${meta.description.slice(0, 1200)}`,
    note && `Nota do usuário: ${note}`,
  ].filter(Boolean).join("\n");

  if (!ai) return fallback;
  try {
    const out: any = await ai.run(MODEL as any, {
      messages: [
        {
          role: "system",
          content:
            "Você organiza links salvos. Responda SOMENTE JSON: " +
            `{"category": um de [${CATEGORIES.join(", ")}], "title": título curto em português (máx 80 caracteres) descrevendo o item, ` +
            `"subject": nome exato da obra citada (filme, série, jogo, livro, produto ou curso), copiado do texto — ex.: "encontra no Prime com o título de Duna" → "Duna"; null se não houver nome, "tags": até 4 tags curtas em minúsculas}. ` +
            "ferramenta = apps, ferramentas, IA, automação, programação; vaga = vagas de emprego/recrutamento; curso = cursos, aulas, treinamentos, workshops. " +
            "Se a nota do usuário indicar uma categoria, use-a.",
        },
        { role: "user", content },
      ],
      response_format: { type: "json_object" },
      max_tokens: 200,
    });
    const raw = out?.response;
    const data = typeof raw === "string" ? JSON.parse(raw) : raw;
    return {
      category: hint ?? coerceCategory(data?.category),
      title: String(data?.title || fallback.title).slice(0, 120),
      tags: Array.isArray(data?.tags) ? data.tags.map(String).slice(0, 4) : [],
      subject: data?.subject ? String(data.subject) : undefined,
    };
  } catch (e) {
    console.warn("classify fallback", e);
    return fallback;
  }
}
