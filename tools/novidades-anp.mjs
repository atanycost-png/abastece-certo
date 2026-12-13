/**
 * Ideia 13: perceber quando a ANP publica algo novo na página do levantamento
 * de preços (por exemplo, preço por posto vindo das notas fiscais, que a
 * LC 241/2026 tornou possível). Lista os arquivos em `arquivos-lpc/` que não
 * são os dois que o app já usa (resumo_semanal_lpc e revendas_lpc).
 */

const CONHECIDOS = /^(resumo_semanal_lpc|revendas_lpc)/i;
const EXTENSOES = /\.(xlsx|xls|xlsm|csv|zip|json|ods|txt)$/i;

/** Nomes de arquivo novos (únicos, na ordem da página). */
export function arquivosNovosLpc(html) {
  if (typeof html !== 'string' || !html) return [];
  const vistos = new Set();
  const novos = [];
  const padrao = /href\s*=\s*["']([^"']+)["']/gi;
  for (const casa of html.matchAll(padrao)) {
    const href = casa[1].replace(/&amp;/g, '&');
    if (!/arquivos-lpc\//i.test(href)) continue;
    const caminho = href.split(/[?#]/)[0];
    const nome = decodeURIComponent(caminho.slice(caminho.lastIndexOf('/') + 1));
    if (!EXTENSOES.test(nome) || CONHECIDOS.test(nome) || vistos.has(nome)) continue;
    vistos.add(nome);
    novos.push(nome);
  }
  return novos;
}
