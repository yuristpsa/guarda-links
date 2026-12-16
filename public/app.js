const CATS = { "": "Tudo", filme: "Filmes", serie: "Séries", curso: "Cursos", ferramenta: "Ferramentas/IA", vaga: "Vagas", produto: "Produtos", jogo: "Jogos",
  livro: "Livros", receita: "Receitas", lugar: "Lugares", artigo: "Artigos", outro: "Outros" };
const SINGULAR = { filme: "Filme", serie: "Série", curso: "Curso", ferramenta: "Ferramenta/IA", vaga: "Vaga", produto: "Produto", jogo: "Jogo",
  livro: "Livro", receita: "Receita", lugar: "Lugar", artigo: "Artigo", outro: "Outro" };
const state = { category: "", status: "novo", q: "", counts: {} };
const $ = (s) => document.querySelector(s);

function getToken() { try { return localStorage.getItem("gl_token") || ""; } catch { return ""; } }
function setToken(t) { try { localStorage.setItem("gl_token", t); } catch {} }
let token = getToken();

async function call(path, opts = {}) {
  const res = await fetch(path, { ...opts, headers: { "content-type": "application/json", authorization: `Bearer ${token}`, ...opts.headers } });
  if (res.status === 401) { await askLogin(); return call(path, opts); }
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
  return res.json();
}

function askLogin() {
  return new Promise((resolve) => {
    const d = $("#login");
    d.onclose = () => { token = $("#token").value.trim(); setToken(token); resolve(); };
    d.showModal();
  });
}

function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove("show"), 2500);
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function renderChips() {
  $("#cats").innerHTML = Object.entries(CATS).map(([k, v]) => {
    const n = k ? state.counts[k] : Object.values(state.counts).reduce((a, b) => a + b, 0);
    if (k && !n && state.category !== k) return "";
    return `<button data-cat="${k}" class="${state.category === k ? "on" : ""}">${v}${n ? ` · ${n}` : ""}</button>`;
  }).join("");
}

const ENRICHABLE = ["filme", "serie", "jogo"];

function enrichHtml(it) {
  if (!it.enriched_json) {
    if (!ENRICHABLE.includes(it.category)) return "";
    const what = it.category === "jogo" ? "Preço na Steam" : "Onde assistir";
    const miss = it.enriched_at ? `<div>Não encontrei. Corrija o nome e tente de novo.</div>` : "";
    return `<form class="enrich find" data-id="${it.id}">${miss}
      <input name="subject" value="${esc(it.subject || "")}" placeholder="Nome do ${it.category === "jogo" ? "jogo" : "filme/série"}" aria-label="Nome">
      <button>${what}</button></form>`;
  }
  const e = JSON.parse(it.enriched_json);
  if (e.kind === "tmdb") {
    const prov = e.providers?.length
      ? `<div class="prov">${e.providers.map((p) => `<span><img src="${esc(p.logo)}" alt="">${esc(p.name)} <small>(${esc(p.type)})</small></span>`).join("")}</div>`
      : "<div>Não encontrado em streaming no Brasil agora.</div>";
    return `<div class="enrich"><a href="${esc(e.link)}" target="_blank" rel="noopener">Onde assistir: ${esc(e.name)}${e.year ? ` (${esc(e.year)})` : ""}</a>${prov}</div>`;
  }
  if (e.kind === "steam") return `<div class="enrich"><a href="${esc(e.link)}" target="_blank" rel="noopener">Steam: ${esc(e.name)}</a> · ${esc(e.price)}</div>`;
  return "";
}

function actionsHtml(it, openLabel = "Abrir") {
  const opts = Object.keys(SINGULAR).map((k) => `<option value="${k}" ${k === it.category ? "selected" : ""}>${SINGULAR[k]}</option>`).join("");
  const moves = it.status === "novo"
    ? `<button data-act="visto">✓ Visto</button><button data-act="arquivado">Arquivar</button>`
    : `<button data-act="novo">Voltar p/ pendentes</button>`;
  return `<div class="actions"><a href="${esc(it.url)}" target="_blank" rel="noopener">${openLabel}</a>${moves}
    <select data-act="category" aria-label="Categoria">${opts}</select></div>`;
}

function watchHtml(e) {
  if (e.kind === "steam") return `<div class="watch"><a href="${esc(e.link)}" target="_blank" rel="noopener">Steam · ${esc(e.price)}</a></div>`;
  if (!e.providers?.length) return `<div class="watch none">Não está em streaming no Brasil agora · <a href="${esc(e.link)}" target="_blank" rel="noopener">ver detalhes</a></div>`;
  return `<a class="watch" href="${esc(e.link)}" target="_blank" rel="noopener">${e.providers.map((p) =>
    `<span><img src="${esc(p.logo)}" alt="">${esc(p.name)} <small>${esc(p.type)}</small></span>`).join("")}</a>`;
}

function workCard(it) {
  const e = it.enriched_json ? JSON.parse(it.enriched_json) : null;
  const icon = it.category === "jogo" ? "🎮" : it.category === "serie" ? "📺" : "🎬";
  const name = e?.name || it.subject;
  const img = e?.poster || it.image;
  const body = e
    ? watchHtml(e) + `<button class="fix" data-fix>nome errado?</button>`
    : enrichHtml(it);
  return `<article class="card work-card" data-id="${it.id}">
    <div class="top">
      ${img ? `<img class="thumb poster" src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}
      <div class="work-main">
        <div class="work">${icon} <strong>${esc(name || "Nome não identificado")}</strong>${e?.year ? ` <span>(${esc(e.year)})</span>` : ""}</div>
        ${body}
      </div>
    </div>
    <div class="meta post-line">post do ${esc(it.source)} · ${new Date(it.created_at + "Z").toLocaleDateString("pt-BR")}${it.note ? ` · “${esc(it.note)}”` : ""}</div>
    ${actionsHtml(it, "Ver post")}
  </article>`;
}

function card(it) {
  if (ENRICHABLE.includes(it.category)) return workCard(it);
  const tags = JSON.parse(it.tags || "[]");
  const thumb = it.image;
  const opts = Object.keys(SINGULAR).map((k) => `<option value="${k}" ${k === it.category ? "selected" : ""}>${SINGULAR[k]}</option>`).join("");
  const moves = it.status === "novo"
    ? `<button data-act="visto">✓ Visto</button><button data-act="arquivado">Arquivar</button>`
    : `<button data-act="novo">Voltar p/ pendentes</button>`;
  return `<article class="card" data-id="${it.id}">
    <div class="top">
      ${thumb ? `<img class="thumb" src="${esc(thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}
      <div><h3><a href="${esc(it.url)}" target="_blank" rel="noopener">${esc(it.title || it.url)}</a></h3>
      ${it.description ? `<p class="desc">${esc(it.description)}</p>` : ""}</div>
    </div>
    <div class="meta"><span>${esc(it.source)}</span><span>·</span><span>${new Date(it.created_at + "Z").toLocaleDateString("pt-BR")}</span>
      ${tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}
      ${it.note ? `<span>· “${esc(it.note)}”</span>` : ""}
      ${it.needs_review ? `<span class="review">· revisar categoria</span>` : ""}</div>
    ${enrichHtml(it)}
    <div class="actions"><a href="${esc(it.url)}" target="_blank" rel="noopener">Abrir</a>${moves}
      <select data-act="category" aria-label="Categoria">${opts}</select></div>
  </article>`;
}

async function load() {
  const p = new URLSearchParams({ status: state.status });
  if (state.category) p.set("category", state.category);
  if (state.q) p.set("q", state.q);
  const [items, stats] = await Promise.all([call(`/api/items?${p}`), call("/api/stats")]);
  state.counts = {};
  for (const s of stats) if (s.status === state.status) state.counts[s.category] = s.n;
  renderChips();
  $("#list").innerHTML = items.length ? items.map(card).join("")
    : `<div class="empty">${state.status === "novo" ? "Nada pendente aqui. Mande links para o bot no WhatsApp." : "Vazio."}</div>`;
}

async function update(id, patch) {
  await call(`/api/items/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
  await load();
}

$("#cats").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  state.category = b.dataset.cat; load();
});
$("#tabs").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  state.status = b.dataset.status;
  document.querySelectorAll("#tabs button").forEach((x) => x.classList.toggle("on", x === b));
  load();
});
let qTimer;
$("#q").addEventListener("input", (e) => { clearTimeout(qTimer); qTimer = setTimeout(() => { state.q = e.target.value.trim(); load(); }, 250); });
$("#list").addEventListener("click", (e) => {
  const fix = e.target.closest("button[data-fix]");
  if (fix) {
    const id = fix.closest(".card").dataset.id;
    fix.outerHTML = enrichHtml({ id, category: fix.closest(".card").querySelector("select").value, subject: "", enriched_json: null });
    return;
  }
  const b = e.target.closest("button[data-act]"); if (!b) return;
  const id = b.closest(".card").dataset.id;
  update(id, { status: b.dataset.act }).then(() => toast(b.dataset.act === "novo" ? "Voltou para pendentes" : "Feito"));
});
$("#list").addEventListener("submit", async (e) => {
  const f = e.target.closest("form.find"); if (!f) return;
  e.preventDefault();
  const b = f.querySelector("button"); b.disabled = true; b.textContent = "Buscando…";
  try {
    const it = await call(`/api/items/${f.dataset.id}/enrich`, { method: "POST", body: JSON.stringify({ subject: f.subject.value }) });
    toast(it.enriched_json ? "Encontrado" : "Não encontrei");
    await load();
  } catch (err) { toast(`Erro: ${err.message}`); b.disabled = false; }
});
$("#list").addEventListener("change", (e) => {
  if (e.target.dataset.act !== "category") return;
  update(e.target.closest(".card").dataset.id, { category: e.target.value }).then(() => toast("Categoria alterada"));
});

// Compartilhar direto do Android (share target do PWA instalado)
async function handleShare() {
  const p = new URLSearchParams(location.search);
  const text = [p.get("shared_url"), p.get("shared_text"), p.get("shared_title")].filter(Boolean).join(" ");
  if (!text) return;
  history.replaceState(null, "", "/");
  try {
    const r = await call("/api/items", { method: "POST", body: JSON.stringify({ text }) });
    toast(r.map((x) => (x.status === "novo" ? `Salvo: ${x.title}` : `Já estava salvo`)).join(" · "));
  } catch (err) { toast(`Erro: ${err.message}`); }
}

$("#logout").addEventListener("click", async () => {
  try { localStorage.removeItem("gl_token"); } catch {}
  token = ""; $("#list").innerHTML = ""; $("#token").value = "";
  await askLogin(); await load();
});

if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
(async () => { if (!token) await askLogin(); await handleShare(); await load(); })();
