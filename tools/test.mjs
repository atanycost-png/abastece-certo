#!/usr/bin/env node
/**
 * Abastece Certo — suíte de testes da lógica pura.
 *
 * O app é um arquivo HTML único, sem build e sem dependências. Para testar a
 * lógica sem duplicar código, este script lê o index.html, extrai o bloco
 * delimitado por CORE-START / CORE-END e o executa no contexto isolado do
 * node:vm. Assim o mesmo código que roda no navegador é o que é testado.
 *
 * Uso: node tools/test.mjs
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const HTML_PATH = join(ROOT, "index.html");

// ------------------------------------------------------------------ harness
let passed = 0;
let failed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed++;
    process.stdout.write(`  ok    ${name}\n`);
  } catch (err) {
    failed++;
    failures.push({ name, err });
    process.stdout.write(`  FAIL  ${name}\n        ${err.message}\n`);
  }
}

function section(title) {
  process.stdout.write(`\n${title}\n`);
}

function eq(actual, expected, label) {
  const ok = Object.is(actual, expected);
  if (!ok) {
    throw new Error(`${label || "valor"} => esperado ${format(expected)}, obtido ${format(actual)}`);
  }
}

function close(actual, expected, eps, label) {
  eps = eps === undefined ? 1e-9 : eps;
  if (typeof actual !== "number" || !isFinite(actual)) {
    throw new Error(`${label || "valor"} => esperado número ~${expected}, obtido ${format(actual)}`);
  }
  if (Math.abs(actual - expected) > eps) {
    throw new Error(`${label || "valor"} => esperado ~${expected} (±${eps}), obtido ${actual}`);
  }
}

function isNaNValue(actual, label) {
  if (!Number.isNaN(actual)) {
    throw new Error(`${label || "valor"} => esperado NaN, obtido ${format(actual)}`);
  }
}

function isNull(actual, label) {
  if (actual !== null) {
    throw new Error(`${label || "valor"} => esperado null, obtido ${format(actual)}`);
  }
}

function ok(cond, label) {
  if (!cond) throw new Error(label || "condição falsa");
}

function includes(haystack, needle, label) {
  if (typeof haystack !== "string" || haystack.indexOf(needle) === -1) {
    throw new Error(`${label || "texto"} => esperava conter ${JSON.stringify(needle)}, obtido ${format(haystack)}`);
  }
}

function notIncludes(haystack, needle, label) {
  if (typeof haystack === "string" && haystack.indexOf(needle) !== -1) {
    throw new Error(`${label || "texto"} => NÃO deveria conter ${JSON.stringify(needle)}: ${format(haystack)}`);
  }
}

function format(v) {
  if (typeof v === "number" && Number.isNaN(v)) return "NaN";
  if (typeof v === "string") return JSON.stringify(v);
  return String(v);
}

// ---------------------------------------------------------------- extração
function loadCore() {
  const html = readFileSync(HTML_PATH, "utf8");
  const match = html.match(/\/\* CORE-START \*\/([\s\S]*?)\/\* CORE-END \*\//);
  if (!match) {
    throw new Error("Bloco CORE-START/CORE-END não encontrado em index.html");
  }
  const script = match[1];
  const context = vm.createContext({});
  const core = vm.runInContext(`${script}\n;AC`, context, { filename: "ac-core.js" });
  if (!core || typeof core !== "object") {
    throw new Error("O bloco CORE não expôs o objeto AC");
  }
  return { core, script, html };
}

// ------------------------------------------------------------------- testes
const { core: AC, html } = loadCore();

section("parseNumber — entrada de preço pt-BR");
[
  ["5,89", 5.89],
  ["5.89", 5.89],
  ["1.234,56", 1234.56],
  ["1,234.56", 1234.56],
  ["1.234.567,89", 1234567.89],
  ["1,234,567.89", 1234567.89],
  ["R$ 5,89", 5.89],
  ["r$5,89", 5.89],
  [" 5,89 ", 5.89],
  ["5,", 5],
  [",5", 5],
  ["0", 0],
  ["1234", 1234],
  ["1.234", 1.234],
  ["5.899", 5.899],
  ["5.890", 5.89],
  ["4.099", 4.099],
  ["12.345", 12.345],
  ["10.500", 10.5],
  ["1.234.567", 1234567],
  ["12.34", 12.34],
  ["10,5 km/L", 10.5],
  ["7,3km/l", 7.3],
  ["5,89 reais", 5.89]
].forEach(([input, expected]) => {
  test(`parseNumber(${JSON.stringify(input)}) === ${expected}`, () => {
    eq(AC.parseNumber(input), expected);
  });
});

section("parseNumber — entradas inválidas");
["", "   ", "abc", "R$", ",", ".", "-3", "+3", "5,8,9", "5.8.9", "1e3", "1.2.3", "NaN", "Infinity", "5 89"].forEach((input) => {
  test(`parseNumber(${JSON.stringify(input)}) é NaN`, () => {
    isNaNValue(AC.parseNumber(input));
  });
});

section("parseNumber — rejeições que a v1 aceitava errado");
[
  ["５,89", "dígitos fullwidth (não podem virar 89)"],
  ["0x10", "hexadecimal"],
  ["0b11", "binário"],
  ["5,89abc", "letras grudadas"],
  ["1,234.56abc", "texto após número"],
  ["R$ 5,89 BRL", "código de moeda no fim"],
  ["1 234,56", "espaço como separador de milhar"]
].forEach(([input, why]) => {
  test(`parseNumber(${JSON.stringify(input)}) é NaN (${why})`, () => {
    isNaNValue(AC.parseNumber(input));
  });
});

test("parseNumber(null) é NaN", () => isNaNValue(AC.parseNumber(null)));
test("parseNumber(undefined) é NaN", () => isNaNValue(AC.parseNumber(undefined)));

section("parsePositive / parsePrice / parseKmL / priceStatus");
test('parsePositive("0") é NaN (combustível grátis não existe)', () => isNaNValue(AC.parsePositive("0")));
test('parsePositive("5,89") === 5.89', () => eq(AC.parsePositive("5,89"), 5.89));
test('parsePrice("6,54") === 6.54', () => eq(AC.parsePrice("6,54"), 6.54));
test('parsePrice("5.899") === 5.899 (3 casas com ponto)', () => eq(AC.parsePrice("5.899"), 5.899));
test('parsePrice("100") é NaN (acima do teto de 99,99)', () => isNaNValue(AC.parsePrice("100")));
test('parsePrice("500") é NaN (erro de vírgula não gera veredito)', () => isNaNValue(AC.parsePrice("500")));
test('parsePrice("abc") é NaN', () => isNaNValue(AC.parsePrice("abc")));
test('parseKmL("12,5") === 12.5', () => eq(AC.parseKmL("12,5"), 12.5));
test('parseKmL("0,4") é NaN (abaixo do mínimo)', () => isNaNValue(AC.parseKmL("0,4")));
test('parseKmL("61") é NaN (acima do máximo)', () => isNaNValue(AC.parseKmL("61")));
test('parseKmL("0") é NaN', () => isNaNValue(AC.parseKmL("0")));
test("isValidKmL aceita número na faixa e rejeita o resto", () => {
  eq(AC.isValidKmL(12), true);
  eq(AC.isValidKmL(0.5), true);
  eq(AC.isValidKmL(60), true);
  eq(AC.isValidKmL(0.1), false);
  eq(AC.isValidKmL(61), false);
  eq(AC.isValidKmL("12"), false);
  eq(AC.isValidKmL(NaN), false);
  eq(AC.isValidKmL(Infinity), false);
});
test('priceStatus("") === "empty"', () => eq(AC.priceStatus(""), "empty"));
test('priceStatus("   ") === "empty"', () => eq(AC.priceStatus("   "), "empty"));
test('priceStatus("abc") === "invalid"', () => eq(AC.priceStatus("abc"), "invalid"));
test('priceStatus("0") === "invalid"', () => eq(AC.priceStatus("0"), "invalid"));
test('priceStatus("500") === "invalid" (teto de preço)', () => eq(AC.priceStatus("500"), "invalid"));
test('priceStatus("5,89") === "ok"', () => eq(AC.priceStatus("5,89"), "ok"));

section("formatação pt-BR");
test("fmtNum(67.7419, 1) === '67,7'", () => eq(AC.fmtNum(67.7419, 1), "67,7"));
test("fmtNum(1234.5, 1) === '1.234,5'", () => eq(AC.fmtNum(1234.5, 1), "1.234,5"));
test("fmtNum(69.5238, 1) === '69,5'", () => eq(AC.fmtNum(69.5238, 1), "69,5"));
test("fmtNum(NaN) === '—'", () => eq(AC.fmtNum(NaN), "\u2014"));
test("fmtNum(Infinity) === '—'", () => eq(AC.fmtNum(Infinity), "\u2014"));
test("fmtBRL(5.89) === 'R$ 5,89'", () => eq(AC.fmtBRL(5.89), "R$ 5,89"));
test("fmtBRL(1234.5) === 'R$ 1.234,50'", () => eq(AC.fmtBRL(1234.5), "R$ 1.234,50"));
test("fmtBRL(1.4377) === 'R$ 1,44'", () => eq(AC.fmtBRL(1.4377), "R$ 1,44"));
test("pctLabel(70) === '70%'", () => eq(AC.pctLabel(70), "70%"));
test("pctLabel(71.5) === '71,5%'", () => eq(AC.pctLabel(71.5), "71,5%"));
test("pctLabel(69.5238) === '69,5%'", () => eq(AC.pctLabel(69.5238), "69,5%"));
test("fmtNum(-0) === '0' (não exibe -0)", () => eq(AC.fmtNum(-0, 0), "0"));

section("toInputValue — repreenchimento sem perder precisão");
test("toInputValue(10.5) === '10,5'", () => eq(AC.toInputValue(10.5), "10,5"));
test("toInputValue(10) === '10'", () => eq(AC.toInputValue(10), "10"));
test("toInputValue(12.35) === '12,35' (não arredonda)", () => eq(AC.toInputValue(12.35), "12,35"));
test("toInputValue(NaN) === ''", () => eq(AC.toInputValue(NaN), ""));
test("ida e volta: toInputValue(parsePositive('12,35')) é reparseável", () => {
  close(AC.parsePositive(AC.toInputValue(AC.parsePositive("12,35"))), 12.35, 1e-12);
});

section("fastResult — regra dos 70/71%");
test("3,99 / 5,89 -> índice 67,74% e ETANOL no limite 70", () => {
  const r = AC.fastResult(5.89, 3.99, 70);
  ok(r, "resultado não pode ser null");
  close(r.pct, 67.7419, 1e-3);
  eq(r.verdict, "etanol");
  close(r.diffPp, -2.2581, 1e-3);
});
test("mesmo preço com limite 67% -> GASOLINA", () => {
  const r = AC.fastResult(5.89, 3.99, 67);
  eq(r.verdict, "gasolina");
});
test("4,20 / 5,89 = 71,3%: limite 70,5% -> GASOLINA", () => {
  const r = AC.fastResult(5.89, 4.2, 70.5);
  close(r.pct, 71.3073, 1e-3);
  eq(r.verdict, "gasolina");
});
test("4,20 / 5,89 = 71,3%: limite 71% -> empate técnico (0,3 p.p.)", () => {
  eq(AC.fastResult(5.89, 4.2, 71).verdict, "empate");
});
test("4,20 / 5,89 = 71,3%: limite 72% -> ETANOL", () => {
  eq(AC.fastResult(5.89, 4.2, 72).verdict, "etanol");
});
test("índice exatamente igual ao limite -> empate técnico", () => {
  const r = AC.fastResult(10, 7, 70);
  close(r.pct, 70, 1e-12);
  eq(r.verdict, "empate");
  close(r.gapPp, 0, 1e-12);
});
test("diferença de 0,4 p.p. -> empate técnico (tolerância 0,5 p.p.)", () => {
  eq(AC.fastResult(10, 7.04, 70).verdict, "empate");
});
test("diferença de 0,6 p.p. -> gasolina (fora da tolerância)", () => {
  eq(AC.fastResult(10, 7.06, 70).verdict, "gasolina");
});
test("diferença de 0,4 p.p. para baixo -> empate técnico", () => {
  eq(AC.fastResult(10, 6.96, 70).verdict, "empate");
});
test("g preço inválido -> null", () => isNull(AC.fastResult("abc", 3.99, 70)));
test("e preço zero -> null", () => isNull(AC.fastResult(5.89, 0, 70)));
test("limite zero -> null", () => isNull(AC.fastResult(5.89, 3.99, 0)));
test("limite inválido -> null", () => isNull(AC.fastResult(5.89, 3.99, "x")));
test("etanol mais caro que gasolina -> GASOLINA", () => {
  eq(AC.fastResult(5.0, 6.0, 70).verdict, "gasolina");
});
test("preços altos continuam válidos", () => {
  const r = AC.fastResult(8.99, 6.99, 70);
  close(r.pct, 77.7530, 1e-3);
  eq(r.verdict, "gasolina");
});
test("preço 500 é rejeitado (sem veredito absurdo)", () => isNull(AC.fastResult(500, 4.14, 72)));

section("fronteira exata do empate (±0,5 p.p.)");
test("diferença exatamente +0,5 p.p. -> gasolina (regra é < 0,5)", () => {
  const r = AC.fastResult(10, 7.05, 70);
  close(r.diffPp, 0.5, 1e-9);
  eq(r.verdict, "gasolina");
});
test("diferença exatamente -0,5 p.p. -> etanol", () => {
  const r = AC.fastResult(10, 6.95, 70);
  close(r.diffPp, -0.5, 1e-9);
  eq(r.verdict, "etanol");
});
test("roundPp elimina ruído de ponto flutuante", () => {
  eq(AC.roundPp(-0.499999999999993), -0.5);
  eq(AC.roundPp(0.499999999999993), 0.5);
  eq(AC.roundPp(0.1234567891234), 0.123456789);
});

section("preciseResult — custo por km");
const base = AC.preciseResult(5.89, 3.99, 10.5, 7.3);
test("resultado válido para 10,5 / 7,3 km/L", () => ok(base, "resultado não pode ser null"));
test("custo por 100 km: gasolina R$ 56,10", () => close(base.per100Gas, 56.095238, 1e-5));
test("custo por 100 km: etanol R$ 54,66", () => close(base.per100Eta, 54.657534, 1e-5));
test("limite pessoal 69,52%", () => close(base.personalPct, 69.523810, 1e-5));
test("índice de preço 67,74% -> ETANOL", () => {
  close(base.pct, 67.7419, 1e-3);
  eq(base.verdict, "etanol");
});
test("economia por 100 km = R$ 1,44", () => close(base.savingsPer100, 1.437704, 1e-5));
test("preço de equilíbrio do etanol = R$ 4,09", () => close(base.breakEvenEta, 4.094952, 1e-5));
test("preço de equilíbrio da gasolina = R$ 5,74", () => close(base.breakEvenGas, 5.739041, 1e-5));
test("consumo em litros por 100 km", () => {
  close(base.litersPer100Gas, 9.523810, 1e-5);
  close(base.litersPer100Eta, 13.698630, 1e-5);
});
test("gasolina vence quando o etanol está caro", () => {
  const r = AC.preciseResult(5.89, 4.5, 10.5, 7.3);
  eq(r.verdict, "gasolina");
  close(r.savingsPer100, Math.abs(r.per100Gas - r.per100Eta), 1e-9);
});
test("preço de equilíbrio confere com o preço praticado no empate", () => {
  const r = AC.preciseResult(5.89, 4.094952, 10.5, 7.3);
  eq(r.verdict, "empate");
});
test("consumo zero -> null", () => isNull(AC.preciseResult(5.89, 3.99, 0, 7.3)));
test("consumo negativo textual -> null", () => isNull(AC.preciseResult(5.89, 3.99, "-10", 7.3)));
test("preço faltando -> null", () => isNull(AC.preciseResult("", 3.99, 10.5, 7.3)));
test("consumos iguais -> limite pessoal 100% (etanol nunca vence)", () => {
  const r = AC.preciseResult(5.0, 4.9, 10, 10);
  close(r.personalPct, 100, 1e-9);
  eq(r.verdict, "etanol");
});

section("gauge");
test("gaugePos(55) === 0", () => close(AC.gaugePos(55), 0, 1e-12));
test("gaugePos(85) === 100", () => close(AC.gaugePos(85), 100, 1e-12));
test("gaugePos(70) === 50", () => close(AC.gaugePos(70), 50, 1e-12));
test("gaugePos(50) clampa em 0", () => close(AC.gaugePos(50), 0, 1e-12));
test("gaugePos(90) clampa em 100", () => close(AC.gaugePos(90), 100, 1e-12));
test("gaugePos(NaN) === 0", () => close(AC.gaugePos(NaN), 0, 1e-12));
test("gaugeOutside(54) / gaugeOutside(55)", () => {
  eq(AC.gaugeOutside(54), true);
  eq(AC.gaugeOutside(55), false);
  eq(AC.gaugeOutside(85), false);
  eq(AC.gaugeOutside(86), true);
});

section("consistência veredito × texto × cor (bug da v1)");
test("empate técnico NUNCA diz 'acima' ou 'abaixo' do limite", () => {
  const r = AC.fastResult(5.0, 3.51, 70); // 70,2% vs limite 70% -> empate
  eq(r.verdict, "empate");
  const txt = AC.gapText(r);
  includes(txt, "dentro da margem");
  notIncludes(txt, "acima");
  notIncludes(txt, "abaixo");
});
test("veredito etanol diz 'abaixo do limite'", () => {
  const txt = AC.gapText(AC.fastResult(5.89, 3.99, 72));
  includes(txt, "abaixo do limite");
});
test("veredito gasolina diz 'acima do limite'", () => {
  const txt = AC.gapText(AC.fastResult(5.89, 4.8, 72));
  includes(txt, "acima do limite");
});
test("invariante: empate implica |diferença| < EPS_PP", () => {
  for (let g = 3; g <= 9; g += 0.1) {
    for (let e = 2; e <= 7; e += 0.05) {
      for (let t = 55; t <= 85; t += 0.5) {
        const r = AC.fastResult(g, e, t);
        if (!r) continue;
        if (r.verdict === "empate") {
          if (!(r.gapPp < AC.EPS_PP)) {
            throw new Error(`empate com gap ${r.gapPp} em g=${g} e=${e} t=${t}`);
          }
          if (/acima|abaixo/.test(AC.gapText(r))) {
            throw new Error(`texto contraditório em g=${g} e=${e} t=${t}: ${AC.gapText(r)}`);
          }
        } else if (r.gapPp < AC.EPS_PP) {
          throw new Error(`deveria ser empate em g=${g} e=${e} t=${t}`);
        }
      }
    }
  }
});

section("avisos de sanidade");
test("preços normais não geram aviso", () => {
  eq(AC.sanityWarnings(AC.fastResult(6.54, 4.14, 72)).length, 0);
});
test("preço no limite superior ainda é válido e gera aviso", () => {
  const r = AC.fastResult(9.9, 4.14, 72);
  ok(r, "9,90 deveria ser válido");
  const w = AC.sanityWarnings(r);
  ok(w.some((t) => /gasolina/i.test(t)), `avisos: ${w.join(" | ")}`);
});
test("etanol absurdamente caro gera aviso de relação", () => {
  const w = AC.sanityWarnings(AC.fastResult(5.0, 6.0, 72));
  ok(w.some((t) => /Relação|relação/i.test(t)), "deveria avisar relação fora da faixa");
});
test("consumos incoerentes no modo preciso geram aviso", () => {
  const w = AC.sanityWarnings(AC.preciseResult(6.54, 4.14, 12, 11.5));
  ok(w.some((t) => /Consumos inconsistentes/i.test(t)), `avisos: ${w.join(" | ")}`);
});
test("consumos coerentes não geram aviso", () => {
  eq(AC.sanityWarnings(AC.preciseResult(6.54, 4.14, 12, 8.6)).length, 0);
});
test("sanityWarnings(null) === []", () => eq(AC.sanityWarnings(null).length, 0));
test("rótulos de veredito", () => {
  eq(AC.verdictLabel("etanol"), "Abasteça com ETANOL");
  eq(AC.verdictLabel("gasolina"), "Abasteça com GASOLINA");
  eq(AC.verdictLabel("empate"), "Empate técnico — indiferente");
  eq(AC.verdictLabel("outro"), "");
});
test("shareText do modo rápido menciona o veredito", () => {
  const s = AC.shareText(AC.fastResult(5.89, 3.99, 70));
  includes(s, "ETANOL");
  includes(s, "67,7%");
  includes(s, "70%");
  notIncludes(s, "NaN");
  notIncludes(s, "undefined");
});
test("shareText do modo preciso menciona custos", () => {
  const s = AC.shareText(AC.preciseResult(5.89, 3.99, 10.5, 7.3));
  includes(s, "ETANOL");
  includes(s, "R$ 54,66");
  includes(s, "R$ 56,10");
  notIncludes(s, "NaN");
});
test("shareText(null) === ''", () => eq(AC.shareText(null), ""));

section("v3 — preços de referência ANP");
const samplePrices = {
  fonte: "ANP — Levantamento de Preços",
  semana: { inicio: "2026-10-04", fim: "2026-10-10" },
  brasil: {
    gasolinaComum: { media: 6.54, min: 5.39, max: 8.99, postos: 4474 },
    gasolinaAditivada: { media: 6.72 },
    etanol: { media: 4.14 }
  },
  estados: {
    SP: { gasolinaComum: 6.36, etanol: 3.86 },
    RN: { gasolinaComum: 6.6, etanol: 5.03 },
    XX: {},
    "s": { gasolinaComum: 1, etanol: 1 }
  }
};
test("normalizePrices aceita o schema do precos.json", () => {
  const p = AC.normalizePrices(samplePrices);
  ok(p, "deveria normalizar");
  close(p.brasil.gasolina, 6.54, 1e-12);
  close(p.brasil.aditivada, 6.72, 1e-12);
  close(p.brasil.etanol, 4.14, 1e-12);
  close(p.estados.SP.gasolina, 6.36, 1e-12);
  close(p.estados.SP.etanol, 3.86, 1e-12);
  eq(Object.keys(p.estados).length, 2, "UFs inválidas devem ser descartadas");
  eq(p.semana.inicio, "2026-10-04");
});
test("normalizePrices rejeita dados incompletos", () => {
  isNull(AC.normalizePrices(null));
  isNull(AC.normalizePrices({}));
  isNull(AC.normalizePrices({ brasil: {} }));
  isNull(AC.normalizePrices({ brasil: { gasolinaComum: { media: 6.54 } } }), "falta etanol");
  isNull(AC.normalizePrices({ brasil: { gasolinaComum: { media: 0 }, etanol: { media: 4 } } }), "média zero");
  isNull(AC.normalizePrices({ brasil: { gasolinaComum: { media: "abc" }, etanol: { media: 4 } } }), "média inválida");
});
test("normalizePrices tolera semana malformada e estados ruins", () => {
  const p = AC.normalizePrices({
    brasil: { gasolinaComum: { media: 6.5 }, etanol: { media: 4.1 } },
    semana: { inicio: "2026-10", fim: "x" },
    estados: { sp: { gasolinaComum: 1, etanol: 1 } }
  });
  ok(p);
  isNull(p.semana, "semana inválida deve virar null");
  eq(Object.keys(p.estados).length, 0);
});
test("normalizePrices lê municípios e descarta inválidos", () => {
  const p = AC.normalizePrices({
    brasil: { gasolinaComum: { media: 6.5 }, etanol: { media: 4.1 } },
    municipios: {
      SP: { "São Paulo": [6.12, 4.35], Campinas: [null, 4.1], Ruim: [1, 99] },
      sp: { X: [6, 4] },
      RJ: { "Niterói": { gasolinaComum: 6.6, etanol: 4.9 } }
    }
  });
  ok(p);
  close(p.municipios.SP["São Paulo"].gasolina, 6.12, 1e-12);
  close(p.municipios.SP["São Paulo"].etanol, 4.35, 1e-12);
  isNull(p.municipios.SP.Campinas.gasolina, "gasolina ausente vira null");
  close(p.municipios.SP.Campinas.etanol, 4.1, 1e-12);
  eq(p.municipios.SP.Ruim, undefined, "fora da faixa é descartado");
  eq(p.municipios.sp, undefined, "UF minúscula é descartada");
  close(p.municipios.RJ["Niterói"].gasolina, 6.6, 1e-12);
});
test("haversineKm: São Paulo–Rio fica perto de 357 km", () => {
  close(AC.haversineKm(-23.5505, -46.6333, -22.9068, -43.1729), 357, 5);
  close(AC.haversineKm(-23.5505, -46.6333, -23.5505, -46.6333), 0, 1e-9);
});
test("diasDesdeSemana conta dias locais e lida com lixo", () => {
  eq(AC.diasDesdeSemana("2026-11-21", new Date("2026-11-27T12:00:00")), 6);
  eq(AC.diasDesdeSemana("2026-11-21", new Date("2026-11-21T23:00:00")), 0);
  eq(AC.diasDesdeSemana("2026-11-28", new Date("2026-11-21T12:00:00")), -7);
  ok(Number.isNaN(AC.diasDesdeSemana("21/11/2026", new Date("2026-11-27T12:00:00"))));
  ok(Number.isNaN(AC.diasDesdeSemana("", new Date())));
});
test("tendenciaPrecos compara as duas últimas semanas", () => {
  const prices = {
    historico: [
      { semana: "2026-11-08_2026-11-14", brasil: { gasolina: 6.54, aditivada: 6.72, etanol: 4.14 }, estados: { SP: { gasolina: 6.36, etanol: 3.86 } } },
      { semana: "2026-11-15_2026-11-21", brasil: { gasolina: 6.47, aditivada: 6.64, etanol: 4.29 }, estados: { SP: { gasolina: 6.4, etanol: 4.11 } } }
    ]
  };
  const br = AC.tendenciaPrecos(prices, "");
  close(br.gasolina, -0.07, 1e-9);
  close(br.etanol, 0.15, 1e-9);
  close(br.aditivada, -0.08, 1e-9);
  const sp = AC.tendenciaPrecos(prices, "SP");
  close(sp.gasolina, 0.04, 1e-9);
  close(sp.etanol, 0.25, 1e-9);
  isNull(AC.tendenciaPrecos({ historico: [prices.historico[0]] }, ""));
  isNull(AC.tendenciaPrecos({}, ""));
  isNull(AC.tendenciaPrecos(prices, "XX"));
});
test("validarBackup aceita só o formato e as chaves esperadas", () => {
  const ok = AC.validarBackup({    app: "abastece-certo",
    versao: 1,
    dados: { "ac.theme": "dark", "ac.v2": "{}", "outra.chave": "x", "ac.v4.fills": "[1]" }
  });
  eq(ok.ok, true);
  eq(ok.total, 3);
  eq(Object.keys(ok.dados).sort().join(","), "ac.theme,ac.v2,ac.v4.fills");
  eq(AC.validarBackup({ app: "outro", dados: { "ac.theme": "dark" } }).ok, false);
  eq(AC.validarBackup({ app: "abastece-certo", dados: {} }).ok, false);
  eq(AC.validarBackup(null).ok, false);
  eq(AC.validarBackup({ app: "abastece-certo", dados: { "ac.x": 123 } }).ok, false);
});
test("parseOverpassStations ordena por distância e descarta inválidos", () => {
  const json = {
    elements: [
      { type: "node", id: 1, lat: -23.56, lon: -46.64, tags: { name: "Posto B" } },
      { type: "node", id: 2, lat: -23.551, lon: -46.633, tags: { brand: "Ipiranga" } },
      { type: "node", id: 3, lat: -23.56, lon: -46.64, tags: { name: "Duplicado" } },
      { type: "node", id: 4, lat: 999, lon: 0, tags: { name: "Inválido" } },
      { type: "way", id: 5, center: { lat: -23.552, lon: -46.634 }, tags: { name: "Posto C" } }
    ]
  };
  const lista = AC.parseOverpassStations(json, -23.5505, -46.6333, 12);
  eq(lista.length, 3, "duplicado e inválido saem");
  eq(lista[0].name, "Ipiranga", "marca vira nome quando falta name");
  ok(lista[0].distanceKm < lista[1].distanceKm, "ordenado por distância");
  eq(lista.map((s) => s.name).sort().join("|"), "Ipiranga|Posto B|Posto C");
  eq(AC.parseOverpassStations(null, 0, 0).length, 0);
  eq(AC.parseOverpassStations({ elements: [] }, 0, 0).length, 0);
  eq(AC.parseOverpassStations({ elements: [{ lat: 1 }] }, 1, 1).length, 0);
});
test("parsePhotonStations filtra tipo, raio e repetidos", () => {
  const perto = {
    properties: { osm_key: "amenity", osm_value: "fuel", osm_type: "N", osm_id: 1, name: "Posto A" },
    geometry: { coordinates: [-46.6333, -23.5505] }
  };
  const longe = {
    properties: { osm_key: "amenity", osm_value: "fuel", osm_type: "N", osm_id: 2, name: "Posto Longe" },
    geometry: { coordinates: [-46.6, -23.5] }
  };
  const bar = {
    properties: { osm_key: "amenity", osm_value: "bar", osm_type: "N", osm_id: 3, name: "Bar" },
    geometry: { coordinates: [-46.633, -23.551] }
  };
  const semNome = {
    properties: { osm_key: "amenity", osm_value: "fuel", osm_type: "W", osm_id: 4, street: "Rua X" },
    geometry: { coordinates: [-46.632, -23.551] }
  };
  const json = { type: "FeatureCollection", features: [longe, bar, perto, semNome, perto] };
  const lista = AC.parsePhotonStations(json, -23.5505, -46.6333, 12, 2.5);
  eq(lista.length, 2, "fora do raio, bar e repetido saem");
  eq(lista[0].name, "Posto A", "mais perto primeiro");
  eq(lista[1].name, "Rua X", "rua vira nome quando falta name");
  ok(lista[0].distanceKm < lista[1].distanceKm, "ordenado por distância");
  eq(AC.parsePhotonStations(null, 0, 0).length, 0);
  eq(AC.parsePhotonStations({ features: [] }, 0, 0).length, 0);
});
test("weightedKmL usa média harmônica cidade/estrada", () => {
  close(AC.weightedKmL(10, 14, 100), 10, 1e-9, "100% cidade = cidade");
  close(AC.weightedKmL(10, 14, 0), 14, 1e-9, "0% cidade = estrada");
  close(AC.weightedKmL(10, 14, 50), 1 / (0.5 / 10 + 0.5 / 14), 1e-9);
  close(AC.weightedKmL("10,5", "", 70), 10.5, 1e-9, "só cidade vale para os dois");
  close(AC.weightedKmL("", "14,5", 70), 14.5, 1e-9, "só estrada vale para os dois");
  ok(Number.isNaN(AC.weightedKmL("", "", 70)));
  ok(Number.isNaN(AC.weightedKmL("abc", "xyz", 70)));
});
test("averageConsumption usa pares cheios do mesmo combustível sem atravessar lacunas", () => {
  const diario = [
    { id: "a", fuel: "gasolina", liters: 20, odometer: 1000, fullTank: true },
    { id: "b", previousId: "a", fuel: "gasolina", liters: 30, odometer: 1360, fullTank: true },
    { id: "c", previousId: "b", fuel: "gasolina", liters: 20, odometer: 1620, fullTank: true },
    { id: "d", previousId: "c", fuel: "etanol", liters: 10, odometer: 1700, fullTank: true },
    { id: "e", previousId: "d", fuel: "etanol", liters: 10, odometer: 1780, fullTank: true },
    { id: "f", previousId: "e", fuel: "etanol", liters: 5, odometer: 1850, fullTank: false },
    { id: "g", previousId: "f", fuel: "etanol", liters: 30, odometer: 2100, fullTank: true },
    { id: "h", fuel: "gasolina", liters: 10, km: 100 },
  ];
  const g = AC.averageConsumption(diario, "gasolina");
  close(g.kmL, 620 / 50, 1e-9);
  eq(g.entries, 2);
  close(g.liters, 50, 1e-9);
  close(AC.averageConsumption(diario, "etanol").kmL, 8, 1e-9);
  isNull(AC.averageConsumption([], "gasolina"));
  isNull(AC.averageConsumption(null, "gasolina"));
  isNull(AC.averageConsumption(diario.filter(f => f.id !== "b"), "gasolina"));
  isNull(AC.averageConsumption(diario.slice(3).filter(f => f.id !== "f" && f.id !== "e"), "etanol"));
});
test("monthlyReport agrupa por mês e calcula custo, km/L e economia", () => {
  const fills = [
    { id: "a", fullTank: true, fuel: "gasolina", liters: 20, odometer: 45000, ts: Date.UTC(2026, 9, 5, 12), price: 6 },
    { id: "b", previousId: "a", fullTank: true, fuel: "gasolina", liters: 50, odometer: 45620, ts: Date.UTC(2026, 9, 20, 12), price: 6, otherPrice: 4, kmL: 10, otherKmL: 7 },
    { id: "c", previousId: "b", fullTank: true, fuel: "etanol", liters: 30, odometer: 45980, ts: Date.UTC(2026, 10, 2, 12), price: 4, otherPrice: 6, kmL: 7, otherKmL: 10 }
  ];
  const r = AC.monthlyReport(fills);
  eq(r.months.length, 2);
  const out = r.months[0];
  eq(out.month, "2026-10");
  close(out.cost, 70 * 6, 1e-9);
  close(out.kmL, 620 / 50, 1e-9);
  close(out.savings, (620 / 7) * 4 - 50 * 6, 1e-9);
  close(out.km, 620, 1e-9);
  eq(r.totals.months, 2);
  close(r.totals.cost, 70 * 6 + 30 * 4, 1e-9);
  close(r.totals.km, 620, 1e-9);
  close(r.totals.kmL, 620 / 50, 1e-9);
  eq(r.months[1].savings, 0);
  isNull(r.months[1].kmL);
  const vazio = AC.monthlyReport([]);
  eq(vazio.months.length, 0);
  isNull(vazio.totals.kmL);
});
test("monthlyReport agrega economia por posto", () => {
  const fills = [
    { id: "base", fullTank: true, fuel: "gasolina", liters: 20, odometer: 1000, ts: Date.UTC(2026, 9, 1, 12) },
    { id: "a", previousId: "base", fullTank: true, fuel: "gasolina", liters: 30, odometer: 1300, ts: Date.UTC(2026, 9, 5, 12), price: 5, otherPrice: 4, kmL: 10, otherKmL: 7, station: "Posto A" },
    { id: "b", previousId: "a", fullTank: true, fuel: "gasolina", liters: 20, odometer: 1500, ts: Date.UTC(2026, 9, 20, 12), price: 5.5, otherPrice: 4, kmL: 10, otherKmL: 7, station: "Posto B" },
    { fuel: "etanol", liters: 10, km: 70, ts: Date.UTC(2026, 9, 21, 12), price: 4, otherPrice: 6, kmL: 7, otherKmL: 10, station: "Posto A" }
  ];
  const r = AC.monthlyReport(fills);
  eq(r.stations.length, 2);
  const a = r.stations.filter((s) => s.station === "Posto A")[0];
  close(a.liters, 40, 1e-9);
  close(a.cost, 30 * 5 + 10 * 4, 1e-9);
  ok(a.savings > 0, "economia acumulada do posto A");
  eq(r.stations[0].station, "Posto A", "Posto A tem a maior economia");
  eq(AC.monthlyReport(fills.map((f) => ({ ...f, station: "" }))).stations.length, 0);
});
test("formatWeek formata mesma semana e virada de mês", () => {
  eq(AC.formatWeek({ inicio: "2026-10-04", fim: "2026-10-10" }), "04\u201310/10/2026");
  eq(AC.formatWeek({ inicio: "2026-09-27", fim: "2026-10-03" }), "27/09/2026\u201303/10/2026");
  eq(AC.formatWeek({ inicio: "x", fim: "2026-10-10" }), "");
  eq(AC.formatWeek(null), "");
});
test("normalizePrices extrai a faixa min/máx do Brasil", () => {
  const p = AC.normalizePrices(samplePrices);
  close(p.brasil.gasolinaMin, 5.39, 1e-12);
  close(p.brasil.gasolinaMax, 8.99, 1e-12);
  isNull(p.brasil.etanolMin, "faixa do etanol ausente vira null");
  isNull(p.brasil.etanolMax);
});

section("v3 — histórico local");
test("historyEntry monta entrada a partir do resultado", () => {
  const r = AC.fastResult(6.54, 4.14, 72);
  const e = AC.historyEntry(r, 1750000000000);
  ok(e, "deveria criar entrada");
  eq(e.mode, "fast");
  close(e.gas, 6.54, 1e-12);
  close(e.eta, 4.14, 1e-12);
  close(e.pct, 63.3, 1e-9);
  close(e.threshold, 72, 1e-12);
  eq(e.verdict, "etanol");
  eq(e.ts, 1750000000000);
});
test("historyEntry usa modo preciso quando aplicável", () => {
  const e = AC.historyEntry(AC.preciseResult(6.54, 4.14, 12, 8.6), 1);
  eq(e.mode, "precise");
  close(e.pct, 63.3, 1e-9);
  close(e.threshold, 71.7, 0.05);
});
test("historyEntry rejeita resultado/timestamp inválidos", () => {
  isNull(AC.historyEntry(null, 1));
  isNull(AC.historyEntry(AC.fastResult(6.54, 4.14, 72), NaN));
  isNull(AC.historyEntry(AC.fastResult("abc", 4.14, 72), 1));
});
test("historyCsv tem cabeçalho, ponto e vírgula e decimal pt-BR", () => {
  const csv = AC.historyCsv([
    AC.historyEntry(AC.fastResult(6.54, 4.14, 72), 1750000000000),
    AC.historyEntry(AC.preciseResult(6.54, 4.14, 12, 8.6), 1750000600000)
  ]);
  const lines = csv.split("\r\n");
  eq(lines[0], "data;hora;modo;gasolina;etanol;indice_percentual;limite;veredito");
  eq(lines.length, 3);
  includes(lines[1], ";rapido;");
  includes(lines[1], "6,54");
  includes(lines[1], "4,14");
  includes(lines[1], ";72;etanol");
  includes(lines[2], ";preciso;");
});
test("historyCsv ignora entradas inválidas", () => {
  const csv = AC.historyCsv([null, {}, { ts: "x" }, AC.historyEntry(AC.fastResult(6.5, 4.1, 72), 1)]);
  eq(csv.split("\r\n").length, 2);
});
test("historyCsv sanitiza veredito hostil (sem tag e sem separador extra)", () => {
  const csv = AC.historyCsv([{
    ts: 1750000000000, mode: "fast", gas: 6.54, eta: 4.14,
    pct: 63.3, threshold: 72, verdict: '"><img src=x onerror=alert(1)>'
  }]);
  const row = csv.split("\r\n")[1];
  eq(row.split(";").length, 8, "linha do CSV precisa ter 8 colunas");
  notIncludes(row, "<", "CSV não pode conter tag");
  notIncludes(row, "alert");
});
test("fmtDateTime devolve dd/mm/aaaa hh:mm", () => {
  ok(/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/.test(AC.fmtDateTime(1750000000000)), AC.fmtDateTime(1750000000000));
  eq(AC.fmtDateTime(NaN), "");
});
test("verdictShort", () => {
  eq(AC.verdictShort("etanol"), "Etanol");
  eq(AC.verdictShort("gasolina"), "Gasolina");
  eq(AC.verdictShort("empate"), "Empate");
  eq(AC.verdictShort("x"), "Empate");
});
test("sparkline precisa de ao menos 2 pontos", () => {
  isNull(AC.sparkline([], 320, 90));
  isNull(AC.sparkline([63], 320, 90));
  isNull(AC.sparkline(null, 320, 90));
});
test("sparkline gera caminho e yFor dentro do viewBox", () => {
  const sp = AC.sparkline([63, 70, 68, 75], 320, 90);
  ok(sp, "deveria gerar");
  eq(sp.points.length, 4);
  ok(sp.path.indexOf("M") === 0, "path começa com M");
  for (const p of sp.points) {
    ok(p.x >= 0 && p.x <= 320, `x fora: ${p.x}`);
    ok(p.y >= 0 && p.y <= 90, `y fora: ${p.y}`);
  }
  const y = sp.yFor(70);
  ok(y >= 0 && y <= 90, `yFor fora: ${y}`);
});
test("sparkline lida com valores todos iguais", () => {
  const sp = AC.sparkline([70, 70, 70], 320, 90);
  ok(sp, "deveria gerar mesmo sem variação");
  ok(sp.max > sp.min, "faixa precisa ser não nula");
});

section("integridade do HTML");
test("todo id referenciado no script existe no HTML", () => {
  const ids = new Set();
  for (const m of html.matchAll(/\bid="([^"]+)"/g)) ids.add(m[1]);
  const refs = new Set();
  for (const m of html.matchAll(/getElementById\("([^"]+)"\)/g)) refs.add(m[1]);
  for (const m of html.matchAll(/\$\("([^"]+)"\)/g)) refs.add(m[1]);
  for (const m of html.matchAll(/aria-(?:describedby|controls|labelledby)="([^"]+)"/g)) {
    for (const part of m[1].split(/\s+/)) refs.add(part);
  }
  const missing = [...refs].filter((r) => !ids.has(r));
  if (missing.length) throw new Error(`ids ausentes: ${missing.join(", ")}`);
});
test("não há ids duplicados", () => {
  const seen = new Set();
  const dups = [];
  for (const m of html.matchAll(/\bid="([^"]+)"/g)) {
    if (seen.has(m[1])) dups.push(m[1]);
    seen.add(m[1]);
  }
  if (dups.length) throw new Error(`ids duplicados: ${[...new Set(dups)].join(", ")}`);
});
test("todo label tem for apontando para um id existente", () => {
  const ids = new Set();
  for (const m of html.matchAll(/\bid="([^"]+)"/g)) ids.add(m[1]);
  const bad = [];
  for (const m of html.matchAll(/<label[^>]*\bfor="([^"]+)"/g)) {
    if (!ids.has(m[1])) bad.push(m[1]);
  }
  if (bad.length) throw new Error(`labels órfãos: ${bad.join(", ")}`);
});
test("não há recursos externos obrigatórios (offline-first)", () => {
  const external = [
    ...html.matchAll(/<(?:script|link)[^>]+(?:src|href)="(https?:)?\/\/[^"]+"/g),
    ...html.matchAll(/@import\s+url\(/g)
  ];
  eq(external.length, 0, "recursos externos");
});
test("manifest e ícones são referenciados com caminho relativo", () => {
  includes(html, 'href="./manifest.webmanifest"');
  includes(html, 'href="./icons/favicon.svg"');
  includes(html, 'href="./icons/apple-touch-icon.png"');
});

// ------------------------------------------------------------------ v6.1 mistura e avisos
section("Mistura vigente e avisos (avisos.json)");
const CAL_OK = {
  mistura: { nome: "E32", limite: 72, faixa: "71–73%", desde: "2026-08-01", ate: "2027-01-27", fonte: "https://gov.br/x" },
  avisos: [
    { id: "a1", texto: "  Texto   com espaços ", desde: "2026-12-28", ate: "2027-01-20" },
    { id: "Inválido!", texto: "id ruim" },
    { id: "a2", texto: "" },
    { id: "a3", texto: "data ruim", desde: "28/12/2026" },
    { id: "a4", texto: "sem datas", link: "javascript:alert(1)" }
  ]
};
test("dataBR formata e rejeita datas impossíveis", () => {
  eq(AC.dataBR("2027-01-27"), "27/01/2027");
  eq(AC.dataBR("2027-02-30"), "");
  eq(AC.dataBR(null), "");
});
test("normalizarCalendario valida mistura e avisos", () => {
  const c = AC.normalizarCalendario(CAL_OK);
  eq(c.mistura.nome, "E32");
  eq(c.mistura.limite, 72);
  eq(c.mistura.ate, "2027-01-27");
  eq(c.avisos.length, 2, "só a1 e a4 passam");
  eq(c.avisos[0].texto, "Texto com espaços");
  eq(c.avisos[1].link, "", "link não-https é descartado");
});
test("normalizarCalendario descarta mistura inválida e lixo", () => {
  isNull(AC.normalizarCalendario(null));
  isNull(AC.normalizarCalendario([]));
  isNull(AC.normalizarCalendario({ mistura: { nome: "E32", limite: 120 } }));
  isNull(AC.normalizarCalendario({ mistura: { nome: "gasolina", limite: 72 } }));
  isNull(AC.normalizarCalendario({ mistura: { nome: "E32", limite: 72, ate: "logo" } }));
  eq(AC.normalizarCalendario({ mistura: { nome: "E30", limite: 71, ate: "" } }).mistura.ate, "", "ate vazio = sem prazo");
  const so = AC.normalizarCalendario({ avisos: [{ id: "x", texto: "y" }] });
  isNull(so.mistura);
  eq(so.avisos.length, 1);
});
test("statusMistura: vigente até o último dia, vencida no dia seguinte", () => {
  const m = AC.normalizarCalendario(CAL_OK).mistura;
  eq(AC.statusMistura(m, new Date("2027-01-20T12:00:00")).estado, "vigente");
  eq(AC.statusMistura(m, new Date("2027-01-20T12:00:00")).diasRestantes, 7);
  eq(AC.statusMistura(m, new Date("2027-01-27T23:00:00")).estado, "vigente");
  eq(AC.statusMistura(m, new Date("2027-01-28T08:00:00")).estado, "vencida");
  eq(AC.statusMistura({ nome: "E30", limite: 71, ate: "" }, new Date()).estado, "vigente");
  eq(AC.statusMistura(null).estado, "desconhecida");
});
test("avisosAtivos respeita a janela de datas e as dispensas", () => {
  const c = AC.normalizarCalendario(CAL_OK);
  const ids = (d, vistos) => AC.avisosAtivos(c, new Date(d), vistos).map((a) => a.id).join(",");
  eq(ids("2026-12-20T12:00:00"), "a4", "antes da janela só o aviso sem datas");
  eq(ids("2026-12-28T12:00:00"), "a1,a4", "no primeiro dia");
  eq(ids("2027-01-20T12:00:00"), "a1,a4", "no último dia");
  eq(ids("2027-01-21T12:00:00"), "a4", "depois da janela");
  eq(ids("2027-01-10T12:00:00", ["a1"]), "a4", "aviso dispensado some");
});
test("avisosAtivos cria aviso quando a mistura passa do prazo", () => {
  const c = AC.normalizarCalendario(CAL_OK);
  const lista = AC.avisosAtivos(c, new Date("2027-02-01T12:00:00"), []);
  eq(lista[0].id, "mistura-vencida-2027-01-27");
  eq(lista[0].tipo, "mistura");
  includes(lista[0].texto, "E32 tinha prazo até 27/01/2027");
  eq(AC.avisosAtivos(c, new Date("2027-02-01T12:00:00"), ["mistura-vencida-2027-01-27"]).length, 1, "só o a4 depois de dispensar");
});

// ------------------------------------------------------------------ v6.2 dicas e contas extras
section("Zona do carro, vale ir ao posto, backup e safra");
test("naZonaDoCarro: 69% a 75% inclusive", () => {
  eq(AC.naZonaDoCarro(68.9), false);
  eq(AC.naZonaDoCarro(69), true);
  eq(AC.naZonaDoCarro(72.4), true);
  eq(AC.naZonaDoCarro(75), true);
  eq(AC.naZonaDoCarro(75.1), false);
  eq(AC.naZonaDoCarro(NaN), false);
});
test("valeIrAoPosto: economia menos custo do desvio", () => {
  const r = AC.valeIrAoPosto({ precoAqui: "6,49", precoLa: "6,29", distanciaKm: "3", litros: "40", kmL: "10" });
  close(r.economiaTanque, 8, 1e-9, "40 L × R$ 0,20");
  close(r.custoDesvio, 0.6 * 6.29, 1e-9, "6 km ÷ 10 km/L × R$ 6,29");
  eq(r.veredito, "vale");
  close(r.distMax, 8 * 10 / (2 * 6.29), 1e-9, "distância de empate");
});
test("valeIrAoPosto: longe demais não vale; quase igual é empate", () => {
  eq(AC.valeIrAoPosto({ precoAqui: 6.49, precoLa: 6.39, distanciaKm: 15, litros: 30, kmL: 10 }).veredito, "nao");
  eq(AC.valeIrAoPosto({ precoAqui: 6.49, precoLa: 6.48, distanciaKm: 0.5, litros: 40, kmL: 10 }).veredito, "empate");
  eq(AC.valeIrAoPosto({ precoAqui: 6.29, precoLa: 6.49, distanciaKm: 1, litros: 40, kmL: 10 }).distMax, 0, "lá é mais caro");
});
test("valeIrAoPosto: entradas inválidas dão null", () => {
  isNull(AC.valeIrAoPosto({ precoAqui: "abc", precoLa: 6, distanciaKm: 1, litros: 40, kmL: 10 }));
  isNull(AC.valeIrAoPosto({ precoAqui: 6, precoLa: 6, distanciaKm: 500, litros: 40, kmL: 10 }));
  isNull(AC.valeIrAoPosto({ precoAqui: 6, precoLa: 6, distanciaKm: 1, litros: 0, kmL: 10 }));
  isNull(AC.valeIrAoPosto({ precoAqui: 6, precoLa: 6, distanciaKm: 1, litros: 40, kmL: 100 }));
  isNull(AC.valeIrAoPosto(null));
});
test("lembrarBackup: só lembra com dado novo e 30 dias", () => {
  const D = 86400000, agora = Date.UTC(2027, 0, 31);
  isNull(AC.lembrarBackup({ itens: [], agora }), "sem dados");
  isNull(AC.lembrarBackup({ itens: [agora - 10 * D], agora }), "dado de 10 dias");
  const nunca = AC.lembrarBackup({ itens: [agora - 40 * D, agora - D], agora });
  eq(nunca.nunca, true); eq(nunca.novos, 2); eq(nunca.dias, 40);
  isNull(AC.lembrarBackup({ ultimoBackup: agora - 40 * D, itens: [agora - 50 * D], agora }), "tudo já salvo");
  eq(AC.lembrarBackup({ ultimoBackup: agora - 35 * D, itens: [agora - D], agora }).dias, 35);
  isNull(AC.lembrarBackup({ ultimoBackup: agora - 35 * D, itens: [agora - D], agora, adiadoAte: agora + D }), "adiado");
});
test("dicaSazonal: entressafra de dezembro a março, safra em abril", () => {
  includes(AC.dicaSazonal(new Date(2026, 11, 12)), "Entressafra");
  includes(AC.dicaSazonal(new Date(2027, 2, 31)), "Entressafra");
  includes(AC.dicaSazonal(new Date(2027, 3, 10)), "abril");
  eq(AC.dicaSazonal(new Date(2027, 6, 1)), "");
});

// ------------------------------------------------------------------ v6.2 importar CSV
section("Importar CSV do Drivvo e do Fuelio");
const DRIVVO_CSV = [
  '\uFEFF"##Refuelling"' + ',""'.repeat(29),
  '"Odômetro (km)","Data","Combustível","Preço / L","Valor total","Volume","Completou o tanque","Segundo combustível","Preço / L","Valor total","Volume","Completou o tanque 2","Terceiro combustível","Preço / L","Valor total","Volume","Completou o tanque 3","Média","Distância","Tipo de recarga","Bateria inicial (%)","Bateria final (%)","Duração (min)","Posto de combustível","Motorista","Motivo","Forma de pagamento","Observação","Desconto","Veiculo"',
  '"45320","2026-10-01 08:30","Gasolina comum","6.49","259.6","40","Sim","","","","","","","","","","","","","","","","","Posto A","","","","linha 1\nlinha 2","","Onix"',
  '"45800","2026-10-15 18:00","Etanol","4.19","167.6","40","Sim","","","","","","","","","","","","","","","","","Posto ""B""","","","","","","Onix"',
  '"46200","2026-10-29 07:10","Diesel S10","6.10","100","16","Não","","","","","","","","","","","","","","","","","","","","","","","Onix"',
  '"9000","2026-10-02","Gasolina","6.00","60","10","Sim","","","","","","","","","","","","","","","","","","","","","","","Moto"',
  '"##Service","","",""'
].join("\r\n");
const FUELIO_CSV = [
  '"## Vehicle"',
  '"Name","Description","DistUnit","FuelUnit"',
  '"Carro","","0","0"',
  '"## Log"',
  '"Data","Odo (km)","Fuel (litres)","Full","Price (optional)","km/l (optional)","latitude (optional)","longitude (optional)","City (optional)","Notes (optional)","Missed","TankNumber","FuelType","VolumePrice","StationID (optional)"',
  '"2026-11-01 10:00","12000","35,5","1","230,75","0","","","Posto Centro","","0","1","100","6,50","0"',
  '"2026-11-12 10:00","12420","30","2","0","0","","","","","0","1","100","0","0"',
  '"2026-11-20 10:00","12700","20","0","0","0","","","","","0","1","100","0","0"',
  '"## CostCategories"',
  '"CostTypeID","Name"'
].join("\n");
test("lerCsv: aspas, aspas dobradas, quebra de linha e ponto e vírgula", () => {
  const l = AC.lerCsv('a;"b;c";"d ""e"""\n"f\ng";h');
  eq(l.length, 2);
  eq(l[0][1], "b;c");
  eq(l[0][2], 'd "e"');
  eq(l[1][0], "f\ng");
});
test("numeroCsv e dataCsv", () => {
  eq(AC.numeroCsv("6.49"), 6.49);
  eq(AC.numeroCsv("6,49"), 6.49);
  eq(AC.numeroCsv("1.234,5"), 1234.5);
  eq(AC.numeroCsv("45.320", true), 45320);
  eq(AC.numeroCsv("45.320"), 45.32);
  ok(Number.isNaN(AC.numeroCsv("abc")));
  eq(new Date(AC.dataCsv("2026-10-01 08:30")).getHours(), 8);
  eq(new Date(AC.dataCsv("26/05/2026")).getDate(), 26);
  ok(Number.isNaN(AC.dataCsv("2026-02-30")));
});
test("lerCsvAbastecimentos: Drivvo", () => {
  const r = AC.lerCsvAbastecimentos(DRIVVO_CSV);
  eq(r.origem, "drivvo");
  eq(r.veiculo, "Onix", "veículo com mais registros");
  eq(r.veiculos, 2);
  eq(r.registros.length, 2, "diesel fica de fora");
  eq(r.ignorados, 2, "diesel + moto");
  eq(r.registros[0].fuel, "gasolina");
  eq(r.registros[0].price, 6.49);
  eq(r.registros[0].fullTank, true);
  eq(r.registros[1].fuel, "etanol");
  eq(r.registros[1].station, 'Posto "B"');
});
test("lerCsvAbastecimentos: Fuelio usa o combustível escolhido", () => {
  const r = AC.lerCsvAbastecimentos(FUELIO_CSV, "etanol");
  eq(r.origem, "fuelio");
  eq(r.registros.length, 3);
  eq(r.registros[0].fuel, "etanol");
  eq(r.registros[0].liters, 35.5);
  eq(r.registros[0].price, 6.5, "VolumePrice é o preço por litro");
  eq(r.registros[0].station, "Posto Centro");
  eq(r.registros[1].fullTank, true, "Full=2 conta como cheio");
  eq(r.registros[2].fullTank, false);
  isNull(r.registros[1].price, "preço 0 = sem preço");
});
test("lerCsvAbastecimentos: recusa arquivo desconhecido e Fuelio em milhas", () => {
  ok(AC.lerCsvAbastecimentos("a,b,c\n1,2,3").erro);
  ok(AC.lerCsvAbastecimentos('"## Log"\n"Data","Odo (mi)","Fuel (gal)"\n"2026-01-01","1","1"').erro.includes("milhas"));
});
test("juntarAbastecimentos: ordena, tira repetidos e encadeia", () => {
  let n = 0;
  const id = () => "i" + (++n);
  const atuais = [{ id: "a1", fuel: "gasolina", liters: 40, odometer: 45320, km: 0, fullTank: true, previousId: null, endsSegment: false, ts: 1 }];
  const r = AC.juntarAbastecimentos(atuais, AC.lerCsvAbastecimentos(DRIVVO_CSV).registros, id);
  eq(r.repetidos, 1, "45320 / 40 L já existia");
  eq(r.lista.length, 2);
  eq(r.lista[1].km, 480);
  eq(r.lista[1].previousId, "a1");
  const fu = AC.juntarAbastecimentos([], AC.lerCsvAbastecimentos(FUELIO_CSV, "gasolina").registros, id);
  eq(AC.measuredFillKm(fu.lista, 1), 420, "dois tanques cheios seguidos medem consumo");
});

test("compararEnergias: ordena por custo a cada 100 km", () => {
  const r = AC.compararEnergias({ gasPreco: "6,50", gasKmL: "12", etaPreco: "4,30", etaKmL: "8,5",
    gnvPreco: "4,90", gnvKm: "13", kwhPreco: "0,90", kmKwh: "6,5", kmMes: "1000" });
  eq(r.opcoes.map((x) => x.id).join(","), "eletrico,gnv,etanol,gasolina");
  close(r.opcoes[0].custo100, 0.9 * 100 / 6.5, 1e-9, "elétrico");
  close(r.opcoes[1].custoMes, 4.9 * 1000 / 13, 1e-9, "GNV por mês");
});
test("compararEnergias: kit GNV se paga contra o melhor líquido", () => {
  const r = AC.compararEnergias({ gasPreco: "6,50", gasKmL: "12", etaPreco: "4,30", etaKmL: "8,5",
    gnvPreco: "4,90", gnvKm: "13", kmMes: "2000", custoKit: "5000" });
  eq(r.kit.contra, "etanol");
  const economia = (4.3 * 100 / 8.5 - 4.9 * 100 / 13) * 20;
  close(r.kit.economiaMes, economia, 1e-9);
  close(r.kit.meses, 5000 / economia, 1e-9);
  const caro = AC.compararEnergias({ gasPreco: "6,50", gasKmL: "12", gnvPreco: "9", gnvKm: "10", custoKit: "5000" });
  ok(caro.kit.economiaMes < 0 && caro.kit.meses === null, "GNV caro não se paga");
});
test("compararEnergias: valores fora da faixa ficam de fora", () => {
  const r = AC.compararEnergias({ gasPreco: "6,50", gasKmL: "12", gnvPreco: "4,9", gnvKm: "90", kwhPreco: "30", kmKwh: "6" });
  eq(r.opcoes.length, 1);
  eq(r.kmMes, 1000, "km/mês padrão");
  eq(r.kit, null);
});
test("normalizePrices: GNV opcional por UF", () => {
  const p = AC.normalizePrices(Object.assign({}, samplePrices, { gnv: { BR: 4.89, SP: 4.49, xx: 3, RJ: 99 } }));
  eq(JSON.stringify(p.gnv), JSON.stringify({ BR: 4.89, SP: 4.49 }));
  eq(JSON.stringify(AC.normalizePrices(samplePrices).gnv), "{}");
});

// ------------------------------------------------------------------ resumo
process.stdout.write(`\n${"=".repeat(60)}\n`);
if (failed === 0) {
  process.stdout.write(`OK — ${passed} testes passaram.\n`);
} else {
  process.stdout.write(`FALHOU — ${failed} de ${passed + failed} testes.\n`);
  for (const f of failures) {
    process.stdout.write(`  • ${f.name}: ${f.err.message}\n`);
  }
}
process.stdout.write(`${"=".repeat(60)}\n`);
process.exitCode = failed === 0 ? 0 : 1;
