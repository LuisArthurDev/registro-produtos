# V96 — Importação de Queima sem "tempo excedido", sinalização do mapa e correções de layout

## Ordem de instalação (Supabase → SQL Editor)
1. `supabase/044_indice_codigo_interno_produtos_v96.sql` — **resolve o "tempo excedido" na importação de Queima ODS**
   (só cria um índice; pode rodar a qualquer momento, inclusive antes do deploy).
2. `supabase/043_pedido_finalizacao_mapa_v96.sql` — pedidos de finalização do mapa feitos pelo funcionário.
3. Se ainda não rodou: `041` (V93) e `042` (V94).
Depois faça o push (GitHub Desktop) e reabra o app no celular.

## Importação de Queima ODS
- **Causa:** a tela enviava todas as linhas (até 3000) numa chamada só; o banco procurava cada produto pelo
  código interno sem zeros à esquerda **sem índice**, lendo o catálogo inteiro a cada linha. Passava dos 26 s da API.
- **Correções:** índice na SQL 044 (acelera também a conciliação do relatório XLSX); envio em **partes de 150 linhas**
  com progresso; limite da API para essa chamada passou a 55 s.
- Se uma parte falhar, a mensagem diz qual. **Repetir a importação é seguro**: linhas do mesmo Registro já gravadas
  são ignoradas ("já importado").

## Mapa do ciclo: funcionário sinaliza, conferente aceita
- Lançamentos (funcionário): quadro **Mapa do ciclo** com **Sinalizar mapa finalizado** e a situação
  (aguardando o conferente / revisão pedida / finalizado).
- Funcionários (conferente): *Aguardando aceite* com **Aceitar** e **Recusar**; aviso "N mapa(s) aguardando seu aceite";
  **Concluir mapa** direto e **Retomar** continuam. Dashboard mostra "Aguardando aceite" / "Revisão pedida".

## Conferir Queima × Mapa de Validade (modal refeito)
- **Paginação corrigida:** a lista usava `.table-wrap` e sofria uma 2ª paginação automática (e perdia a rolagem).
  Agora pagina por produto (12 por página) e a seleção é mantida entre páginas, filtros e busca.
- **Um cartão por produto do Queima:** marque o mapa que **fica**; os outros aparecem riscados ("Será arquivado").
  "Não mexer agora" deixa o produto como está. Abas especiais nunca são arquivadas.
- **Em lote:** filtros (com mais de um mapa / um mapa / sem escolha / selecionados), busca, "Selecionar todos de um
  mapa só", "Limpar seleção" e **Aplicar seleção (N)** com confirmação resumida. Envio em lotes de 40
  (`POST /queima/conferir-mapas/lote`), usando a mesma função do banco de antes; falhas ficam selecionadas para repetir.

- **Conferir automaticamente:** um clique marca, em cada produto, o lançamento de mapa **mais recente**
  (mesmo funcionário ou funcionários diferentes) e os mais antigos ficam para arquivar. A confirmação resume tudo;
  **Cancelar** deixa a seleção marcada para revisão. Cada opção mostra a data do lançamento.

## Conferir relatório: agora também .XLS
- **Conferir relatório** e **Primeira importação** aceitam o **.xls** (Excel 97–2003) exportado pelo Procfit, além do .xlsx.
  O tipo é reconhecido pelo conteúdo; as linhas passam pela MESMA interpretação do XLSX (colunas B, H, I, J, L).
- Leitor novo `public/assets/xls-linhas.js`: trata textos divididos entre registros CONTINUE (comuns em relatórios
  grandes), LABEL BIFF5/BIFF8 e resultados de fórmula. Testado com um relatório real de 1.242 itens (70 ms).
- **V97 (correção):** o .xls começa direto no cabeçalho (linha 1), mas a API e o banco exigem dados a partir da linha 4
  (padrão do .xlsx, que tem 2 linhas de título). A numeração do .xls é alinhada à do .xlsx (cabeçalho na linha 3).
  Antes dava "Linha S inválida no relatório" já no 1º lote. Nenhuma regra da conferência mudou.

## Prazo de retirada para produto na Queima
- Produto da seção **NUTRIÇÃO** que está **na Queima** só aparece como **"Retirar"** com **3 dias ou menos**.
  Nas outras seções, estar na Queima não muda o prazo: 15 dias (alimentos/conveniência/nutrição fora da Queima) e 60 dias (demais).
- Antes a informação "está na Queima" não chegava à etiqueta (aparecia "Retirar · 15 dias" em item da Queima).
  Corrigido na etiqueta e no filtro "Situação" do Mapa, no CSV do Mapa e na Visualização.

## Layout
- Menus de ações usam o mesmo componente do "⋯" da Queima e abrem para o lado que cabe na tela.
- Tabela da Queima não sai mais do cartão (11 colunas somando 100%); filtros e títulos sem sobreposição.

## Verificação
- `npm run check`: lint sem erros, 455/455 testes.
- **Não testado** com o Supabase real nem com um ODS real: importe um relatório grande e confira o total no aviso.


## V97
- **Seções por Grupo — Salvar organização:** o contador de grupos ocultos ficava dentro do botão "Gerenciar ocultas e excluídas"; o decorador de ícones reescrevia o botão e apagava o contador, gerando erro de JavaScript a cada mudança de responsável. Resultado: o botão Salvar nunca habilitava. O contador agora fica ao lado do botão.
- **Visualização → Queima (consulta):** lista TODOS os itens da Queima da loja, independente de seção, grupo ou mapa (rota `/visualizacao/queima-consulta`). Sem coluna de mapa de origem. Ações: **Marcar aprovado** (só pendentes; pede Validade e Preço da Gôndola, mesmas regras da tela Queima: só pendente e do mês atual) e **Apagar** (apaga da Queima E do mapa de origem na mesma transação — SQL **045**; qualquer funcionário ativo da loja; bloqueia aba especial, produto/lote/validade divergentes ou mapa ligado a outra Queima; item sem vínculo com o mapa é apagado só da Queima, com aviso). Busca por descrição, EAN, código interno, lote e validade (campo de busca aceita dd/mm/aaaa; também há os filtros de lote e de data). CSV mostra a situação real e o mapa/origem. Filtro **Situação no Queima**: Todas / Aprovados / Pendentes (Pendentes inclui os relançados).
- Relatório .xls: numeração de linhas alinhada ao .xlsx (ver acima).
- **Conferir relatório (Queima) aprova mais:** nova função `conferir_aprovacoes_queima_v97` (SQL **046**). Regra: coluna I = **S** + **mesmo item** (código interno direto ou pelo EAN do catálogo) + **mesma validade** → aprova. Preço não é exigido (se o relatório trouxer e o site não tiver, só preenche o vazio; aprovado sem preço mostra "Preço pendente"). Relançados/excluídos não concorrem (antes viravam "ambíguo"). Vários pendentes iguais: escolhe pelo dia do lançamento, depois quantidade, depois o mais antigo. A n-ésima linha S do mesmo produto + validade só aprova se houver menos de n aprovados — rodar o mesmo relatório de novo não aprova a mais. Sem o SQL 046 a API usa a v80 antiga.
- **SQL a rodar no Supabase:** `supabase/045_apagar_queima_e_mapa_v97.sql` e `supabase/046_conferencia_queima_desempate_v97.sql` (sem ele, o botão Apagar avisa que a função não está instalada; nada é apagado).

## V98
- Prévia do **Conferir relatório** avisa em destaque ("Conferência antiga em uso") quando o SQL 046 não está instalado e a API caiu na função v80 — antes caía em silêncio e os itens iguais apareciam como "ambíguo".
- **Conferir Queima × Mapa → Duplicados no Queima:** ao abrir, o modal procura lançamentos do Queima com o MESMO produto (código interno, código do catálogo pelo EAN ou EAN), LOTE e VALIDADE, entre pendentes e aprovados. Fica o **aprovado** (vários aprovados: o mais atual); sem aprovado, fica o **mais atual**. Botão apaga os demais de uma vez (exclusão lógica só no Queima, com auditoria; mapas não mudam). O servidor recalcula a lista na hora de apagar. Itens sem lote não são considerados duplicados. Rota `/queima/duplicados` (GET/POST). Sem SQL novo.

## V99
- **PIN provisório removido:** sem coluna "PIN inicial" (Funcionários), sem badge "PIN provisório" (Painel Geral), sem
  janela de troca de PIN no login. PIN de 4–5 dígitos continua entrando. A rota `/conta/pin-inicial` saiu da API, e
  cadastro/Redefinir PIN não gravam mais `pin_inicial_pendente`.
- **SQL 047 (opcional):** `supabase/047_remover_pin_inicial_pendente_v99.sql` apaga a coluna `usuarios.pin_inicial_pendente`.
  Rode **somente depois** do deploy da V99 (a V98 ainda lê essa coluna).
- **Limpeza:** ESLint sem nenhum aviso (variáveis e imports sem uso, em telas e testes). 2 `!important` comprovadamente
  inúteis removidos do `app.css`. Nenhuma mudança visual ou de regra.
- `npm run check`: 482/482 testes.
- **Seções por Grupo — "Nada foi salvo. Grupo desconhecido, protegido ou repetido":** a API comparava os grupos
  sem acentos e recusava grupos chamados Default/Serviços/Brinde, mas o banco mostra "ALIMENTÍCIO" e "ALIMENTICIO"
  como dois grupos e só protege as **seções** com esses nomes. Um único cartão assim bloqueava o salvamento de todos.
  Agora a API usa a mesma chave do banco, ignora o mesmo grupo enviado duas vezes com o mesmo responsável e a
  mensagem de erro cita o nome do grupo. Ocultar/Excluir gravam a chave do banco (antes podiam criar um cartão
  duplicado quando o nome tinha espaços duplos). Ocultar/Excluir/Restaurar de Brinde/Default/Serviços seguem vedados. Sem SQL nova.
