# V95 — Revisão de design (UI/UX)

**Sem SQL nova. Nenhuma função foi alterada:** os botões são os mesmos elementos (mesmos ids e ações),
só reorganizados; os valores internos (filtros, regras de vencimento) não mudaram.

## O que mudou na tela
- **Menus de ações** (`public/assets/organizar-acoes.js`):
  - topo das telas: ficam visíveis o botão principal e até 3 ações; o resto vai para **Mais ações ▾**;
  - linhas das tabelas: fica a ação principal (ou a primeira); o resto vai para **⋯**, com os nomes escritos;
  - prioridades marcadas com `data-acao-principal`: Gerar TXT Procfit (Mapa), Conferir Queima × Mapas e
    Conferir relatório XLSX (Queima). Uma caixa "Arquivo único" acompanha o botão TXT.
- **Textos:**
  - "Vencido" para o que ainda não venceu (prazo de retirada da loja) agora aparece **"Retirar · N dias"**;
    só o que já passou da data mostra "Vencido". Filtro: "Retirar / vencido" (mesmo valor interno);
    Dashboard e Controle: "A retirar (regras da loja)";
  - Queima: **Pendente / Aprovado / Relançado / Importado / Sem preço** por extenso (antes PEND, RELAN, ✓, IMP, R$?);
  - botões com texto mostram o **próprio texto** (antes a dica longa virava o texto, ex.: "Conferir duplicidades entre…").
- **Cabeçalhos:** sem a faixa repetida "Registro de validades"; subtítulo em até 2 linhas (toque para ver inteiro).
- **Leitura:** tamanhos mínimos maiores (tabelas 13 px, 14 px no celular; etiquetas 12 px); fonte do próprio aparelho
  (a "Inter" pedida no CSS nunca era carregada).
- **Menu lateral:** agrupado em **Operação**, **Cadastros** e **Sistema** (mesmas rotas e permissões).
- **Celular:**
  - Lançamentos: "Registrar produto" e "Consultar EAN" **fixos no rodapé**; botão da **câmera maior** e em destaque;
    "Sair da conta" virou link discreto;
  - tabelas em cartão com a 1ª coluna (ex.: nome do funcionário) como título;
  - Queima: colunas redistribuídas, sem sobreposição; Preço (quase sempre "—") oculto no celular.

## Verificação
- `npm run check`: lint sem erros, versão consistente, testes passando (novo: `tests/design-v95.test.js`).
- Testes de clique no Chrome (servidor simulado): ações dentro dos menus funcionam (Exportar CSV, Editar nome,
  Primeira importação XLSX, Concluir/Retomar mapa, Gerar TXT, filtros da Conferência), sem erros de JavaScript.
- Capturas de todas as telas no computador e em 390 px.
- **Teste no celular real** antes de liberar: Lançamentos (rodapé fixo, câmera) e Queima.
