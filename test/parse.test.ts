import { test } from "node:test";
import assert from "node:assert/strict";
import { sameWaNumber, titleFromSlug, extractUrls, normalizeUrl, sourceOf, hintFromNote, heuristicCategory, coerceCategory, noteWithoutUrls } from "../src/parse.ts";

test("extrai e deduplica URLs, removendo rastreio", () => {
  const t = "olha esse filme https://www.instagram.com/reel/ABC123/?igsh=xyz e https://www.instagram.com/reel/ABC123/ (top)";
  assert.deepEqual(extractUrls(t), ["https://www.instagram.com/reel/ABC123/"]);
});

test("pontuação no fim não entra na URL", () => {
  assert.deepEqual(extractUrls("veja https://example.com/a."), ["https://example.com/a"]);
});

test("normalizeUrl mantém parâmetros úteis", () => {
  assert.equal(normalizeUrl("https://youtube.com/watch?v=abc&si=zzz&utm_source=wa"), "https://youtube.com/watch?v=abc");
});

test("remove ref_ do IMDb", () => {
  assert.equal(normalizeUrl("https://www.imdb.com/title/tt15398776/?ref_=nv_sr"), "https://www.imdb.com/title/tt15398776/");
});

test("sourceOf reconhece redes", () => {
  assert.equal(sourceOf("https://www.linkedin.com/posts/x"), "linkedin");
  assert.equal(sourceOf("https://m.facebook.com/story.php"), "facebook");
  assert.equal(sourceOf("https://amzn.to/3abc"), "amazon");
  assert.equal(sourceOf("https://blog.example.com"), "web");
});

test("dica do usuário define categoria", () => {
  assert.equal(hintFromNote("filme pra ver"), "filme");
  assert.equal(hintFromNote("Curso de IA"), "curso");
  assert.equal(hintFromNote("quero comprar"), "produto");
  assert.equal(hintFromNote("haha"), null);
});

test("heurística por domínio", () => {
  assert.equal(heuristicCategory("https://store.steampowered.com/app/1", ""), "jogo");
  assert.equal(heuristicCategory("https://www.mercadolivre.com.br/x", ""), "produto");
});

test("coerceCategory aceita acentos e rejeita lixo", () => {
  assert.equal(coerceCategory("Série"), "serie");
  assert.equal(coerceCategory("banana"), "outro");
});

test("nota sem URLs", () => {
  assert.equal(noteWithoutUrls("filme  https://x.com/a  bom"), "filme bom");
});

test("vagas e ferramentas", () => {
  assert.equal(hintFromNote("50 vagas .NET remotas"), "vaga");
  assert.equal(hintFromNote("ferramenta open source"), "ferramenta");
});

test("título pelo slug", () => {
  assert.equal(titleFromSlug("https://www.mercadolivre.com.br/fantasia-frade-medieval-masculina/up/MLBU5303581898"), "Fantasia frade medieval masculina");
});

test("número BR com e sem o 9", () => {
  assert.ok(sameWaNumber("5511987654321", "551187654321"));
  assert.ok(sameWaNumber("551187654321", "+55 11 8765-4321"));
  assert.ok(!sameWaNumber("551187654322", "551187654321"));
});

test("segundo usuário com e sem o 9", () => {
  assert.ok(sameWaNumber("5511976543210", "551176543210"));
  assert.ok(!sameWaNumber("551176543210", "551187654321"));
});
