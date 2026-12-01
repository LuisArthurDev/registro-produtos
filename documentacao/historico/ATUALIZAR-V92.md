# V92 — TXT para a Importação de dados do Procfit (substitui os XLS)

**Sem SQL nova.** Apenas frontend (`public/`).

## O que mudou

- **Conferência:** o botão **Exportar XLS** foi removido. No lugar há **Gerar TXT Procfit** (quantidade corrigida, mesmos filtros da cópia para o Conector).
- **Mapa:** o botão **Gerar XLS** virou **Gerar TXT Procfit**. Agora também exclui Fórmulas Especiais (o XLS antigo não excluía) e itens com quantidade zero.
- Marcação **Arquivo único** ao lado de cada botão: gera um TXT com todos os produtos, sem dividir.
  Sem a marcação, listas acima de 80 itens saem em um ZIP com partes de até 80 + `INDICE_DAS_PARTES.csv` + `LEIA-ME.txt`.
- **Nunca entram no TXT (nos dois botões):** Fórmulas Especiais (revalidadas no servidor antes de gerar) e as abas especiais **Termolábil, Psicotrópicos e Antibióticos**. A aba especial **Estoque** continua entrando, como na Conferência desde a v31. O aviso informa quantos itens ficaram fora por cada motivo.
- Itens com validade **após o último dia do 6º mês** seguinte são pulados (mesma regra do Conector v7.33). Ex.: em 17/11/2026, aceita até 31/05/2027.
- Itens com aspas ou caracteres fora do ANSI (Windows-1252) são pulados e contados no aviso.
- Removidos: `conferencia-xls.js`, `mapa-procfit-xls.js`, `mapa-procfit-lotes.js` e o teste v38. ZIP movido para `zip.js`.
- Service Worker: cache `registro-validades-v92-txt-procfit`; `app.js?v=92`.

## Conferência com estoque: filtros esquecidos

- A Conferência herda os filtros da aba Mapa (busca, lote, responsável, situação, validade...). Um filtro esquecido,
  como um EAN inexistente na busca, deixava a conferência **vazia sem explicação**, e os filtros ficam salvos no navegador.
- Agora aparece um aviso amarelo: *"Filtros da aba Mapa aplicados: busca “…”. 0 de 340 lançamento(s) do mês passaram
  nesses filtros."*, com o botão **Limpar filtros do Mapa**, que limpa e refaz a conferência.
- A Conferência passou a usar **somente o próprio mês**. Antes ela também aplicava o "mês de lançamento" do Mapa,
  e meses diferentes nos dois campos zeravam o resultado.
- `app.css?v=92` (estilo do aviso). Teste: `tests/conferencia-filtros-v92.test.js`.

## Limpeza incluída na V92

- **Removido código morto** que todo celular baixava no cache: gerador e preparação de TDB experimental,
  modelo `procfit-modelo-teste.tdb` (90 KB), gerador SQLite não usado e o teste/script da v37.
  `baixarArquivoBinario` foi para `assets/download.js`.
- **Corrigido o modo offline:** `divergencias-saldo.js`, `queima-xls.js` e `tentativa.js` são importados pelo
  `app.js` mas não estavam no pré-cache. Sem internet, o app não abria.
- **Removida a cópia antiga do site na raiz** (`index.html`, `sw.js`, `assets/`, era a v74). O Vercel publica `public/`.
- **Documentação reorganizada:** guias em `documentacao/`, histórico em `documentacao/historico/`
  (inclusive o README anterior, `README-ATE-V92.md`). README reescrito. Links internos corrigidos.

## Formato do TXT (validado no Procfit em 01/12/2026)

ANSI (Windows-1252), sem BOM, TAB, CRLF. Cabeçalho com os nomes dos campos do Procfit:

```
EAN	PRODUTO	QUEIMA_ESTOQUE_MOTIVO	LOTE	VALIDADE	QUANTIDADE
7891142205612	80423	4	B25E1707	30/06/2027	3
```

## Como importar no Procfit

Queima de Estoque → **F1-Produtos** → botão direito → **Importação de dados de outra fonte**:

1. **Text file (*.txt)** → arquivo → Origem **ANSI (Windows)** → Aparar valores: ambos os lados.
2. **Delimitado**, **Tab**, separador **CRLF**, qualificador `"`.
3. **Primeira Linha = 2** e **Mostrar cabeçalho do arquivo** marcado. Data **DMY**, 4 dígitos, zeros, `/`.
4. Mapeamento: liga sozinho pelos nomes. **Não marque nenhuma chave (🔑).**
5. **Especificações… → Salvar** na primeira vez; nas próximas, apenas carregar.

CURVA, PRECO_VENDA, ESTOQUE etc. não vão no arquivo: o Procfit preenche.
Importe uma parte por vez e confira o total na grade antes da próxima.

## Testes

`tests/procfit-txt-v92.test.js` (novo) e ajuste em `tests/conferencia-so-estoque-v31.test.js`. Rodam no GitHub Actions (`npm run check`).
