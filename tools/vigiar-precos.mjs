#!/usr/bin/env node
/**
 * Decide se a rotina semanal da ANP precisa de atenção.
 *
 * Usado pelo workflow `.github/workflows/vigiar-precos.yml`. Lê o `precos.json`
 * e as variáveis do evento (EVENTO, CONCLUSAO, EXECUCAO_URL, LIMITE_DIAS) e
 * escreve em $GITHUB_OUTPUT:
 *   problema = sim  → abrir/atualizar o alerta (com `motivo`);
 *   problema = nao  → fechar alertas abertos (com `resumo`);
 *   problema = ''   → não mexer em nada.
 *
 * Zero dependências. A decisão fica em `avaliarSaude`, testada em
 * `tools/test-prices.mjs`.
 */

import { appendFileSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = dirname(dirname(fileURLToPath(import.meta.url)));
const DIA_MS = 86_400_000;

/** Conclusões de workflow que contam como falha (cancelled/skipped não contam). */
const FALHAS = new Set(['failure', 'timed_out', 'startup_failure', 'action_required']);

/** Dias inteiros desde o fim (23:59:59 UTC) da semana de referência. */
export function diasDesde(fimISO, agora = new Date()) {
  const fim = new Date(`${fimISO}T23:59:59Z`);
  if (Number.isNaN(fim.getTime())) return null;
  return Math.floor((agora.getTime() - fim.getTime()) / DIA_MS);
}

/**
 * @param {object} p
 * @param {string} p.evento       github.event_name (workflow_run, schedule, workflow_dispatch)
 * @param {string} [p.conclusao]  conclusão do workflow que disparou (só em workflow_run)
 * @param {string} [p.execucaoUrl]
 * @param {{inicio:string, fim:string}|null} p.semana  semana do precos.json (null = ilegível)
 * @param {number} p.limiteDias
 * @param {Date}   [p.agora]
 * @returns {{problema: 'sim'|'nao'|'', motivo: string, resumo: string}}
 */
export function avaliarSaude({ evento, conclusao = '', execucaoUrl = '', semana, limiteDias, agora = new Date() }) {
  const dias = semana?.fim ? diasDesde(semana.fim, agora) : null;
  const descricaoSemana = semana?.inicio && semana?.fim
    ? `semana de ${semana.inicio} a ${semana.fim}`
    : 'semana desconhecida';
  const resumo = dias === null
    ? `precos.json com ${descricaoSemana}.`
    : `precos.json com a ${descricaoSemana} (${dias} ${dias === 1 ? 'dia' : 'dias'} atrás).`;

  if (evento === 'workflow_run' && FALHAS.has(conclusao)) {
    return {
      problema: 'sim',
      motivo: `A rotina "Atualizar preços da ANP" falhou (${conclusao}).\n\n${resumo}${execucaoUrl ? `\nLog: ${execucaoUrl}` : ''}`,
      resumo,
    };
  }

  if (dias === null) {
    return {
      problema: 'sim',
      motivo: `O precos.json da main não tem uma semana de referência legível.\n\n${resumo}`,
      resumo,
    };
  }

  if (dias > limiteDias) {
    return {
      problema: 'sim',
      motivo: `Os preços da ANP estão velhos: mais de ${limiteDias} dias sem semana nova.\n\n${resumo}`,
      resumo,
    };
  }

  // Dados em dia. Só fecha alerta depois de uma execução bem-sucedida da rotina:
  // a checagem diária sozinha não apaga um aviso de falha.
  if (evento === 'workflow_run' && conclusao === 'success') {
    return { problema: 'nao', motivo: '', resumo };
  }
  return { problema: '', motivo: '', resumo };
}

function lerSemana(caminho) {
  try {
    const precos = JSON.parse(readFileSync(caminho, 'utf8'));
    return precos?.semana ?? null;
  } catch {
    return null;
  }
}

function escreverSaida(chave, valor) {
  const arquivo = process.env.GITHUB_OUTPUT;
  const linha = valor.includes('\n')
    ? `${chave}<<FIM_SAIDA\n${valor}\nFIM_SAIDA\n`
    : `${chave}=${valor}\n`;
  if (arquivo) appendFileSync(arquivo, linha);
}

function executadoDiretamente() {
  try {
    return Boolean(process.argv[1]) && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
  } catch {
    return false;
  }
}

if (executadoDiretamente()) {
  const resultado = avaliarSaude({
    evento: process.env.EVENTO || 'workflow_dispatch',
    conclusao: process.env.CONCLUSAO || '',
    execucaoUrl: process.env.EXECUCAO_URL || '',
    semana: lerSemana(join(RAIZ, 'precos.json')),
    limiteDias: Number(process.env.LIMITE_DIAS) || 10,
  });
  console.log(resultado.resumo);
  console.log(`Decisão: ${resultado.problema || 'nada a fazer'}`);
  if (resultado.motivo) console.log(resultado.motivo);
  escreverSaida('problema', resultado.problema);
  escreverSaida('motivo', resultado.motivo);
  escreverSaida('resumo', resultado.resumo);
}
