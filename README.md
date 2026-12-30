# Registro de Validades

Sistema da loja para mapas de validade por funcionário, Queima, Vencidos, Estoque, catálogo EAN e conferência com o saldo do Procfit.
Versão atual: **V198** (dezembro/2026).

**V198 — Base para a extensão de navegador (Contagem GLP-1).** Ao tocar em "Preencher o Forms" (ou salvar a contagem), o sistema guarda a contagem mais recente no navegador (`localStorage`, chave `rv_glp1_forms`). Isso permite que a extensão **Chrome/Edge** em `extensao-contagem/` preencha o Microsoft Forms com 1 clique, **sem precisar abrir o Console (F12) e colar nada**. Veja `extensao-contagem/README.md` para instalar. Nada muda para quem não usa a extensão.

**V197 — Correção do aviso de 8h.** A notificação de vencimentos estava contando produtos já **retirados/baixados** (registros com `excluido_em` preenchido). Agora a busca filtra só os itens ativos no mapa, então o aviso considera apenas o que está "a retirar" ou já vencido e ainda presente.

**V196 — Ajustes do menu do perfil.** Removida a seta (caret) ao lado do perfil, que ficava destacada demais. O papel do Administrador de loja agora aparece como **Conferente** (no perfil e no diálogo "Meu perfil"), em linha com o nome do painel.

**V195 — Menu do perfil.** Clicar no perfil (no rodapé do menu lateral) agora abre um menu suspenso com **Meu perfil**, **Ir para lançamentos** e **Sair da conta**, em vez de abrir o perfil direto. O diálogo "Meu perfil" foi redesenhado com cabeçalho (avatar, nome e papel) e seções mais claras: "Dados da conta" (nome e matrícula) e "Trocar PIN". O menu funciona também com a barra lateral recolhida.

**V194 — Excluir loja em cascata (Painel Geral).** O Administrador Geral agora pode excluir uma loja e **todos os seus dados** (mapas, lançamentos, funcionários, administradores, histórico, queima, vencidos, transferências). A ação é **irreversível** e exige digitar o número exato da loja para confirmar. Roda uma rotina **transacional** no banco (`excluir_loja_cascata_v193`, migração 085): se qualquer passo falhar, nada é apagado — a operação falha de forma segura, nunca pela metade. Registro de auditoria global é mantido. ⚠️ Teste com uma loja de testes descartável logo após publicar, antes de usar em lojas reais.

**V193 — Perfil clicável e Dashboard progressivo.** O bloco do perfil (acima de "Ir para lançamentos") ficou clicável e abre o diálogo "Meu perfil": trocar o próprio PIN (antes só o Administrador Geral podia), editar o nome e incluir a matrícula. Mudar o nome mantém os mapas vinculados (mesma cascata da rotina de renomear). No Dashboard, a consulta mais pesada (estoque completo) saiu do caminho crítico: o painel aparece assim que os mapas chegam e os números que dependem do estoque (saldo sem mapa, negativos, "Sem informação no mapa") são preenchidos logo depois. O esqueleto de carregamento já aparece imediatamente em todas as telas.

**V192 — Correções de navegação e menu.** O menu recolhido (desktop) parou de reabrir sozinho ao passar o mouse ou receber foco — ao clicar no símbolo para recolher, ele permanece recolhido. Removido o bloco "Loja ativa / Loja 151" do menu (ocupava espaço sem utilidade). E corrigida a **sobreposição ao trocar de aba**: se uma tela ainda estava carregando e o usuário mudava de aba, a resposta atrasada agora é descartada em vez de escrever por cima da tela nova (guarda por rota em Dashboard, Controle de Validade, Mapas, Estoque, Perdas, Funcionários, Transferências, Pendências, Painel Geral, Queima e Vencidos).

**V191 — Correção dos cards de indicador.** Na V190, ao tornar os cartões de indicador clicáveis (botões), o sistema de ícones de ação os transformava em ícones, escondendo os números (Dashboard) e, no Controle de Validade, chegava a quebrar a tela. Os cartões-botão agora usam `data-no-action-icon` e voltam a mostrar título e número normalmente.

**V190 — Fluidez e design (celular e PC).** Melhorias de interface sem mudar regras de negócio: telas pesadas abrem com _skeleton_ animado no lugar do texto "Consultando servidor…"; no celular, as tabelas viram cartões (um por item, com rótulos); os cartões de indicador (Dashboard, Controle de Validade e Visualização) passam a ser clicáveis e abrem a lista já filtrada; no computador, o menu recolhido mostra os nomes ao passar o mouse e os botões ganharam `aria-label`; no celular, cada barra de filtros vira um acordeão "Filtros (n)"; o pedido de notificações passou de janela bloqueante para um banner discreto; o aviso (toast) vai para o topo no celular para não cobrir campos; a barra de salvar do lançamento e as ações em lote ficam fixas no rodapé; foco de teclado sempre visível e contraste um pouco maior. **Produtos EAN** passou a paginar no servidor (botões Anterior/Próxima, 50 por página) em vez de limitar a 200 resultados. Controle de Validade e Queima continuam carregando tudo de propósito, porque dependem dos totais, da exportação completa e do "selecionar todos filtrados". Sem alterações de banco.

**V189 — Reversão da Estação de impressão.** As funcionalidades da Estação de impressão e da Fila de impressão (V186–V188) foram removidas por não terem atendido ao fluxo esperado. A tela "Imprimir Retirada" volta a funcionar como antes (impressão direto pelo navegador, sem o botão "Enviar para o PC"). A migração `084` remove a fila e o bucket criados em `082`/`083`.

**V185 — Saídas automáticas do mapa (Retiradas e Estoque zerado).**

- Retiradas: ao finalizar um romaneio e gerar o TXT, cada item com lote e validade abate a quantidade no mapa de validade, casando por EAN + lote + validade (vencido ou não). A linha que zera sai do mapa como retirada; a baixa é feita uma única vez por conferência.
- Atualizar Estoque: produto que fica com saldo zerado na importação do Procfit sai de todos os mapas e vai para a tela "Itens tirados do mapa" (menu Operação), onde o Administrador de Loja confere e então devolve ao mapa ou apaga do sistema. Migração `081` adiciona `motivo_exclusao` ao mapa e `mapa_baixado_em` à conferência.

**V184 — Aviso de 8h: só retirar e vencidos.**

- O aviso push de 8 horas passa a contar apenas produtos que devem ser retirados (prazo de retirada da loja: 15 dias em seções sensíveis, 60 dias nas demais) ou já vencidos. Os produtos "A vencer" (acima do prazo de retirada) não entram mais na contagem, e a mensagem foi ajustada.

**V183 — Contagem GLP-1: preencher o Forms automaticamente.**

- Botão "Preencher o Forms" na contagem gera um texto (com as respostas do dia) para colar no Console do navegador na página do Microsoft Forms. O preenchedor (`public/assets/forms-glp1-console.js`) marca divergência (Sim/Não) e escolhe físico/Procfit nas listas, casando cada pergunta pelo código do produto, e não envia o formulário.

**V182 — Contagem GLP-1 sem paginação.**

- A lista de itens da contagem mostra todos de uma vez, numa só página (sem o seletor "Itens por página").

**V181 — Contagem GLP-1: organizar a ordem dos itens.**

- Botão **Organizar ordem** (admin) para colocar os produtos na sequência da contagem, arrastando ou pelas setas ▲ ▼. A ordem fica salva e vale para todos que contam na loja (SQL 080).
- A lista continua numa tela só, sem paginação.

**V180 — Atualizar Estoque: importação em janela, progresso e produtos que faltavam.**

- Colar do Procfit e importar por arquivo ficam agora num botão **Importar do Procfit**, que abre uma janela — a tela deixa de ficar ocupada.
- Durante a gravação a tela escurece e aparece um anel de **0% a 100%** no centro. O envio passou a ser em paralelo (mais rápido).
- Produto cujo EAN não batia com o do Código Interno deixava de entrar; agora entra: se o EAN é novo, é **cadastrado**; se já existe, o **Código Interno é atualizado**. O mesmo Código Interno pode ter mais de um EAN.

**V179 — Atualizar Estoque: colar do Procfit e estoque negativo.**

- A aba Saldo Procfit passou a se chamar **Atualizar Estoque** e aceita o texto copiado do Procfit (CTRL + C / CTRL + V), com ou sem cabeçalho, com prévia antes de gravar. ODS/CSV continua.
- Estoque negativo é gravado e avisado no topo da tela e no Dashboard, com filtro e CSV. Produto inativo com saldo zero só entra se o site já o conhece.

**V178 — Contagem GLP-1: digitação guardada e estoque do dia.**

- O que é digitado fica guardado no aparelho (por loja, pessoa e dia) até salvar, mesmo atualizando a tela.
- **Atualizar com o estoque**: a contagem já salva passa a usar o último saldo importado naquele dia; o físico não muda. Vale também para dias anteriores (SQL 079).

**V177 — Painel inteiro sem recarregar a lista depois de cada alteração.**

- Mapa de Validade, Estoque, Funcionários, Perdas, Transferências, Controle de Validade, Pendências, Produtos EAN, Queima, Sinalizados e Administradores: salvar, editar, transferir ou excluir atualiza só os itens mexidos, com filtros, página e rolagem no lugar.
- Editar mapa, Perdas e Transferências passou a devolver o registro salvo (com a descrição do catálogo) para a tela usar.
- Queima, **Conferir relatório**: a coluna Data decide. A data mais atual é aprovada; datas antigas não são aprovadas e recebem a marca **Verificar Cestão**, visível só no Painel (selo, filtro e ação "Cestão verificado"). SQL 078.
- Continuam buscando de novo: importações de planilha, o botão **Atualizar** e as telas compartilhadas de Retiradas.

**V176 — Queima: limpeza automática, busca por nome e lançamento sem recarregar.**

- **Exclusão automática** (SQL `supabase/077_queima_limpeza_automatica_v176.sql`; roda ao instalar e quando alguém abre a Queima, no máximo uma vez por hora): registro com 2 meses sem preço nem validade da gôndola; e registro importado quando há outro aprovado, não importado, com o mesmo código e validade. Tudo fica na auditoria (`limpeza_automatica_queima`).
- **Recuperar:** o excluído por 2 meses aparece no **Item do Cestão** e volta para a Queima ao salvar preço e validade da gôndola.
- **Item do Cestão** também na Visualização, e busca pelo nome: mostra o registro mais recente de cada produto.
- Preço da gôndola com vírgula automática (1290 vira 12,90). Alterar um item atualiza só a linha dele, sem buscar a lista de novo.
- Visualização, Queima da loja: o funcionário escolhe entre a loja toda e **Só o meu Queima**.

**V175 — Gôndola manual e Item do Cestão.** O relatório da Queima traz só a validade do **produto**. Preço e validade da **gôndola** são digitados à mão: no Painel (Queima, menu do item) e pelo funcionário (Visualização, Queima da loja, botão **Gôndola**).

- **Item do Cestão** (Painel, Queima): lê o produto pela câmera, leitor ou digitação e pede validade e preço da gôndola. O produto precisa estar na Queima da loja.
- Todo item com preço e validade da gôndola fica com `cestao = true`, calculado pelo banco. Há etiqueta e filtro "Cestão" na lista.
- A SQL `supabase/076_gondola_manual_cestao_v175.sql` apaga, uma única vez, os preços e validades da gôndola já gravados. A cópia fica em `manutencao.queima_gondola_antes_v175`.

**V174 — Lista do Mapa de Validade.** Saiu o texto "Queima bloqueada": o botão **Lançar na Queima** fica desabilitado quando a regra impede (menos de 7 dias, Fórmula Especial ou aba especial), com o motivo na dica. Colunas ajustadas para as etiquetas não invadirem a coluna vizinha.

**V173 — Filtro do Mapa de Validade.** "Retirar / vencido" virou duas opções: **Retirar** (no prazo de retirada, ainda não venceu) e **Vencido** (já passou da data).

**V172 — Retiradas sem Conector e aba Imprimir Retirada.** O Conector Procfit e as automações dele saíram do sistema (programa do PC, rotas da API, telas Conferência e Conector, cópia para o Conector no Mapa).

- **Retiradas:** importar a planilha com os produtos, bipar (código, lote e validade), finalizar e baixar o TXT (`EAN/Produto`, `Lote`, `Validade`, `Qtd`; mesmo formato do TXT da Queima). Planilha só com os números dos romaneios é recusada.
- **Imprimir Retirada:** romaneios (romaneio, destino, volumes) e malotes (cor, lacre, destino) digitados à mão, em folhas separadas. Os malotes saem com as 2 vias numa folha só, para destacar.
- **Contagem GLP-1:** o saldo vem da planilha importada em Atualizar Estoque.
- **Queima, Conferir relatório:** corrigido o erro ao aprovar os existentes quando havia item sem preço. A SQL `supabase/075_queima_aprovar_sem_preco_v172.sql` permite aprová-los com "Preço pendente"; sem ela, só os itens com preço são aprovados.
- As tabelas antigas do Conector no banco não foram apagadas.

As notas abaixo, até a V100, contam o histórico: o que citam do Conector e da Conferência de Transferência não existe mais.

**V166 — Conferências simultâneas.** Várias pessoas, cada uma no seu login, conferem ao mesmo tempo na Conferência de Transferência e nos Romaneios. Cada uma abre a sua; o botão **Minimizar** guarda a conferência numa lista e mostra Nova conferência; **Abrir** (ou a aba do romaneio) volta a ela. Os bipes de todas ficam no site e o programa do PC lança no Procfit uma conferência de cada vez, na ordem (termina a que está aberta no Procfit antes de abrir a próxima). Requer a SQL `supabase/073_conferencias_simultaneas_v166.sql` (a trava passa a ser só o mesmo romaneio em duas conferências). **Gerente:** no Painel vê só as abas Conferência e Retiradas (e usa as duas por inteiro). **Editar conferência:** na ocorrência da Conferência de Transferência, o botão Editar conferência faz o PC abrir a conferência gravada pelo Registro e apertar o lápis; bipa-se o que faltou e Finalizar grava de novo (na aba especial entra só o que faltou). Cancelar a edição volta para a ocorrência (X no Procfit). Precisa do Conector 9.7. **Retiradas em segundo plano:** depois de Finalizar, o romaneio vai para "Finalizando em segundo plano" e a tela fica livre para o próximo, como na Conferência.
- **V165 (etiqueta de Lote e Validade):** na Conferência de Transferência, se o romaneio já teve etiqueta L bipada, o EAN bipado depois abre um modal com Lote e Validade (MM/AAAA). Cancelar = o item não é enviado. O botão **Imprimir Etiqueta LV** abre o mesmo modal pedindo também o EAN. O **Conector v9.5** abre "Etiquetas de Lote Validade" (Funções → "5) Etiquetas"), faz Ctrl+I, informa a loja (Centro de Estoque), o EAN, o lote, a validade e a quantidade 1, grava (Ctrl+G), abre a etiqueta pelo Registro, a impressora com lupa e a impressora ao lado do raio (BALCAO). O site mostra o modal **Confirmar impressão**. Confirmado, imprime, lê o Codigo LV e lança a etiqueta L na F1-Coleta. Precisa da **SQL 072**.
- **V164 (etiqueta L e leitor no campo):** na Conferência de Transferência, a etiqueta L lançada passa a contar no produto (ex.: 1/1). O **Conector v9.4** lê na F1-Coleta (coluna Codigo LV) de qual produto é a etiqueta e manda o código interno ao site; a mesma etiqueta bipada de novo já entra com o produto. O leitor no campo de digitação não perde mais o ENTER nem duplica: o código sai do campo na hora e vai numa fila, um por vez. O Conector v9.4 também solta a linha pendente da F1-Coleta (ESC na grade) depois de um código recusado e põe o cursor no Estoque Recebimento sem depender do clique, para trocar de Recebimento no Procfit oculto.
- **V163 (cadastro de produto pelo Procfit):** EAN bipado (Romaneio ou Conferência de Transferência) que não está no cadastro do site entra numa fila. O **Conector v9.3** abre no Procfit o Cadastro de Produtos (Completo) pela aba Funções ("Produtos."), digita o EAN no campo "Registro..." e lê Produto (código interno), Descrição, Seção e Grupo. O site cadastra o produto e completa os itens já bipados. Isso acontece com o PC livre ou com a conferência parada esperando bipe. Precisa da **SQL 071**. A tabela de Transferências ficou sem a coluna Destino.
- **V162:** a tela de bipagem do romaneio voltou a ser como era antes da V161 (o redesenho de acessibilidade foi desfeito). O Invalidar romaneio continua. O **Conector v9.2** só mostra a janelinha dos bipes na frente da tela se você ligar: opção "Mostrar a janela de bipagem na frente durante a conferência" na janela do Conector, ou no menu do ícone perto do relógio. Ela vem desligada.
- **V161 (Invalidar romaneio e bipagem acessível):** nos **Romaneios pendentes**, o botão **Invalidar** pede por escrito o que aconteceu (obrigatório) e tira o romaneio dos pendentes. Ele fica no quadro **Romaneios invalidados** (romaneio, observação, data e quem invalidou), de onde sai por **Enviar por e-mail** (abre o app de e-mail com o texto pronto e lembra o endereço no aparelho), **Copiar texto** ou **Baixar planilha** (CSV). Depois é só **Apagar** um a um ou **Apagar todos**. Sem SQL nova: fica `cancelada` com a mensagem `INVALIDADO:{obs,por,em}`. Não aparece no Histórico, não sai com o "Limpar" e, enquanto estiver na lista, a importação não o traz de volta aos pendentes. A tela de bipagem ficou mais fácil de usar no celular:
  - botão grande "Ler código pela câmera" e campo de código maior;
  - quantidade bipada em destaque, com área de toque de 48 px;
  - Bipagem rápida como chave liga/desliga;
  - produto lido anunciado ao leitor de tela e foco bem visível.
- **V160 (itens dos pendentes sem lista):** romaneio pendente importado só pelo número (sem produtos) tem os itens buscados pelo **Conector v9.1** na Transferência do Procfit, sozinho, sempre que o PC está livre (é a ação de menor prioridade). Se uma conferência, nota, impressão, alteração ou cancelamento entrar na frente no site, o Conector para a leitura no meio (pergunta ao site a cada 3 s, rota `GET /agente/romaneios/tem-acao`) e volta ao romaneio depois. A lista vai por `POST /agente/romaneios/itens-pendente` e só é gravada se o romaneio ainda estiver pendente e sem lista. Erro na leitura fica na mensagem do pendente ("Sem lista · o PC não leu no Procfit") e o PC tenta de novo em 30 minutos. Não precisa de SQL nova.
- **V129 (Retiradas, documentos e fila offline):** aba **Retiradas** lista os Depósitos de Faturamento com a situação da **NF-e**: o Conector v8.20 lê o Motivo no Procfit ~1 min depois de gravar a nota (ou em **Verificar de novo**). Só "104-Lote processado" libera; outro Motivo deixa o Depósito em **StandBy** (nota não gerada), sem retirada nem documentos. Marque os Depósitos (ou **Marcar todos**): **Imprimir retirada** monta um formulário só com os romaneios de todos, e qualquer conferente da loja pode imprimir. **Imprimir documentos** (de um Depósito ou dos marcados) abre a escolha da impressora do PC: o Conector tira de cada romaneio o Romaneio Inverso (PDF) e a NF-e (C:\pbs), confere o Motivo, o Depósito e o número do romaneio em cada PDF, junta na ordem Romaneio Inverso 1 › NF-e 1 › Romaneio Inverso 2 › NF-e 2… e manda de uma vez para a impressora; fecha as abas que o Procfit abre no Chrome. **Apagar** (com confirmação) tira do site o Depósito e os romaneios dele, sem mexer no Procfit. **Fila offline:** **Pausar o Conector** deixa o PC livre e o site guarda tudo; **Enviar fila ao Conector** faz tudo em ordem. Alterar romaneio passou a gravar (Ctrl+G) e reler o Diverg. pela lupa. Precisa da **SQL 058**.
- **V128:** romaneio com **Diverg.** ganhou o botão **Editar** no Histórico: ele volta para a conferência e o Conector v8.18 abre no Procfit a conferência que já existe (lupa amarela/Ctrl+L → filtro "Estoque Transferência (Romaneio)" da Consulta → número do romaneio → ENTER → dois cliques na linha → lápis amarelo → 6 TABs) em vez de criar uma nova. Daí é igual a uma conferência nova: bipar o que faltou e Finalizar (lê o Diverg. e grava com Ctrl+G). Item **a mais** (Conferido maior que o Esperado no Diverg., ou acima da lista importada) fica marcado "A mais" e tem o botão **Apagar**: o Conector lê o Diverg., seleciona a linha na aba F2, aperta o "-" da barra da aba F2 (perto do + vermelho), confirma o OK e confere no Diverg. se saiu a quantidade certa; depois é só bipar de novo. Cancelar a correção devolve o romaneio para "Com divergência" (o Conector aperta o X). Precisa da **SQL 057**.
- **V128 (alterar romaneio):** Diverg. de item sem estoque ou com quantidade errada: no Histórico, **Alterar romaneio** lista os produtos com diferença (a sugestão é a quantidade conferida; 0 = tirar do romaneio). O Conector v8.19 abre a **Transferencia de Produtos entre Estoque**, Registro... = romaneio, lápis, acha cada produto lendo a grade com o OCR do Windows (desce com PageDown em romaneio grande), exclui com o "-" (OK, Sim) ou troca a Quantidade, e lê a grade de novo para conferir. **Não grava**: a pessoa confere, grava com o ✓ no Procfit e toca **Já gravei**. Precisa da **SQL 057**.
- **V127:** (1) a folha da Retirada de Loja mantém o quadro do carimbo, mas sem o texto "Carimbo Loja"; na aba Retiradas o botão "Imprimir retirada" ficou alinhado e compacto, e a situação mostra "Lançada" com a dica "finalize no Procfit" embaixo. (2) TXT da Queima e cópia para o Conector: o mesmo produto (Código Interno, ou EAN + descrição quando não há código) com o mesmo lote e a mesma validade entra uma vez só; com lote ou validade diferente, entra. EANs diferentes do mesmo Código Interno contam como o mesmo produto. A mensagem mostra quantos duplicados ficaram de fora (a lista vai para o console). (3) Produtos EAN: coluna "Outros EANs do código", botão "+ EAN" para cadastrar outro EAN no mesmo código, aviso no cadastro quando o código já tem EANs, e busca por código com ou sem zeros à esquerda. (4) Fórmula Especial marcada em um EAN passa a bloquear todos os EANs do mesmo Código Interno no TXT e na cópia. (5) Limpeza de duplicados já lançados no Queima (Conferência): sem Código Interno, o EAN é comparado sem zeros à esquerda. (6) Códigos com vários EANs já cadastrados: botão "Códigos com vários EANs" em Produtos EAN (precisa da **SQL 056**); a conferência com o estoque usa o saldo importado em outro EAN do mesmo código (quando há um único saldo para o código) e as Divergências de saldo juntam os EANs do mesmo código numa linha.
- **V126:** a folha impressa da Retirada de Loja não mostra mais o Depósito Faturamento (ele continua na aba Retiradas do site).
- **V125:** a Retirada de Loja preenche a folha com 32 linhas (romaneios + linhas em branco) até as assinaturas; a coluna passou a se chamar só "Produto".
- **V124:** a Retirada de Loja ocupa a folha inteira (assinaturas no pé da página) e o campo "Retirado por" ficou largo para caber um nome. O estilo da impressão vai junto com o formulário, então um app.css antigo no cache do navegador não muda mais a folha.
- **V123:** a Retirada de Loja imprime uma via por folha A4 (cerca de 40 romaneios por folha; mais que isso, a via continua na folha seguinte), com total e assinaturas no pé da página.
- **V122:** Romaneios ganhou a aba **Retiradas**: o formulário "Retirada de Loja" de cada nota (logo, data, loja, Depósito Faturamento, romaneios com destino e volumes, total e assinaturas; 2 vias por folha, ou uma folha por via com mais de 14 romaneios), impresso pelo navegador e só por quem gerou a nota. O Conector v8.16 lê o Depósito Faturamento e a Empresa Destino, marca "Processar S/N" e grava a nota com Ctrl+G (a nota já fica Concluída). Corrige o erro 413 da aba Romaneios com 10 notas ou mais. Inclui a SQL 055.
- **V121:** o botão "Mostrar conferidos" mostra o ícone de olho (estava com ⋯). Aviso das 8h: aparelho cuja inscrição no OneSignal não tem mais destinatário é desativado (volta quando a pessoa reativar as notificações) e não faz mais o Action falhar.
- **V120:** o botão "Mostrar conferidos (N)" da Lista importada aparece sempre; fica desabilitado (apagado) enquanto nenhum produto foi conferido.
- **V118:** fila de romaneios. Com uma conferência em andamento, "Conferir"/"Iniciar" coloca o próximo romaneio **na fila**: o celular já bipa os itens dele (e pode pedir a finalização), e o programa do PC o abre sozinho quando a conferência atual termina. Dois logins iniciando ao mesmo tempo não são mais recusados. Bipes em rajada não falham mais ("duplicate seq"). Item com erro pode ser **excluído** para bipar de novo. Na conferência, a Lista importada esconde os produtos já bipados (botão "Mostrar conferidos"). Inclui a SQL 054.
- **V117:** login do Procfit pelo site. Quando o Conector v8.13 abre o Procfit e cai na tela de login, a aba Romaneios mostra o quadro "O Procfit pediu login" (usuário e senha). A senha fica cifrada (AES-256-GCM) no máximo 3 minutos e é apagada assim que o programa do PC a busca. Inclui a SQL 053. O conector também abre sozinho, pela aba Funções, a "Conferencia de Rom. Transf (Checkout)" e a "Geracao de Notas" que faltarem.
- **V112:** em Romaneios, "Ver itens" (Pendentes e Histórico) abre um modal na tela em vez de um quadro embaixo da tabela.
- **V111:** Romaneios corrigido no celular (Volumes e Conferir cabem na tela, marca de validade ao lado do número) e ícones próprios para os botões que mostravam ⋯ (Ver itens, Conferir, Gerar nota, Matrícula, Descartar, Aplicar etc.).
- **V110:** os romaneios pendentes com produto com validade levam a marca ⏰ Validade (com a data mais próxima) e aparecem no topo da lista. Conector v8.5: abre junto com o Windows e fica no ícone perto do relógio.
- **V109:** a aba Romaneios mostra os pendentes numa tabela igual à do Histórico. As duas tabelas têm paginação própria, que não volta para a página 1 quando a tela se atualiza. A aba Sinalizados volta a mostrar a descrição dos itens.
- **V108:** botão **Gerar nota** no Histórico da aba Romaneios. Só romaneios Finalizados entram. O programa do PC (v8.4) lança esses romaneios na tela Geração de Notas do Faturamento do Depósito, e a nota é finalizada à mão. Inclui a SQL 051.
- **V107:** novo layout da aba Romaneios. Os pendentes viram cartões com o campo Volumes largo, e os formulários e o histórico foram reorganizados. Não tem SQL nova.
- **V106:** a aba Romaneios importa planilhas (.xls ou .ods) de romaneios como **Pendentes**. Ao bipar, o site só lança se o código interno do EAN estiver na lista do romaneio. Inclui a SQL 050.
- **V105:** a aba Romaneios ganhou o filtro Cancelados, o botão Limpar cancelados e o "Ver itens" em cada romaneio da lista.
- **V104:** os botões Finalizar, Retomar e Cancelar da aba Romaneios mostram "Enviando…" e deixam o erro escrito na tela. Inclui a SQL 049, que tira a exigência de validade no item F2.
- **V103:** o programa do PC recebe `ativa` em `/agente/romaneios/proximo`, para liberar o bloqueio do PC quando não houver conferência em andamento.
- **V102** corrige a aba Romaneios, que aparecia vazia porque `/api/romaneios` respondia 500.
- **V101** tira o campo Validade da aba Romaneios, porque o Procfit completa a validade pelo lote.

```
GitHub Pages (/docs)  ──redireciona──>  Vercel: public/ (site/PWA) + api/ (API)
                                                    └──> Supabase: Postgres + RLS
```

## Novidade da V100

Aba **Romaneios** no Painel Conferente: conferência de romaneio pelo celular, ao vivo. O programa do PC lança no Procfit
(Rom. Transf. Checkout), lê o Diverg. e finaliza com Ctrl+G; o romaneio fica **Finalizado** ou com selo **Diverg.**
**Requer a SQL 048.** Guia: [ATUALIZAR-V100.md](documentacao/historico/ATUALIZAR-V100.md).

## V99

Removida a verificação de **PIN provisório**: sem coluna "PIN inicial" na aba Funcionários, sem badge
"PIN provisório" no Painel Geral e sem aviso/troca obrigatória de PIN no login (PIN de 4–5 dígitos continua entrando).
A rota `/conta/pin-inicial` saiu da API. **Seções por Grupo** volta a salvar (o erro "Grupo desconhecido, protegido ou
repetido" vinha de grupos com/sem acento e de grupos chamados Default/Serviços). Limpeza: ESLint sem nenhum aviso. **SQL 047 opcional, só depois do deploy.**
Guia: [ATUALIZAR-V96.md](documentacao/historico/ATUALIZAR-V96.md) (V96 a V99).

## V96 a V98

Importação de Queima sem "tempo excedido", sinalização do mapa pelo funcionário, Conferir relatório com .XLS,
Queima (consulta) na Visualização e duplicados no Queima. Guia: [ATUALIZAR-V96.md](documentacao/historico/ATUALIZAR-V96.md).

## V95

Revisão de design sem mudar funções: ações agrupadas em **Mais ações ▾** e **⋯**, "Retirar · N dias" no lugar de "Vencido"
para o que ainda não venceu, Queima com situações por extenso, menu lateral agrupado, letras maiores e Lançamentos
no celular com o botão Registrar fixo. Sem SQL nova. Guia: [ATUALIZAR-V95.md](documentacao/historico/ATUALIZAR-V95.md).

## V94

A finalização do mapa do ciclo (20 → 19) passou para o **conferente**: botões **Concluir mapa** / **Retomar mapa**
nas ações da aba **Funcionários**, com a coluna *Mapa do ciclo*. Saiu da página de Lançamentos do funcionário.
**Requer a SQL 042.** Guia: [ATUALIZAR-V94.md](documentacao/historico/ATUALIZAR-V94.md).

## V93

Login mais seguro (limite por rede, sem revelar se o usuário existe, troca obrigatória de PIN de 4–5 dígitos),
uma consulta a menos em toda chamada da API, código dividido em módulos (`api/_lib/`, `public/assets/telas/`),
versão/cache automatizados e testes que não quebram com a data. **Requer a SQL 041.**
Guia: [ATUALIZAR-V93.md](documentacao/historico/ATUALIZAR-V93.md).

## V92

Os botões XLS da Conferência e do Mapa foram trocados por **Gerar TXT Procfit**, no formato aceito pela
*Importação de dados de outra fonte* do Procfit (partes de até 80 itens ou **Arquivo único**). Fórmulas Especiais e as
abas Termolábil, Psicotrópicos e Antibióticos nunca entram no arquivo. Passo a passo da importação:
[ATUALIZAR-V92.md](documentacao/historico/ATUALIZAR-V92.md).

## Pastas

| Pasta | Conteúdo |
|---|---|
| `public/` | Site/PWA publicado pelo Vercel (`index.html`, `lancamentos.html`, `visualizacao.html`, `assets/`, `sw.js`) |
| `public/assets/telas/` | Telas separadas do `app.js` (recebem as dependências por parâmetro) |
| `api/` | API do Vercel (`index.js` = rotas). Usa a chave secreta do Supabase **somente no servidor** |
| `api/_lib/` | Banco (`supabase.js`), validações (`regras.js`), login/sessão/permissões (`acesso.js`) |
| `supabase/` | Migrações SQL em ordem numérica (001 a 075; a 035 nunca existiu) |
| `scripts/` | Importações e conversões em Python (ODS, SQLite, controle de vencidos) |
| `tests/` | Testes (`node --test` e `unittest` do Python) |
| `.github/workflows/` | Validação, migrações, notificações das 8h, grupos de produtos e controle de vencidos |
| `docs/` | Página de redirecionamento do GitHub Pages (`docs/config.js` aponta para o Vercel) |
| `documentacao/` | Guias de configuração e operação |
| `documentacao/historico/` | Guias de cada versão (`ATUALIZAR-V*`), correções antigas e o README anterior |
| `atualizacao-produtos.ods` | **Fica na raiz**: o workflow *atualizar-grupos-produtos* procura o arquivo aqui |

## Publicar uma versão

1. SQL nova: crie `supabase/NNN_descricao.sql` com o próximo número. Ao chegar à `main`, o workflow *Supabase - aplicar SQL nova*
   aplica sozinho as que faltam (segredo `SUPABASE_DB_URL`). Não edite uma SQL já aplicada: crie outra. O Vercel publica em paralelo,
   então o site precisa funcionar também antes de a SQL rodar. Para só ver o que falta: Actions → Run workflow.
2. Ao alterar `public/`, rode **`npm run versao -- NN descricao`** (ex.: `npm run versao -- 94 nova tela`).
   Ele atualiza o `?v=` nos três HTML, o nome do cache e a lista de pré-cache do `public/sw.js`, gerada pelos
   imports (nenhum módulo fica fora do modo offline). O `npm run check` falha se algo estiver inconsistente.
3. Rode `npm run check` e faça o push. O GitHub Actions repete a verificação, e o Vercel publica `public/` e `api/`.
4. Feche e reabra o app no celular para receber o cache novo.

## Testar localmente

Requer **Node.js 20+** e Python 3. Na primeira vez, `npm ci` (instala o ESLint, só para desenvolvimento).

```
npm run check      # sintaxe + ESLint (erros reais) + versão/cache + testes
npm run lint       # só o ESLint
npm run versao     # só confere versão e pré-cache
python -m unittest discover -s tests -p "testar*.py"
```

## Guias

- Configuração do Vercel e do Actions: [CONFIGURACAO-ACTIONS-VERCEL.md](documentacao/CONFIGURACAO-ACTIONS-VERCEL.md)
- Repositório único e GitHub Pages: [PUBLICACAO-REPOSITORIO-UNICO.md](documentacao/PUBLICACAO-REPOSITORIO-UNICO.md)
- Actions que não aparecem ou não iniciam: [RECUPERAR-GITHUB-ACTIONS.md](documentacao/RECUPERAR-GITHUB-ACTIONS.md)
- Vercel e redirecionamento: [VERCEL_E_REDIRECIONAMENTO.md](documentacao/VERCEL_E_REDIRECIONAMENTO.md)
- OneSignal e notificações das 8h: [INSTALAR-ONESIGNAL-8H-ACTIONS.md](documentacao/INSTALAR-ONESIGNAL-8H-ACTIONS.md)
- Importação inicial de dados: [IMPORTACAO.md](documentacao/IMPORTACAO.md)
- Scanner de EAN pela câmera: [SCANNER-CAMERA-E-INTERFACE.md](documentacao/SCANNER-CAMERA-E-INTERFACE.md)
- Status e lacunas da migração: [STATUS_E_LACUNAS.md](documentacao/STATUS_E_LACUNAS.md)
- Histórico de todas as versões: [documentacao/historico/](documentacao/historico/)

## Segurança

- `SUPABASE_SECRET_KEY` fica só nas variáveis do Vercel e do Actions. Nunca em `public/`, no GitHub ou em conversas.
- PINs com scrypt; sessões guardadas apenas como hash SHA-256; bloqueio de 15 minutos após 5 PINs errados.
- Limite por rede: 20 falhas em 15 minutos bloqueiam a rede por 15 minutos (guarda só o hash do IP; SQL 041).
- Respostas de login não revelam se um nome existe.
- `private_data/` (dados e PINs gerados) nunca é versionado.

## Pendências conhecidas

- **CSS:** há 301 `!important` (V99). Análise da cascata na V99: só 2 eram removíveis sem mudar nada (e saíram);
  140 disputam com outro `!important`, 47 vencem estilos inline do JS e 114 perderiam para outra regra sem ele.
  O restante só pode sair tela a tela, com comparação visual (antes/depois) de cada tela.
- **Núcleo do `app.js`** (sessão, rotas, Dashboard, envio de lançamento) continua junto: usa variáveis que mudam
  durante o uso e não pode ser separado da mesma forma automática que as telas.
