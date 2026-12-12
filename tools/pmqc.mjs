#!/usr/bin/env node
/**
 * Selo de qualidade (ideia 7): lê o Programa de Monitoramento da Qualidade dos
 * Combustíveis (PMQC) da ANP e devolve, por CNPJ, o mês mais recente em que o
 * posto teve uma amostra fora da especificação.
 *
 * Fonte: https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/programa-de-monitoramento-da-qualidade-dos-combustiveis-pmqc
 * Arquivos mensais: pmqc_AAAA_MM.zip (CSV e JSON dentro), UTF-8, decimal com ponto.
 * Campos usados (pmqc-metadados.pdf): DataColeta, CnpjPosto, Produto, Conforme (Sim/Não).
 *
 * Tudo aqui falha "macio": se a ANP mudar o arquivo ou o download cair, a
 * atualização de preços segue normalmente, só que sem o selo naquela semana.
 */
import { abrirZip, baixar, normalizarTexto } from './update-prices.mjs';

export const BASE_PMQC = 'https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/arquivos/pmqc';

/** Meses (AAAA-MM) dos últimos `meses` meses fechados, do mais recente ao mais antigo. */
export function mesesRecentes(agora = new Date(), meses = 12) {
  const lista = [];
  let ano = agora.getUTCFullYear();
  let mes = agora.getUTCMonth(); // 0-based: o mês corrente ainda não foi publicado
  for (let i = 0; i < meses; i++) {
    if (mes === 0) { ano -= 1; mes = 12; }
    lista.push(`${ano}-${String(mes).padStart(2, '0')}`);
    mes -= 1;
  }
  return lista;
}

export function urlPmqc(mes) {
  const [ano, mm] = mes.split('-');
  return `${BASE_PMQC}/pmqc_${ano}_${mm}.zip`;
}

/** CNPJ só com dígitos e 14 casas (a ANP às vezes perde zeros à esquerda). */
export function normalizarCnpj(valor) {
  const digitos = String(valor ?? '').replace(/\D/g, '');
  if (!digitos || digitos.length > 14) return '';
  return digitos.padStart(14, '0');
}

/** Divide uma linha de CSV respeitando aspas. */
function dividirLinha(linha, sep) {
  const campos = [];
  let atual = '';
  let aspas = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (aspas) {
      if (c === '"') {
        if (linha[i + 1] === '"') { atual += '"'; i++; } else aspas = false;
      } else atual += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) { campos.push(atual); atual = ''; }
    else atual += c;
  }
  campos.push(atual);
  return campos;
}

function chave(texto) {
  return normalizarTexto(texto).replace(/[^A-Z0-9]/g, '');
}

/** Data da coleta → "AAAA-MM" (aceita AAAA-MM-DD, DD/MM/AAAA e AAAA/MM/DD). */
export function mesDaColeta(valor) {
  const t = String(valor ?? '').trim();
  let m = /^(\d{4})[-/](\d{2})[-/]\d{2}/.exec(t);
  if (m) return `${m[1]}-${m[2]}`;
  m = /^\d{2}\/(\d{2})\/(\d{4})/.exec(t);
  if (m) return `${m[2]}-${m[1]}`;
  return '';
}

/**
 * Lê o CSV do PMQC e devolve um Map CNPJ → { mes, produtos } só com as amostras
 * não conformes. `mesPadrao` cobre linhas sem DataColeta legível.
 */
export function lerCsvPmqc(texto, mesPadrao = '') {
  const reprovados = new Map();
  const avisos = [];
  const linhas = String(texto ?? '').replace(/^﻿/, '').split(/\r?\n/);
  const cabecalho = linhas.shift() ?? '';
  const sep = [';', ',', '\t', '|']
    .map((s) => [s, cabecalho.split(s).length])
    .sort((a, b) => b[1] - a[1])[0][0];
  const nomes = dividirLinha(cabecalho, sep).map(chave);
  const col = (n) => nomes.indexOf(n);
  const iCnpj = col('CNPJPOSTO');
  const iConforme = col('CONFORME');
  const iData = col('DATACOLETA');
  const iProduto = col('PRODUTO');
  if (iCnpj < 0 || iConforme < 0) {
    avisos.push(`cabeçalho do PMQC sem CnpjPosto/Conforme (colunas: ${nomes.slice(0, 12).join(', ')})`);
    return { reprovados, avisos, linhas: 0 };
  }
  let lidas = 0;
  for (const linha of linhas) {
    if (!linha.trim()) continue;
    lidas++;
    const campos = dividirLinha(linha, sep);
    const conforme = chave(campos[iConforme]);
    if (conforme !== 'NAO' && conforme !== 'N') continue;
    const cnpj = normalizarCnpj(campos[iCnpj]);
    if (!cnpj) continue;
    const mes = (iData >= 0 && mesDaColeta(campos[iData])) || mesPadrao;
    if (!mes) continue;
    const produto = iProduto >= 0 ? String(campos[iProduto] ?? '').trim() : '';
    const atual = reprovados.get(cnpj);
    if (!atual || mes > atual.mes) reprovados.set(cnpj, { mes, produtos: produto ? [produto] : [] });
    else if (mes === atual.mes && produto && !atual.produtos.includes(produto)) atual.produtos.push(produto);
  }
  return { reprovados, avisos, linhas: lidas };
}

/** Junta vários Maps de reprovados ficando com o mês mais recente de cada CNPJ. */
export function juntarReprovados(mapas) {
  const total = new Map();
  for (const mapa of mapas) {
    for (const [cnpj, info] of mapa) {
      const atual = total.get(cnpj);
      if (!atual || info.mes > atual.mes) total.set(cnpj, info);
    }
  }
  return total;
}

/** Pega o primeiro CSV de dentro do zip mensal. */
export function csvDoZip(buffer) {
  const zip = abrirZip(buffer);
  const nome = zip.nomes.find((n) => /\.csv$/i.test(n));
  if (!nome) throw new Error(`zip sem CSV (${zip.nomes.slice(0, 5).join(', ')})`);
  return zip.ler(nome).toString('utf8');
}

/**
 * Baixa os últimos `meses` meses do PMQC. Meses ainda não publicados (404) são
 * pulados. Há um prazo total (`prazoMs`) para não estourar o tempo da Action.
 */
export async function baixarPmqc({ agora = new Date(), meses = 12, baixarFn = baixar, log = () => {}, prazoMs = 240_000, relogio = Date.now } = {}) {
  const inicio = relogio();
  const mapas = [];
  const avisos = [];
  const lidos = [];
  for (const mes of mesesRecentes(agora, meses)) {
    if (relogio() - inicio > prazoMs) {
      avisos.push(`PMQC: prazo de ${Math.round(prazoMs / 1000)} s esgotado; parando em ${mes}`);
      break;
    }
    try {
      const { buffer } = await baixarFn(urlPmqc(mes), { tentativas: 1, timeoutMs: 45_000 });
      const { reprovados, avisos: av, linhas } = lerCsvPmqc(csvDoZip(buffer), mes);
      avisos.push(...av.map((a) => `${mes}: ${a}`));
      if (linhas) {
        mapas.push(reprovados);
        lidos.push(mes);
        log(`PMQC ${mes}: ${linhas} linhas, ${reprovados.size} posto(s) com amostra fora da especificação`);
      }
    } catch (erro) {
      avisos.push(`PMQC ${mes} indisponível: ${erro.message}`);
    }
  }
  return { reprovados: juntarReprovados(mapas), meses: lidos, avisos };
}
