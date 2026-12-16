// Etapa 2: onde assistir (TMDB, região BR) e preço de jogos (Steam)
export interface Enrichment {
  kind: "tmdb" | "steam";
  name: string;
  year?: string;
  link: string;
  providers?: { type: string; name: string; logo: string }[];
  price?: string;
  poster?: string;
}

export async function enrichItem(env: Env, category: string, subject: string, url: string): Promise<Enrichment | null> {
  // IDs no próprio link dão match exato; senão busca pelo nome
  const imdb = url.match(/imdb\.com\/title\/(tt\d+)/)?.[1];
  const steamId = url.match(/store\.steampowered\.com\/app\/(\d+)/)?.[1];
  const name = subject.replace(/\s+(no|on)\s+Steam$/i, "").replace(/\s*[-|]\s*IMDb.*$/i, "").trim();
  if ((category === "filme" || category === "serie") && env.TMDB_TOKEN) return tmdb(env.TMDB_TOKEN, category, name, imdb);
  if (category === "jogo") return steamId ? steamApp(steamId) : steam(name);
  return null;
}

async function tmdb(token: string, category: string, query: string, imdbId?: string): Promise<Enrichment | null> {
  let type = category === "serie" ? "tv" : "movie";
  const h = { authorization: `Bearer ${token}`, accept: "application/json" };
  let hit: any;
  if (imdbId) {
    const f: any = await (await fetch(
      `https://api.themoviedb.org/3/find/${imdbId}?external_source=imdb_id&language=pt-BR`, { headers: h },
    )).json();
    const movie = f?.movie_results?.[0];
    const tv = f?.tv_results?.[0];
    hit = movie ?? tv;
    if (tv && !movie) type = "tv";
  }
  if (!hit) {
    const s: any = await (await fetch(
      `https://api.themoviedb.org/3/search/${type}?language=pt-BR&region=BR&query=${encodeURIComponent(query)}`, { headers: h },
    )).json();
    // Prefere título exato (em pt-BR ou original); senão o mais popular
    const norm = (t: string) => (t ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
    const q = norm(query);
    const results: any[] = s?.results ?? [];
    hit = results.find((r) => norm(r.title ?? r.name) === q || norm(r.original_title ?? r.original_name) === q) ?? results[0];
  }
  if (!hit) return null;
  const p: any = await (await fetch(`https://api.themoviedb.org/3/${type}/${hit.id}/watch/providers`, { headers: h })).json();
  const br = p?.results?.BR ?? {};
  const label: Record<string, string> = { flatrate: "streaming", free: "grátis", ads: "com anúncios", rent: "aluguel", buy: "compra" };
  const providers = Object.keys(label).flatMap((k) =>
    (br[k] ?? []).map((x: any) => ({ type: label[k], name: x.provider_name, logo: `https://image.tmdb.org/t/p/w92${x.logo_path}` })),
  );
  return {
    kind: "tmdb",
    name: hit.title ?? hit.name,
    year: (hit.release_date ?? hit.first_air_date ?? "").slice(0, 4) || undefined,
    link: br.link ?? `https://www.themoviedb.org/${type}/${hit.id}`,
    providers,
    poster: hit.poster_path ? `https://image.tmdb.org/t/p/w185${hit.poster_path}` : undefined,
  };
}

async function steam(query: string): Promise<Enrichment | null> {
  const r: any = await (await fetch(
    `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(query)}&cc=br&l=portuguese`,
  )).json();
  const g = r?.items?.[0];
  if (!g) return null;
  const price = g.price ? `R$ ${(g.price.final / 100).toFixed(2).replace(".", ",")}` : "grátis / sem preço";
  return { kind: "steam", name: g.name, link: `https://store.steampowered.com/app/${g.id}`, price, poster: g.tiny_image };
}

async function steamApp(id: string): Promise<Enrichment | null> {
  const r: any = await (await fetch(`https://store.steampowered.com/api/appdetails?appids=${id}&cc=br&l=portuguese`)).json();
  const d = r?.[id]?.data;
  if (!d) return null;
  const price = d.is_free ? "grátis" : d.price_overview?.final_formatted ?? "sem preço";
  return { kind: "steam", name: d.name, link: `https://store.steampowered.com/app/${id}`, price, poster: d.header_image };
}
