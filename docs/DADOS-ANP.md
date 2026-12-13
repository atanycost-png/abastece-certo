# Dados de preços da ANP (`precos.json`)

O `precos.json` da raiz é o único dado "de fora" do app: são as **médias semanais de
revenda** do *Levantamento de Preços de Combustíveis* (LPC) da ANP. Ele é gerado por
`tools/update-prices.mjs` — **zero dependências** (só módulos nativos do Node) — e
mantido atualizado por uma GitHub Action semanal. O app é estático e continua
funcionando offline; o JSON só entra como referência de preço e data.

Semana de referência atual (**27/11/2026**): **15/11/2026 a 21/11/2026** (domingo a sábado):

| Produto | Média nacional | Mín.* | Máx.* | Postos |
|---|---|---|---|---|
| Gasolina comum | **R$ 6,47/L** | 5,29 | 8,99 | 4.584 |
| Gasolina aditivada | **R$ 6,64/L** | 5,49 | 8,99 | 3.511 |
| Etanol hidratado | **R$ 4,29/L** | 3,39 | 6,60 | 3.915 |

A geração inicial (17/10/2026) usou a semana 04–10/10/2026 (gasolina R$ 6,54, etanol R$ 4,14).

## Mudança de nomenclatura na ANP (out/2026)

Até a semana 04–10/10/2026 os arquivos vinham como
`resumo_semanal_lpc_2026-10-04_2026-10-10.xlsx`. A partir da semana 11–17/10/2026 a ANP passou a publicar
nomes com **underscores e formatos mistos**, por exemplo:

- `resumo_semanal_lpc_2026_10_11-2026_10_17.xlsx`
- `resumo_semanal_lpc_2026_11_08-2026_11_14.xlsx`
- `resumo_semanal_lpc_2026_11_15_2026-11-21.xlsx` (misto)

O parser aceita `-` ou `_` entre qualquer parte da data. **Pitfall que já aconteceu:** uma versão antiga do
regex exigia hífens na primeira data e simplesmente ignorava os links novos — o pipeline continuava
"funcionando" (exit 0), mas escolhia a última semana no formato antigo e os preços ficaram congelados por
semanas. Por isso o workflow agora verifica a idade de `precos.json` e **falha** se a semana de referência
tiver mais de 21 dias.

Além disso, se a página da ANP não responder (já aconteceu no runner do GitHub), o script tenta baixar
diretamente o XLSX das últimas 4 semanas pelas URLs canônicas — sem depender do HTML para descobrir o link.

## Preços por posto (`postos/`)

A ANP publica também a planilha de **revendas** (`revendas_lpc_*.xlsx`, ~1,8 MB), com uma linha por
posto/produto pesquisado. O pipeline extrai os postos com gasolina comum e/ou etanol e grava um JSON
compacto por UF em `postos/` (27 arquivos, ~490 KB no total para ~4.600 postos na semana 15–21/11/2026):

```json
{
  "fonte": "ANP — Levantamento de Preços de Combustíveis",
  "semana": { "inicio": "2026-11-15", "fim": "2026-11-21" },
  "uf": "SP",
  "postos": [
    ["Adamantina", "Auto Posto Carreiro", "Branca", "AVENIDA CAPITAO..., 160, CENTRO", 5.98, 3.59]
  ]
}
```

- Campos do item: `[cidade, nome, bandeira, endereço, gasolina, etanol]` (preço `null` quando não pesquisado), mais um 7º opcional com o selo do PMQC (abaixo).
- **Não há coordenadas** nessa planilha: é uma lista por cidade, complementar ao "Postos perto de mim".
- É a **amostra semanal** da ANP (não são todos os postos do país) e os preços são os pesquisados na semana.
- O app baixa sob demanda apenas o arquivo da UF selecionada (ex.: `postos/SP.json`), com cache do service
  worker. A lista mostra os 20 postos mais baratos da cidade escolhida na Referência ANP.
- `--sem-postos` desliga essa geração; o workflow commita `precos.json` e `postos/` juntos.

### GNV (v6.3)

O `precos.json` ganha um bloco opcional `"gnv": { "BR": 4.89, "SP": 4.49, ... }` (R$/m³) lido das mesmas abas
BRASIL e ESTADOS do resumo semanal. Fica fora de `brasil`/`estados` para não mexer no formato que o app já
lê; valores fora de 1,50–12 R$/m³ são descartados. O app usa a média da UF escolhida (ou a do Brasil) como
sugestão no comparador "E o GNV ou o carro elétrico?".

### Selo de qualidade (PMQC, v6.2)

Na mesma rodada, [`tools/pmqc.mjs`](../tools/pmqc.mjs) baixa os últimos 12 meses do **Programa de
Monitoramento da Qualidade dos Combustíveis** (`pmqc_AAAA_MM.zip`, CSV UTF-8 com `DataColeta`,
`CnpjPosto`, `Produto` e `Conforme`) e cruza pelo CNPJ com a planilha de revendas.

- Posto com alguma amostra `Conforme = Não` no período ganha um **7º item** na linha: o mês da amostra
  mais recente fora da especificação (`"2026-09"`). Os outros continuam com 6 itens.
- O arquivo da UF ganha `"qualidade": { "fonte": "ANP — PMQC", "meses": [...] }` com os meses que foram lidos.
- O app mostra "⚠ Amostra fora da especificação no teste de qualidade da ANP (09/2026)" na lista de postos da cidade.
- **Falha macia:** mês não publicado, zip estranho ou cabeçalho diferente viram aviso no log; os preços
  saem normalmente, só sem o selo. Há prazo total de 4 min para o PMQC. `PMQC=0` desliga.
- O separador do CSV é detectado (`;`, `,`, tab ou `|`) e as colunas são achadas pelo nome, sem acento e
  sem caixa. **O formato real ainda não foi conferido** (o container de desenvolvimento não alcança o
  gov.br): confira o log da primeira execução da Action ("PMQC: N mês(es) lido(s)").



Em **27/11/2026** o `www.gov.br` passou a bloquear a saída de rede dos runners **ubuntu-latest** e
**windows-latest** do GitHub: `curl` retornava `000`/timeout e o Node `ECONNRESET`/`UND_ERR_CONNECT_TIMEOUT`,
enquanto Google, GitHub e `dados.gov.br` respondiam normalmente. O diagnóstico no **macos-latest** baixou a
página da ANP (HTTP 200, ~476 KB) e o XLSX da semana (HTTP 200, ~299 KB) em poucos segundos. Por isso o
workflow roda em macOS — hoje com `runs-on: macos-15-intel` (runner Intel); em repositório público os
minutos de runner são gratuitos.

Se um dia o macOS também for bloqueado, o plano B é rodar `node tools/update-prices.mjs` localmente
(máquina/VPS) e commitar, ou usar um runner self-hosted. O gate de 21 dias avisa quando os dados pararem,
e o workflow diário `vigiar-precos.yml` abre uma issue quando a atualização falha ou a semana passa de
10 dias (e fecha a issue quando os dados voltam).

\* mín/máx das **médias municipais**, não dos preços praticados em cada posto (explicado abaixo).

## Como rodar

Pré-requisitos: **Node 20+** (testado com Node 24). Nada de `npm install`.

```sh
node tools/update-prices.mjs                    # baixa a semana mais recente e grava precos.json
node tools/update-prices.mjs --dry-run          # imprime o JSON e NÃO grava
node tools/update-prices.mjs --file resumo_semanal_lpc_2026-10-04_2026-10-10.xlsx
node tools/update-prices.mjs --semana 2026-10-04_2026-10-10
node tools/update-prices.mjs --out /tmp/precos.json
node tools/test-prices.mjs                      # suíte de testes (helpers + precos.json)
```

As mensagens de progresso vão para o **stderr**; no `--dry-run` o **stdout** é só o JSON
(útil para `> arquivo.json` ou `| jq`). Em qualquer erro o script sai com código **1** e
**não grava nada**.

| Opção | Efeito |
|---|---|
| `--file, -f <arquivo.xlsx>` | usa um XLSX já baixado em vez de acessar a rede |
| `--out, -o <arquivo.json>` | grava em outro caminho (padrão: `precos.json` na raiz) |
| `--semana <AAAA-MM-DD_AAAA-MM-DD>` | força uma semana (busca o link na página; se não estiver listada, tenta a URL canônica) |
| `--dry-run` | imprime e não grava |
| `--help, -h` | ajuda |

## O que o JSON contém

```json
{
  "fonte": "ANP — Levantamento de Preços de Combustíveis",
  "url": "https://www.gov.br/anp/.../resumo_semanal_lpc_2026-10-04_2026-10-10.xlsx",
  "semana": { "inicio": "2026-10-04", "fim": "2026-10-10" },
  "atualizadoEm": "2026-10-17T14:29:00.262Z",
  "brasil": {
    "gasolinaComum":   { "media": 6.54, "min": 5.39, "max": 8.99, "postos": 4474 },
    "gasolinaAditivada": { "media": 6.72, "min": 5.59, "max": 8.99, "postos": 3443 },
    "etanol":          { "media": 4.14, "min": 3.09, "max": 6.59, "postos": 3833 }
  },
  "estados": {
    "SP": { "gasolinaComum": 6.36, "etanol": 3.86 },
    "AP": { "gasolinaComum": 6.68 }
  }
}
```

| Campo | Significado |
|---|---|
| `fonte` | atribuição fixa usada na UI |
| `url` | URL exata do XLSX de origem (ou URL canônica gerada a partir do nome do arquivo quando se usa `--file`) |
| `semana.inicio` / `semana.fim` | período pesquisado; **domingo a sábado** nos arquivos da ANP — extraído das células `DATA INICIAL`/`DATA FINAL` e conferido contra o nome do arquivo |
| `atualizadoEm` | instante (ISO 8601, UTC) da última **mudança de dados**. Se uma execução encontra exatamente os mesmos números, o valor anterior é preservado para o arquivo não mudar |
| `brasil.*.media` | preço médio de revenda (R$/L) da semana, ponderado pelo levantamento da ANP |
| `brasil.*.min` / `.max` | **mínimo e máximo das médias municipais** daquela semana — não é o menor/maior preço de posto. Serve para dar noção de amplitude, não para prometer "preço mínimo" |
| `brasil.*.postos` | número de postos pesquisados naquele produto (amostra do levantamento) |
| `estados[UF].gasolinaComum` / `.etanol` | média de revenda da UF na semana. A aditivada fica só no bloco nacional |
| UF ausente de uma chave | quando a ANP não pesquisa o produto naquela UF na semana (ex.: Amapá sem etanol em 04–10/10/2026) — a chave simplesmente não aparece |

## De onde vêm os números (passo a passo)

1. O script baixa a página oficial
   [LPC — últimas semanas pesquisadas](https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/precos/levantamento-de-precos-de-combustiveis-ultimas-semanas-pesquisadas).
   O atualizador consulta `/precos` e tenta `/arquivos-precos` se a primeira rota falhar. A busca direta das planilhas também cobre as duas rotas.
2. Procura links que casem com `resumo_semanal_lpc_AAAA-MM-DD_AAAA-MM-DD.xlsx`
   (aceita variações reais como `resumo_semanal_lpc_2026-08-30-2026-09-5.xlsx`) e escolhe
   a **semana mais recente** (maior `fim`). Links de `revendas_lpc_*` são ignorados.
3. Baixa o XLSX (~300 KB) de `.../arquivos-lpc/{ano}/resumo_semanal_lpc_....xlsx`.
4. Descompacta o XLSX **em memória** com um leitor de ZIP mínimo (`node:zlib.inflateRawSync`):
   diretório central (EOCD), cabeçalhos locais, métodos *store* (0) e *deflate* (8).
5. Lê `xl/workbook.xml` + `xl/_rels/workbook.xml.rels` para achar as abas **BRASIL** e
   **ESTADOS** (sem depender do número da planilha) e `xl/sharedStrings.xml`.
6. Parseia o XML com regex (sem DOM): células `<c t="s">` (shared strings),
   `<c t="inlineStr">`, números e datas; decodifica entidades XML.
7. Localiza o cabeçalho (linha 10 nos arquivos atuais) e mapeia as colunas por nome
   normalizado (sem acento/caixa): `PRODUTO`, `PREÇO MÉDIO REVENDA`, `PREÇO MÍNIMO
   REVENDA`, `PREÇO MÁXIMO REVENDA`, `NÚMERO DE POSTOS PESQUISADOS`, `ESTADOS`.
8. Filtra os produtos de interesse — `GASOLINA COMUM`, `GASOLINA ADITIVADA`,
   `ETANOL HIDRATADO`; diesel/GLP/GNV são descartados. Números pt-BR (`6,54`, `4.474`)
   e o float do XLSX (`4.1399999999999997`) são aceitos e arredondados a 2 casas.
9. Monta o JSON, **valida antes de gravar** (schema, 3 produtos, semana com 7 dias,
   faixas plausíveis, ≥ 20 UFs) e grava de forma atômica (arquivo temporário + rename).

## Segurança: nunca grava JSON parcial

Antes de escrever, `validarPrecos()` exige, entre outras coisas:

- `fonte`, `url` (http/https), `semana` com **7 dias** e `atualizadoEm` ISO;
- exatamente `gasolinaComum`, `gasolinaAditivada` e `etanol` no bloco `brasil`;
- `min <= media <= max`, médias plausíveis (gasolina 2–12 R$/L; etanol 1–9 R$/L) e
  `postos` inteiro positivo;
- ≥ 20 UFs no bloco `estados`, cada uma com `gasolinaComum` e valores plausíveis.

Se algo não bater, o script mostra os erros no stderr, sai com código 1 e **deixa o
`precos.json` anterior intacto** (o app continua funcionando com o dado antigo).

Quando os dados são idênticos aos da versão anterior, o `atualizadoEm` é preservado e o
arquivo é regravado byte a byte igual — o `git diff` fica limpo e a Action não cria commit
vazio.

## Como a GitHub Action funciona

Arquivo: [`.github/workflows/atualizar-precos.yml`](../.github/workflows/atualizar-precos.yml).

- **Gatilhos:** agendada (`schedule`) para **segunda 06:00 UTC** (03:00 em Brasília) e
  **terça 13:00 UTC** (10:00 em Brasília — segunda chance se a ANP publicar atrasado),
  além de `workflow_dispatch` com a opção de forçar uma semana.
- **Ambiente:** `ubuntu-latest`, `actions/checkout@v4`, `actions/setup-node@v4` com
  **Node 24**. Nenhum `npm install`.
- **Passos:** roda `node tools/test-prices.mjs` → roda `node tools/update-prices.mjs` →
  `git diff --quiet -- precos.json`; **só commita se o arquivo mudou**, com a identidade do
  bot (`github-actions[bot]`), `permissions: contents: write` e `git add` apenas em
  `precos.json`.
- **Se a ANP mudar o layout** e a extração falhar, o passo do script falha (exit 1) e
  nada é commitado: a Action fica vermelha para alguém corrigir, mas o app continua com
  o último JSON válido. Não há fallback silencioso que possa publicar dado quebrado.
- Rodar manualmente: **Actions → "Atualizar preços da ANP" → Run workflow** (campo
  `semana` opcional, formato `AAAA-MM-DD_AAAA-MM-DD`).

O `precos.json` é servido **pela mesma origem** do app (ex.: GitHub Pages), então o
`fetch('precos.json')` não esbarra em CORS. Se o app for aberto direto do disco
(`file://`), o `fetch` falha — o app deve cair para as médias embutidas / preços do usuário.

## Alerta automático quando os dados param

O workflow `Vigiar dados da ANP` (`.github/workflows/vigiar-precos.yml`, decisão em
`tools/vigiar-precos.mjs`) abre uma issue com o rótulo `alerta-anp` quando:

- a rotina `Atualizar preços da ANP` falha (ou estoura o tempo); ou
- o `precos.json` da `main` passa de **10 dias** desde o fim da semana de referência
  (checado também todo dia às 11:00 de Brasília, para o caso de a rotina nem rodar).

Se já houver alerta aberto, só comenta quando o motivo muda. A issue fecha sozinha quando a
rotina volta a rodar com sucesso e os dados estão em dia. O aviso chega pela notificação
normal do GitHub (e-mail ou app) de quem acompanha o repositório.

## Limitações e decisões

- **CORS:** a ANP **não** envia `Access-Control-Allow-Origin` nos arquivos do LPC
  (XLSX/ZIP/PDF). Um site estático não consegue lê-los no navegador; por isso o JSON é
  gerado fora do app (script + Action) e servido na mesma origem. Ver
  [`research/FINDINGS.md` §2.2](../research/FINDINGS.md).
- **XLSX, não JSON/CSV:** o resumo semanal só existe em XLSX; o parser ZIP/XML é
  proposital e mínimo. É sensível a mudanças de layout da ANP — o cabeçalho é detectado
  por conteúdo e a suíte de testes cobre o formato atual.
- **min/max são de médias municipais:** a ANP agrega por município; o "mínimo" da tabela
  BRASIL é a menor das médias municipais, não o preço de um posto. A UI deve rotular
  como amplitude do levantamento.
- **Semanal, não ao vivo:** o dado tem até ~1 semana de defasagem e cobre a semana
  anterior. A data precisa aparecer junto do preço.
- **Semana domingo–sábado:** é o período observado nos arquivos oficiais (04/10/2026 é
  domingo, 10/10/2026 é sábado). Alguns nomes de arquivo antigos usam `-` como separador
  e dia sem zero (`2026-08-30-2026-09-5.xlsx`); o script normaliza.
- **Cobertura variável:** a ANP pode não pesquisar um produto em uma UF na semana
  (ex.: Amapá sem etanol em 04–10/10/2026). Nesse caso a chave é omitida, em vez de
  inventar número. O bloco nacional precisa dos 3 produtos, senão o script falha.
- **Licença:** a página de dados abertos da ANP **não declara explicitamente a licença**
  no HTML lido em 17/10/2026 (ver `research/FINDINGS.md` §2.1-D). O app credita a fonte
  ("Dados: ANP — Levantamento de Preços de Combustíveis"); antes de redistribuir em
  outro contexto, confira o conjunto no Portal Brasileiro de Dados Abertos
  (`dados.gov.br`) e os termos de uso do `gov.br`.
- **Sem dados por município/posto:** o `precos.json` é intencionalmente pequeno (~2,5 KB,
  carrega instantaneamente e funciona offline). Médias por município ou preço por posto
  exigiriam outro recorte (e um arquivo bem maior).

## Testes

```sh
node tools/test-prices.mjs
```

A suíte monta fixtures em memória (ZIP com *store* e *deflate*, XLSX sintético com
shared strings, inline strings, float com artefato e datas em série do Excel, HTML da
página da ANP) e cobre: leitor de ZIP, parse de XML/shared strings, normalização de
produto/UF, parse de número pt-BR, datas e semana, escolha do link mais recente,
montagem e validação do JSON, detecção de "sem mudança". No fim, valida o `precos.json`
real do repositório (schema, 3 produtos, semana de 7 dias domingo–sábado, faixas
plausíveis, ≥ 20 UFs) e, para a semana de referência 04–10/10/2026, confere os valores do
`research/FINDINGS.md` (6,54 / 6,72 / 4,14 e SP 6,36 / 3,86).

Saída esperada: uma linha `ok N — ...` por teste e, no estado inicial (semana de
referência 04–10/10/2026), `99 ok, 0 falhas`. Quando a semana publicada já não for mais
a de referência, os 2 testes que conferem os valores exatos do FINDINGS são pulados e a
saída fica `97 ok, 0 falhas`.
