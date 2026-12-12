#!/usr/bin/env node
/**
 * Gera páginas estáticas "Etanol ou gasolina em <lugar>" a partir do precos.json.
 *
 * Para que servem: quem busca "etanol ou gasolina em Campinas" no Google cai
 * numa página com a média oficial da semana e um link para o app. Tudo é HTML
 * estático publicado no GitHub Pages: sem servidor, sem JavaScript, sem
 * contador de visitas.
 *
 * Saída (apaga e recria a pasta a cada execução):
 *   etanol-ou-gasolina/index.html          Brasil + lista de estados
 *   etanol-ou-gasolina/<uf>.html           estado + lista de cidades
 *   etanol-ou-gasolina/<uf>/<cidade>.html  cidade
 *   sitemap.xml                            app + todas as páginas
 *
 * Roda no workflow semanal logo depois de update-prices.mjs.
 * Uso: node tools/gerar-paginas.mjs [--raiz <pasta>]
 * Zero dependências.
 */

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SITE = 'https://atanycost-png.github.io/abastece-certo/';
export const PASTA = 'etanol-ou-gasolina';
/** Mesma faixa do app (AC.ZONA_CARRO_MIN/MAX): aqui o carro decide. */
export const ZONA_MIN = 69;
export const ZONA_MAX = 75;

export const NOMES_UF = {
  AC: 'Acre', AL: 'Alagoas', AM: 'Amazonas', AP: 'Amapá', BA: 'Bahia', CE: 'Ceará',
  DF: 'Distrito Federal', ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão',
  MG: 'Minas Gerais', MS: 'Mato Grosso do Sul', MT: 'Mato Grosso', PA: 'Pará',
  PB: 'Paraíba', PE: 'Pernambuco', PI: 'Piauí', PR: 'Paraná', RJ: 'Rio de Janeiro',
  RN: 'Rio Grande do Norte', RO: 'Rondônia', RR: 'Roraima', RS: 'Rio Grande do Sul',
  SC: 'Santa Catarina', SE: 'Sergipe', SP: 'São Paulo', TO: 'Tocantins',
};

export function slug(texto) {
  return String(texto)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export function esc(v) {
  return String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

const brl = (n) => 'R$ ' + n.toFixed(2).replace('.', ',');
const pct = (n) => n.toFixed(1).replace('.', ',') + '%';
const dataBR = (iso) => iso.split('-').reverse().join('/');

/**
 * Veredito para a média de um lugar.
 * @returns {{razao:number, zona:'etanol'|'gasolina'|'carro', regra:'etanol'|'gasolina', titulo:string, texto:string}|null}
 */
export function veredito(gasolina, etanol, limite = 72, nomeMistura = 'E32') {
  if (!(gasolina > 0) || !(etanol > 0)) return null;
  const razao = (etanol / gasolina) * 100;
  const regra = razao <= limite ? 'etanol' : 'gasolina';
  const limiteTxt = pct(limite).replace(',0%', '%');
  if (razao < ZONA_MIN) {
    return { razao, zona: 'etanol', regra, titulo: 'Etanol compensa',
      texto: `O etanol custa ${pct(razao)} do preço da gasolina: compensa na grande maioria dos carros flex.` };
  }
  if (razao > ZONA_MAX) {
    return { razao, zona: 'gasolina', regra, titulo: 'Gasolina compensa',
      texto: `O etanol custa ${pct(razao)} do preço da gasolina: a gasolina compensa na grande maioria dos carros flex.` };
  }
  return { razao, zona: 'carro', regra, titulo: 'Depende do seu carro',
    texto: `O etanol custa ${pct(razao)} do preço da gasolina, na faixa de ${ZONA_MIN}% a ${ZONA_MAX}% em que o resultado muda de carro para carro. `
      + `Pela regra de ${limiteTxt} (gasolina ${nomeMistura}), ${regra === 'etanol' ? 'o etanol compensa' : 'a gasolina compensa'}; com o consumo do seu carro a resposta é exata.` };
}

function pagina({ titulo, descricao, caminho, profundidade, corpo }) {
  const base = '../'.repeat(profundidade);
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(descricao)}">
<link rel="canonical" href="${SITE}${caminho}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(descricao)}">
<meta property="og:url" content="${SITE}${caminho}">
<meta property="og:image" content="${SITE}icons/og-1200x630.png">
<meta name="theme-color" content="#0f131a">
<link rel="icon" href="${base}icons/favicon.svg" type="image/svg+xml">
<style>
  :root { color-scheme: light dark; --bg:#eef1f6; --card:#fff; --ink:#111827; --muted:#4b5563; --eta:#1e40af; --gas:#c2410c; --line:#d6dce6; }
  @media (prefers-color-scheme: dark) { :root { --bg:#0f131a; --card:#1a202b; --ink:#e8edf5; --muted:#a3adbd; --eta:#8fb3ff; --gas:#ff9a5c; --line:#2a3342; } }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--ink); font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; }
  main { max-width:680px; margin:0 auto; padding:20px 12px 40px; }
  @media (max-width:420px) { .card { padding:14px 12px; } }
  .card { background:var(--card); border-radius:16px; padding:18px; margin:0 0 14px; }
  h1 { font-size:1.5rem; line-height:1.25; margin:4px 0 12px; }
  h2 { font-size:1.1rem; margin:0 0 8px; }
  .v-etanol { color:var(--eta); } .v-gasolina { color:var(--gas); } .v-carro { color:var(--ink); }
  .big { font-size:1.6rem; font-weight:800; margin:0 0 6px; }
  .muted { color:var(--muted); font-size:.92rem; }
  .cta { display:inline-block; margin-top:8px; padding:12px 16px; border-radius:12px; background:var(--eta); color:var(--card); font-weight:700; text-decoration:none; }
  .tabela { overflow-x:auto; }
  table { width:100%; border-collapse:collapse; font-size:.9rem; }
  th, td { text-align:left; padding:7px 3px; border-bottom:1px solid var(--line); vertical-align:top; }
  th { font-size:.8rem; color:var(--muted); font-weight:600; }
  td.n, th.n { text-align:right; white-space:nowrap; }
  a { color:var(--eta); }
  nav.trilha { font-size:.9rem; }
</style>
</head>
<body>
<main>
${corpo}
<p class="muted">Abastece Certo: calculadora etanol ou gasolina que roda no seu celular, sem cadastro e sem internet. Dados: <a href="https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/precos/levantamento-de-precos-de-combustiveis-ultimas-semanas-pesquisadas">Levantamento de Preços da ANP</a>.</p>
</main>
</body>
</html>
`;
}

function blocoVeredito(v, gasolina, etanol, semanaTxt, linkApp) {
  return `<section class="card">
  <p class="big v-${v.zona}">${esc(v.titulo)}</p>
  <p>${esc(v.texto)}</p>
  <p>Gasolina comum: <strong>${brl(gasolina)}/L</strong> · Etanol: <strong>${brl(etanol)}/L</strong></p>
  <p class="muted">Média oficial da ANP na semana de ${esc(semanaTxt)}. O preço do seu posto pode ser diferente.</p>
  <a class="cta" href="${esc(linkApp)}">Calcular com o preço do meu posto</a>
</section>`;
}

function linhaTabela(nome, href, g, e, limite, nomeMistura) {
  const v = veredito(g, e, limite, nomeMistura);
  if (!v) return '';
  const rotulo = v.zona === 'carro' ? 'depende' : (v.zona === 'etanol' ? 'etanol' : 'gasolina');
  const num = (n) => n.toFixed(2).replace('.', ',');
  return `<tr><td><a href="${esc(href)}">${esc(nome)}</a></td><td class="n">${num(g)}</td><td class="n">${num(e)}</td><td class="n">${pct(v.razao)}</td><td class="v-${v.zona}">${rotulo}</td></tr>`;
}

const CABECALHO = '<tr><th>Lugar</th><th class="n">Gasolina<br>R$/L</th><th class="n">Etanol<br>R$/L</th><th class="n">Etanol ÷<br>gasolina</th><th>Vence</th></tr>';

/**
 * Monta todas as páginas em memória.
 * @returns {Map<string,string>} caminho relativo → HTML
 */
export function montarPaginas(precos, mistura = { nome: 'E32', limite: 72 }) {
  const paginas = new Map();
  const { semana } = precos;
  const semanaTxt = `${dataBR(semana.inicio)} a ${dataBR(semana.fim)}`;
  const limite = mistura.limite;
  const nomeMistura = mistura.nome;
  const br = precos.brasil;

  // ---- Brasil
  const vBr = veredito(br.gasolinaComum.media, br.etanol.media, limite, nomeMistura);
  const linhasUf = Object.keys(precos.estados).sort((a, b) => (NOMES_UF[a] || a).localeCompare(NOMES_UF[b] || b, 'pt-BR'))
    .map((uf) => {
      const e = precos.estados[uf];
      return linhaTabela(NOMES_UF[uf] || uf, `${uf.toLowerCase()}.html`, e.gasolinaComum, e.etanol, limite, nomeMistura);
    }).join('\n');
  paginas.set(`${PASTA}/index.html`, pagina({
    titulo: `Etanol ou gasolina? Média de cada estado, semana de ${semanaTxt}`,
    descricao: `Etanol a ${pct(vBr.razao)} da gasolina na média do Brasil. Veja se compensa no seu estado e na sua cidade, com os preços oficiais da ANP.`,
    caminho: `${PASTA}/`,
    profundidade: 1,
    corpo: `<nav class="trilha"><a href="../">Abastece Certo</a></nav>
<h1>Etanol ou gasolina no Brasil</h1>
${blocoVeredito(vBr, br.gasolinaComum.media, br.etanol.media, semanaTxt, '../#calcular')}
<section class="card"><h2>Por estado</h2>
<div class="tabela"><table>${CABECALHO}
${linhasUf}
</table></div></section>`,
  }));

  // ---- Estados e cidades
  for (const uf of Object.keys(precos.estados)) {
    const nomeUf = NOMES_UF[uf] || uf;
    const e = precos.estados[uf];
    const v = veredito(e.gasolinaComum, e.etanol, limite, nomeMistura);
    if (!v) continue;
    const cidades = precos.municipios?.[uf] || {};
    const nomes = Object.keys(cidades).filter((c) => {
      const [g, et] = cidades[c] || [];
      return g > 0 && et > 0;
    }).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const ufMin = uf.toLowerCase();
    // Duas cidades com o mesmo slug no mesmo estado não podem se sobrescrever.
    const slugs = new Map();
    for (const c of nomes) {
      let base = slug(c) || 'cidade';
      let s = base;
      for (let n = 2; [...slugs.values()].includes(s); n++) s = `${base}-${n}`;
      slugs.set(c, s);
    }
    const linhasCid = nomes.map((c) => linhaTabela(c, `${ufMin}/${slugs.get(c)}.html`, cidades[c][0], cidades[c][1], limite, nomeMistura)).join('\n');
    paginas.set(`${PASTA}/${ufMin}.html`, pagina({
      titulo: `Etanol ou gasolina em ${nomeUf} (${uf}): semana de ${semanaTxt}`,
      descricao: `${v.titulo} em ${nomeUf}: etanol a ${pct(v.razao)} da gasolina na média da ANP. Veja ${nomes.length} cidades e calcule com o preço do seu posto.`,
      caminho: `${PASTA}/${ufMin}.html`,
      profundidade: 1,
      corpo: `<nav class="trilha"><a href="../">Abastece Certo</a> › <a href="./">Brasil</a></nav>
<h1>Etanol ou gasolina em ${esc(nomeUf)}</h1>
${blocoVeredito(v, e.gasolinaComum, e.etanol, semanaTxt, `../?uf=${uf}#calcular`)}
${nomes.length ? `<section class="card"><h2>Cidades pesquisadas pela ANP nesta semana</h2>
<div class="tabela"><table>${CABECALHO}
${linhasCid}
</table></div></section>` : ''}`,
    }));

    for (const c of nomes) {
      const [g, et] = cidades[c];
      const vc = veredito(g, et, limite, nomeMistura);
      paginas.set(`${PASTA}/${ufMin}/${slugs.get(c)}.html`, pagina({
        titulo: `Etanol ou gasolina em ${c} (${uf}): semana de ${semanaTxt}`,
        descricao: `${vc.titulo} em ${c}: gasolina ${brl(g)} e etanol ${brl(et)} na média da ANP (${pct(vc.razao)}). Calcule com o preço do seu posto.`,
        caminho: `${PASTA}/${ufMin}/${slugs.get(c)}.html`,
        profundidade: 2,
        corpo: `<nav class="trilha"><a href="../../">Abastece Certo</a> › <a href="../">Brasil</a> › <a href="../${ufMin}.html">${esc(nomeUf)}</a></nav>
<h1>Etanol ou gasolina em ${esc(c)} (${uf})</h1>
${blocoVeredito(vc, g, et, semanaTxt, `../../?uf=${uf}&cidade=${encodeURIComponent(c)}#calcular`)}`,
      }));
    }
  }
  return paginas;
}

export function montarSitemap(caminhos) {
  const urls = ['', ...caminhos.map((c) => c.replace(/index\.html$/, ''))]
    .map((c) => `  <url><loc>${SITE}${c}</loc><changefreq>weekly</changefreq></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

function executadoDiretamente() {
  try {
    return Boolean(process.argv[1]) && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
  } catch {
    return false;
  }
}

if (executadoDiretamente()) {
  const i = process.argv.indexOf('--raiz');
  const raiz = i > -1 ? resolve(process.argv[i + 1]) : dirname(dirname(fileURLToPath(import.meta.url)));
  const precos = JSON.parse(readFileSync(join(raiz, 'precos.json'), 'utf8'));
  let mistura = { nome: 'E32', limite: 72 };
  try {
    const m = JSON.parse(readFileSync(join(raiz, 'avisos.json'), 'utf8')).mistura;
    if (m && /^E\d{2}$/.test(m.nome) && m.limite >= 55 && m.limite <= 85) mistura = m;
  } catch { /* sem avisos.json: usa E32 / 72% */ }

  const paginas = montarPaginas(precos, mistura);
  const pasta = join(raiz, PASTA);
  if (existsSync(pasta)) rmSync(pasta, { recursive: true });
  for (const [caminho, html] of paginas) {
    const destino = join(raiz, caminho);
    mkdirSync(dirname(destino), { recursive: true });
    writeFileSync(destino, html);
  }
  writeFileSync(join(raiz, 'sitemap.xml'), montarSitemap([...paginas.keys()]));
  console.log(`${paginas.size} páginas em ${PASTA}/ (semana ${precos.semana.inicio} a ${precos.semana.fim}); sitemap.xml atualizado.`);
}
