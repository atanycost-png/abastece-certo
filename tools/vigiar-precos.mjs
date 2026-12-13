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
 * Também vigia o prazo da mistura vigente no `avisos.json` (E32 etc.):
 *   mistura_problema = sim → faltam 7 dias ou menos (ou já venceu);
 *   mistura_problema = nao → prazo longe (ou sem prazo): fecha o lembrete.
 *
 * Zero dependências. As decisões ficam em `avaliarSaude` e `avaliarMistura`,
 * testadas em `tools/test-prices.mjs`.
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

/** "2027-01-27" → "27/01/2027". */
function dataBR(iso) {
  const [a, m, d] = String(iso).split('-');
  return `${d}/${m}/${a}`;
}

/**
 * Lembrete do prazo da mistura (avisos.json → mistura.ate).
 * Conta os dias no fuso de Brasília (UTC−3), dia do prazo incluído.
 * @param {object} p
 * @param {{nome?:string, ate?:string}|null} p.mistura
 * @param {number} [p.antecedenciaDias]
 * @param {Date}   [p.agora]
 * @returns {{problema: 'sim'|'nao'|'', motivo: string, resumo: string, restantes: number|null}}
 */
export function avaliarMistura({ mistura, antecedenciaDias = 7, agora = new Date() }) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(mistura?.ate || ''));
  if (!m) {
    return { problema: 'nao', motivo: '', resumo: 'avisos.json sem prazo de mistura.', restantes: null };
  }
  const nome = mistura.nome || 'a mistura';
  const prazo = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const brasilia = new Date(agora.getTime() - 3 * 3_600_000);
  const hoje = Date.UTC(brasilia.getUTCFullYear(), brasilia.getUTCMonth(), brasilia.getUTCDate());
  const restantes = Math.round((prazo - hoje) / DIA_MS);
  const resumo = `${nome} com prazo até ${dataBR(mistura.ate)} (${restantes} ${Math.abs(restantes) === 1 ? 'dia' : 'dias'}).`;
  if (restantes > antecedenciaDias) return { problema: 'nao', motivo: '', resumo, restantes };

  const quando = restantes > 0
    ? `vence em ${restantes} ${restantes === 1 ? 'dia' : 'dias'} (${dataBR(mistura.ate)})`
    : restantes === 0
      ? `vence hoje (${dataBR(mistura.ate)})`
      : `venceu há ${-restantes} ${restantes === -1 ? 'dia' : 'dias'} (${dataBR(mistura.ate)})`;
  const motivo = `A gasolina ${nome} ${quando}. O app usa esse prazo para avisar os usuários.

**O que fazer:** conferir no site da ANP ou do MME se a mistura foi prorrogada ou mudou.
- Prorrogada: trocar \`mistura.ate\` no \`avisos.json\` pela nova data.
- Mudou (ex.: volta ao E30): trocar \`nome\`, \`limite\` (E30 = 71), \`faixa\`, \`desde\`, \`ate\`, \`norma\` e \`fonte\`.

Basta editar o arquivo no GitHub: o app publicado lê o avisos.json sem precisar de versão nova.
Este lembrete fecha sozinho quando o prazo ficar a mais de ${antecedenciaDias} dias.`;
  return { problema: 'sim', motivo, resumo, restantes };
}

/**
 * Lembretes datados do avisos.json (só para o GitHub; o app ignora). Devolve os
 * que já entraram na janela de antecedência (padrão 7 dias, ou `antecedencia`
 * do próprio lembrete). A Action abre uma issue por id e nunca reabre.
 * @returns {{id:string, titulo:string, corpo:string}[]}
 */
export function avaliarLembretes({ lembretes, antecedenciaDias = 7, agora = new Date() }) {
  if (!Array.isArray(lembretes)) return [];
  const brasilia = new Date(agora.getTime() - 3 * 3_600_000);
  const hoje = Date.UTC(brasilia.getUTCFullYear(), brasilia.getUTCMonth(), brasilia.getUTCDate());
  const saida = [];
  for (const l of lembretes) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(l?.data || ''));
    if (!m || !/^[a-z0-9-]{1,40}$/.test(String(l.id || '')) || !String(l.titulo || '').trim()) continue;
    const janela = Number.isInteger(l.antecedencia) && l.antecedencia >= 0 && l.antecedencia <= 60 ? l.antecedencia : antecedenciaDias;
    const restantes = Math.round((Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - hoje) / DIA_MS);
    if (restantes > janela) continue;
    const quando = restantes > 0 ? `em ${restantes} ${restantes === 1 ? 'dia' : 'dias'}` : restantes === 0 ? 'hoje' : `há ${-restantes} ${restantes === -1 ? 'dia' : 'dias'}`;
    const link = /^https:\/\//.test(String(l.link || '')) ? `\n\nFonte: ${l.link}` : '';
    saida.push({
      id: l.id,
      titulo: `Lembrete: ${String(l.titulo).trim()} (${l.id})`,
      corpo: `**${dataBR(l.data)}** (${quando}).\n\n${String(l.texto || '').trim()}${link}\n\nLembrete do \`avisos.json\` → \`lembretes\`. Feche a issue quando tiver conferido: ela não volta a abrir.`,
    });
  }
  return saida;
}

function lerLembretes(caminho) {
  try {
    return JSON.parse(readFileSync(caminho, 'utf8'))?.lembretes ?? [];
  } catch {
    return [];
  }
}

function lerMistura(caminho) {
  try {
    return JSON.parse(readFileSync(caminho, 'utf8'))?.mistura ?? null;
  } catch {
    return null;
  }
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

  const mistura = avaliarMistura({
    mistura: lerMistura(join(RAIZ, 'avisos.json')),
    antecedenciaDias: Number(process.env.ANTECEDENCIA_MISTURA) || 7,
  });
  console.log(mistura.resumo);
  console.log(`Mistura: ${mistura.problema === 'sim' ? 'lembrar' : 'em dia'}`);
  escreverSaida('mistura_problema', mistura.problema);
  escreverSaida('mistura_motivo', mistura.motivo);
  escreverSaida('mistura_resumo', mistura.resumo);

  const lembretes = avaliarLembretes({ lembretes: lerLembretes(join(RAIZ, 'avisos.json')) });
  console.log(`Lembretes na janela: ${lembretes.map((l) => l.id).join(', ') || 'nenhum'}`);
  escreverSaida('lembretes', JSON.stringify(lembretes));
}
