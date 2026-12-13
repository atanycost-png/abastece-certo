# Mistura vigente e avisos (`avisos.json`)

O `avisos.json` é o único arquivo do app que se edita **à mão**. Ele diz qual
mistura de etanol a gasolina comum tem agora (E32, E30…), até quando, e traz
avisos curtos que aparecem no topo do app. Basta editar o arquivo no GitHub
(lápis → *Commit changes*): o app publicado lê o arquivo novo sem precisar de
versão nova. Quem está offline continua com a última cópia que baixou.

## Campos

```json
{
  "versao": 1,
  "atualizadoEm": "2026-12-12",
  "mistura": {
    "nome": "E32",                 // E + dois dígitos
    "limite": 72,                  // % sugerido no preset "atual" (55 a 85)
    "faixa": "71–73%",             // texto da faixa, aparece na ajuda
    "desde": "2026-08-01",         // AAAA-MM-DD
    "ate": "2027-01-27",           // último dia do prazo; vazio = sem prazo
    "norma": "Resolução CNPE nº 9/2026 (temporária, prorrogável uma vez)",
    "fonte": "https://…"           // só https
  },
  "avisos": [
    {
      "id": "impostos-jan-2027",   // a-z, 0-9 e hífen; troque o id para reexibir
      "texto": "…",                // até 280 caracteres, sem HTML
      "desde": "2026-12-28",       // opcional: aparece a partir deste dia
      "ate": "2027-01-20",         // opcional: some depois deste dia
      "link": "https://…"          // opcional
    }
  ]
}
```

(O JSON de verdade não aceita os comentários `//` acima.)

## O que o app faz com isso

- O primeiro botão do limite vira "72% · E32 atual" (ou o que estiver no arquivo).
- Quem está usando esse botão (ou o limite padrão) **acompanha a mistura**:
  se o arquivo mudar para E30 / 71%, o limite dessa pessoa vai para 71% sozinho.
  Quem escolheu outro limite à mão não é mexido.
- Passado o `ate` sem o arquivo ser atualizado, o app mostra "a mistura pode ter
  mudado" e a ajuda diz que o prazo passou.
- Os avisos aparecem entre `desde` e `ate`; o usuário pode tocar em "Entendi".
- No máximo 5 avisos. Um aviso inválido é ignorado pelo app, mas **reprova** o
  `node tools/check.mjs` (workflow Qualidade), para o erro não passar despercebido.
- O `index.html` tem uma cópia embutida da mistura (`CALENDARIO_PADRAO`), usada só
  no primeiro uso offline e em `file://`. Vale atualizá-la quando sair versão nova.

## Lembrete do prazo

O workflow "Vigiar dados da ANP" roda todo dia. A partir de 7 dias antes do `ate`,
abre a issue **"Lembrete: prazo da mistura da gasolina"** (rótulo `alerta-mistura`)
com o que conferir e o que editar. Ela fecha sozinha quando o `ate` for mudado para
mais longe (prorrogação) ou removido.

## Exemplos

**E32 prorrogado por mais 180 dias:** trocar só `"ate"` (e `norma`, se quiser).

**Volta ao E30:** `"nome": "E30"`, `"limite": 71`, `"faixa": "70–72%"`,
`"desde"` = data da volta, `"ate": ""`, `norma` e `fonte` novas.

## Lembretes só para o GitHub (`lembretes`)

Datas que **o app não mostra**, mas que valem uma conferida, como os prazos da LC 241/2026, que deu à ANP acesso
às notas fiscais e pode levar a preço por posto. O workflow "Vigiar dados da ANP" abre uma issue com rótulo
`lembrete` quando a data entra na janela de antecedência. São 7 dias por padrão, ou `antecedencia` (0–60) no
próprio item. Cada `id` abre **uma issue só**: depois de fechada, ela não volta.

```json
"lembretes": [
  {
    "id": "lc241-regulamentacao",
    "data": "2027-06-06",
    "antecedencia": 14,
    "titulo": "Prazo de 180 dias para regulamentar a LC 241/2026",
    "texto": "O que conferir…",
    "link": "https://www.planalto.gov.br/ccivil_03/leis/lcp/Lcp241.htm"
  }
]
```

`id` aceita só a-z, 0-9 e hífen, e não pode se repetir. `data` vai no formato AAAA-MM-DD, e `link` precisa ser
https. O `tools/check.mjs` reprova lembretes inválidos.

## Arquivo novo na página da ANP

A rotina semanal também olha a página do levantamento de preços. Se aparecer em `arquivos-lpc/` um arquivo
que não seja `resumo_semanal_lpc` nem `revendas_lpc`, ela abre a issue "Novidade da ANP: arquivo novo na
página de preços", com rótulo `novidade-anp`. Se a ANP começar a publicar preço por posto a partir das notas,
esse é o lugar provável.
