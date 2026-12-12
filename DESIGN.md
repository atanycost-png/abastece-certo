# DESIGN.md — Abastece Certo

> Contrato de design do app. Serve para qualquer pessoa (ou agente de design, ex.: OpenDesign) que for
> mexer na interface: leia isto antes de tocar em `index.html`. Se os tokens mudarem, atualize este
> arquivo na mesma mudança.

## 1. Produto e contexto de uso

- Decisão rápida **no posto de gasolina**: sol, celular em uma mão, pressa.
- 90% do uso: informar dois preços e ler o veredito em menos de 5 segundos.
- Público: motorista brasileiro, sem familiaridade técnica.
- Restrições **inegociáveis**: arquivo único (`index.html`), zero dependências, zero build, fontes do
  sistema (nenhuma webfont/CDN), funciona em `file://` e offline, instalável como PWA.

## 2. Direção visual (v6, escolhida em 12/12/2026)

**"Régua visual"** — o número vira desenho. O redesenho começa do zero: nada da v4 ("App nativo limpo")
precisa ser mantido além dos contratos da seção 11. Canvas de referência com as 4 direções avaliadas e a
escolhida: <https://claude.ai/artifact/PYRTAerYFWnNqfcktoGHk9>.

Princípios:

1. **A régua é o herói.** Uma régua horizontal de 50% a 100% mostra onde o etanol está em relação à
   gasolina e onde fica o limite. Quem não lê o número entende pela posição do ponto.
2. **Duas cores, uma por combustível.** Azul = etanol, laranja = gasolina. Azul/laranja continua distinto
   para daltônicos (verde/vermelho não). Nenhuma outra cor de destaque; âmbar e vermelho só para aviso/erro.
3. **Números são o conteúdo.** Preços e índices grandes, tabulares, alinhados à direita nos campos.
4. **Respostas práticas embaixo da régua.** "Etanol compensa até R$ X" e "Gasolina compensa abaixo de R$ Y":
   o usuário leva isso para a bomba sem fazer conta.
5. **Uma decisão por tela.** Preços → régua/veredito → limites práticos → ações. O resto (postos, diário,
   histórico, sobre) fica em telas/abas próprias.
6. **Escuro de verdade, em cinza azulado.** Nunca preto puro (`#000`): rastro em OLED, halo no texto e
   cartões sem separação do fundo.

## 3. Temas

- **Três estados**: escuro (padrão), automático (segue o sistema) e claro; ordem do botão escuro →
  automático → claro. Persistido em `localStorage["ac.theme"]`, aplicado no `<head>` antes do primeiro paint.
- `meta[name=theme-color]`: `#0f131a` (escuro) / `#eef1f6` (claro).
- No escuro, azul e laranja são clareados (não apenas invertidos) para manter AA sobre `#1a202b`.

## 4. Anti-metas (o que NÃO fazer)

- gradientes (fundo, logo, régua arco-íris), *glow*, glassmorphism, neon;
- preto puro no tema escuro; cartões com sombra difusa forte;
- verde/vermelho como par de decisão;
- tudo em CAIXA ALTA, emoji como ícone, borda colorida à esquerda de cartões;
- animação decorativa; o ponto da régua só se move quando o valor muda (≤ 200 ms).

## 5. Tipografia

| Uso | Família | Peso | Tamanho |
|---|---|---|---|
| Veredito ("Etanol") | `-apple-system, "SF Pro Text", "Segoe UI", Roboto, sans-serif` | 800 | 30 px |
| Título de tela | a mesma sans | 700 | 17–19 px |
| Preço nos campos | a mesma sans, `tabular-nums` | 700 | 26 px |
| Números de apoio (limites, cartões) | a mesma sans, `tabular-nums` | 700 | 22 px |
| Rótulos e textos | a mesma sans | 400–600 | 13–16 px (nunca < 12 px) |

- Moeda `R$ 0,00` (pt-BR), consumo `12,4 km/L`, índice `69,4%`.
- Sem webfont: nada de `@import`, `@font-face` remoto ou `<link>` externo.

## 6. Cor (tokens)

```css
:root {                         /* claro */
  --bg: #eef1f6;  --card: #ffffff;  --card-2: #f6f8fb;
  --ink: #0f172a; --muted: #475569; --faint: #64748b;   /* faint só sobre --card */
  --line: #e2e8f0; --line-ctrl: #8a96a8;
  --eta: #1e40af; --eta-solid: #1e40af; --eta-soft: #dbe4f7;
  --gas: #c2410c; --gas-solid: #ea580c; --gas-soft: #fde4d3;
  --warn: #b45309; --danger: #b42318;
  --btn-bg: #1e40af; --btn-ink: #ffffff;
}
:root[data-theme="dark"] {
  --bg: #0f131a;  --card: #1a202b;  --card-2: #222936;
  --ink: #e8edf5; --muted: #9aa7ba; --faint: #7c8698;
  --line: #2a3240; --line-ctrl: #646f82;
  --eta: #8fb3ff; --eta-solid: #6b9bff; --eta-soft: #243a66;
  --gas: #fb923c; --gas-solid: #fb923c; --gas-soft: #4a2f1f;
  --warn: #fbbf24; --danger: #f87171;
  --btn-bg: #6b9bff; --btn-ink: #0f131a;
}
```

Contrastes conferidos (WCAG 2.2 AA): claro — ink/card 17:1, muted/bg 6,7:1, faint/card 4,8:1,
eta/card 8,7:1, gas/card 5,2:1, line-ctrl/card 3,0:1; escuro — ink/card 13,9:1, muted/card 6,7:1,
eta/card 7,8:1, gas/card 7,2:1, btn-ink/btn-bg 6,9:1, line-ctrl/card 3,2:1.

- Texto ≥ 4,5:1; bordas de controle e indicadores ≥ 3:1.
- A cor nunca é o único sinal: o veredito sempre tem a palavra ("Etanol"/"Gasolina"/"Empate") e a régua
  tem rótulos "← etanol compensa · gasolina compensa →".

## 7. Layout e espaçamento

- Base de 4 px; 10 px entre cartões irmãos, 18 px entre blocos.
- Contentor de até 460 px, centralizado. Cartões com raio de 18–24 px, sem sombra (o contraste
  fundo/cartão separa).
- Campos de preço em linha: bolinha da cor do combustível, rótulo, valor grande à direita; altura ≥ 64 px.
- Ações principais no rodapé da tela, em dois botões de ≥ 52 px.

## 8. Componentes

- **Campo de preço:** deriva o valor dos dígitos do próprio campo (sem estado paralelo), então digitação,
  cola, desfazer e autofill se auto-corrigem. Enquanto digita, `6` → `6`, `65` → `65`, `654` → `6,54`,
  `456` → `4,56`, `1050` → `10,50`; ao sair, os centavos completam (`6` → `6,00`); máximo de 4 dígitos
  (R$ 99,99) e o 5º é ignorado. Rótulo à esquerda, prefixo `R$` discreto e número grande à direita.
  Foco visível de 2 px; erro em texto e `aria-invalid`.
- **Custo mensal:** campo opcional de km/mês no cartão do veículo; o resultado preciso acrescenta
  "Rodando N km/mês: cerca de R$ X/mês com <vencedor>".
- **Sobre e dados:** bottom sheet (overlay escuro) com versão, semana da ANP, fonte, atualizar preços e
  apagar dados do aparelho (confirmação em dois toques).
- **Instalar:** link no rodapé, visível só quando o navegador permite instalar; sem evento, o toque mostra
  as instruções do iPhone/Android.
- **Compartilhar imagem:** cartão PNG 900×1200 desenhado em `<canvas>`, compartilhado como arquivo quando
  possível e baixado como fallback; nunca depende de serviço externo.
- **Segmentado (abas):** trilho cinza com pílula branca/elevada no item ativo; `role=tablist` e setas.
- **Limite:** valor grande, chips E32/E30/E25 + "seu carro"; o slider usa a mesma trilha bicolor da régua.
- **Seletor de UF:** rótulo visível "Média oficial por estado", `select` + botão "Preencher preços" e
  médias (com faixa min–máx do Brasil) exibidas logo abaixo; a UF escolhida é lembrada.
- **Seletor de cidade:** aparece quando a UF tem dados municipais; "Média do estado (todas as cidades)"
  é o padrão. A cidade escolhida é lembrada junto com a UF e o botão preenche com a média municipal.
- **Consumo cidade/estrada:** dois campos por combustível (cidade e estrada) + slider "Uso na cidade";
  a média é **harmônica** (`1 / (w/consumo_cidade + (1-w)/consumo_estrada)`), com fallback para o único
  valor informado (compatível com veículos salvos antes da v4.5). Abaixo do slider aparece o consumo
  efetivo considerado.
- **Diário de abastecimentos:** seção recolhível para **um veículo**, com combustível, litros, **hodômetro
  total** e **nível do tanque** (parcial/cheio). O consumo real só é medido entre **dois tanques cheios
  consecutivos do mesmo combustível** (`measuredFillKm`); abastecimentos parciais contam para custo/litros,
  mas não para km/L. Excluir um registro invalida o segmento que começava nele. Lista com km/L de cada
  medição, resumo por combustível e botão "Usar consumo real no modo preciso". Até 80 registros, no aparelho.
- **Relatório mensal:** seção recolhível alimentada pelo diário; por mês mostra custo (litros × preço salvo),
  km/L médio, km, litros, nº de abastecimentos e economia estimada vs. o outro combustível; total no topo.
  Registros sem preço entram em km/litros, mas não no custo.
- **Status de instalação:** linha no "Sobre e dados" com modo (instalado/navegador) e service worker
  (ativo/inativo) — serve para o teste de instalação no celular.
- **Postos perto de mim:** botão dentro de "Meus postos" (só aparece com geolocalização); pede a posição
  **apenas no toque**, consulta o OpenStreetMap pelo **Photon** (Komoot) e, em paralelo, pelas instâncias
  públicas do **Overpass**; usa a primeira lista que chegar (Photon tem preferência) e limita a 12 postos
  num raio de 2 km. Cada item mostra nome, distância e marca com atalhos "Mapa" (Google Maps) e "Usar
  nome". Em falha de rede/serviço, mostra o link do Google Maps como fallback. Atribuição
  © OpenStreetMap (ODbL) visível e localização nunca persistida. A última lista bem-sucedida é guardada
  com data e reaparece como "últimos postos vistos em …" quando offline ou se os serviços caírem.
- **Preços oficiais por posto:** dentro de "Meus postos", botão "Preços oficiais por posto na cidade" que
  baixa `postos/<UF>.json` (gerado da planilha de revendas da ANP), filtra a cidade escolhida na Referência
  ANP, ordena pelos 20 mais baratos e oferece "Usar preço" (preenche gasolina/etanol + nome do posto).
  Sem coordenadas: é lista por cidade, complementar ao "perto de mim".
- **Selo de dados ANP:** banner no topo quando a semana de referência tem mais de 14 dias; mostra a data e
  abre o "Sobre" (atualizar preços).
- **Tendência:** na Referência ANP, dois pontos do histórico de 8 semanas viram "gasolina ▼ −R$ 0,07 ·
  etanol ▲ +R$ 0,15 vs semana de …"; sem duas semanas, a linha não aparece.
- **Backup:** no "Sobre", exportar um JSON com todas as chaves `ac.*` e importar com validação de formato,
  confirmação e recarga; importar substitui os dados do aparelho.
- **Diário com posto:** campo opcional "Posto" (com sugestões dos postos salvos); o relatório mensal ganha
  a lista "Economia por posto" e cada abastecimento mostra o preço pago por litro.
- **Veredito:** palavra do combustível em 30 px na cor dele + "compensa por N pontos" (ou "empate técnico").
- **Régua:** trilha de 22 px de 55% a 85% (`GAUGE_MIN`/`GAUGE_MAX`), dividida no limite (`--eta-soft` à esquerda, `--gas-soft` à
  direita), traço do limite com rótulo "limite 72%" acima, ponto de 30 px na cor do vencedor com o índice
  abaixo; valores fora de 50–100% prendem o ponto na ponta e mostram o valor real. `role="img"` com
  `aria-label` completo ("Etanol a 69,4% do preço da gasolina; limite 72%").
- **Limites práticos:** dois cartões abaixo da régua: "Etanol compensa até R$ (gasolina × limite)" e
  "Gasolina compensa abaixo de R$ (etanol ÷ limite)".
- **Histórico:** gráfico de linha fino, lista com data e valores tabulares; nunca mais de 50 itens.
- **Botão de tema:** 44×44 px, circular, no cabeçalho; alterna automático/claro/escuro.

## 9. Movimento

- Transições de 120–200 ms, `ease-out`; nenhum *bounce*.
- Respeitar `prefers-reduced-motion: reduce` (desligar tudo).

## 10. Acessibilidade e conteúdo

- WCAG 2.2 AA nos dois temas; `aria-live` no resultado e nas mensagens de erro; abas com setas.
- Alvos de toque ≥ 44 px; `inputmode="numeric"` nos preços; zoom do iOS não pode ser disparado.
- Voz: direta, brasileira, sem jargão. Veredito em frase completa.
- No modo rápido **nunca** prometer economia em reais; economia só no modo preciso, onde o consumo é real.

## 11. Contratos que o redesign não pode quebrar

- Ids e ganchos de teste: `#gas`, `#eta`, `#threshold`, `#resultOut`, `#priceRef`, `#histList`, `#live`,
  `#toast`, `#updateBar`, `#themeBtn`, abas `#tab-fast`/`#tab-precise` e painéis `#panel-fast`/`#panel-precise`.
- Navegação: `#tabbar` com links `a[data-view]` (`calc`, `postos`, `diario`, `hist`) e seções
  `.view[data-view]` (`#view-calc`, `#view-postos`, `#view-diario`, `#view-hist`); hashes `#calcular`,
  `#postos`, `#diario`, `#historico`.
- Régua: `.gauge` com `.zone.eta`/`.zone.gas`, `.marker`, `.marker-label`, `.dot-val` e o ponto
  `.dot-ratio.eta|gas|tie` (cor segue o veredito; usado por `test-dom.mjs` e `visual-check.mjs`).
- Classes de veredito: `etanol`, `gasolina`, `empate` (usadas por testes e pelo CSV/histórico).
- Contratos de tema: `data-theme` (`light`/`dark`) e `data-theme-mode` (`auto`/`light`/`dark`) no `<html>`.
- O portão de qualidade é `tools/test.mjs`, `tools/test-dom.mjs`, `tools/test-sw.mjs`,
  `tools/test-prices.mjs`, `tools/check.mjs` e `tools/visual-check.mjs`. Redesign que quebra esses testes
  não entra.
