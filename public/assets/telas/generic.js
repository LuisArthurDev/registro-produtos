/* Tela "generic" — separada de app.js na V93, com o código da tela INALTERADO.
 * As dependências chegam do app.js por parâmetro (mesmo padrão de organizacao-secoes.js e visualizacao.js).
 * Lista gerada por análise de escopo: só constantes e funções do app.js, nunca variáveis mutáveis. */
import { abrirGondola, abrirItemCestao, lerPreco, noCestao, precoParaCampo, verificarCestao } from '../gondola.js';
export function telaGeneric(ctx, ...args) {
  const { $, H, abrirAtribuicaoPorSecao, abrirScannerEAN, confirmDialog, dataBR, dtBR, executarQueimaEmLotes, exportCsv, header, lerArquivoQueimaOds, lerRelatorioQueimaXlsx, limiteMinimoQueima, mesBrasil, newId, nowBrISO, pill, prazoInsuficienteParaQueima, printableTable, renderRoute, request, solicitarAprovacaoQueima, staffList, state, table, toast, urlWithLoja } = ctx;
async function generic(pathname,title){
 const rotaAlvo=state.route;
 const d=await request(urlWithLoja('/'+pathname)),rows=d.registros||[];
 if(pathname==='queima'){try{await staffList();}catch(error){console.warn('Nomes dos responsáveis indisponíveis:',error.message);}}
 if(state.route!==rotaAlvo)return;   // trocou de aba enquanto carregava
 const isQueima=pathname==='queima',isVenc=pathname==='vencidos',isAudit=pathname==='auditoria',isSinal=pathname==='sinalizacoes',isTrans=pathname==='transferencias';
 // Responsável da Queima: registro importado atribuído prevalece sobre o mapa de origem.
 // Inclui funcionários ativos (mesmo sem itens) e nomes históricos presentes na Queima.
 const responsavelQueima=(r)=>{
  if(r.aprovado_via_importacao===true&&r.sem_responsavel_importacao===true&&!r.responsavel_importacao_id)return '';
  if(r.responsavel_importacao_id){
   const funcionario=state.staff.find(u=>String(u.id)===String(r.responsavel_importacao_id));
   return funcionario?.nome||'';
  }
  const nome=String(r.origem_mapa||'').trim();
  return nome&&!['Estoque','Termolabil','Psicotropicos','Antibioticos','Transferencias'].includes(nome)?nome:'';
 };
 const nomesResponsaveisQueima=isQueima?[...new Set([
  ...state.staff.filter(u=>u.perfil==='funcionario'&&u.ativo===true).map(u=>u.nome),
  ...rows.map(responsavelQueima)
 ].map(x=>String(x||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR')):[];

 let filtered=[],page=0;
 $('#content').innerHTML=header(title,isVenc?'Ocorrências registradas, independentes do filtro mensal do mapa.':'Histórico e operações por loja.',
 (isQueima?'<button class="primary" id="queima-import-open" type="button">Importar Queima ODS</button><button class="btn-outline" id="queima-cestao-open" type="button" data-acao-principal data-icon-keep-label title="Ler o produto e informar validade e preço da gôndola">Item do Cestão</button><button class="btn-outline" id="queima-conferir-mapas" type="button" data-acao-principal data-icon-keep-label title="Conferir duplicidades entre Queima e Mapa de Validade">Conferir Queima × Mapas</button><button class="btn-outline" id="queima-recuperar-antigo" type="button" data-icon-keep-label title="Revisar lançamentos retirados na conferência antiga">Recuperar mapas antigos</button><button class="btn-outline" id="queima-relatorio-primeira-open" type="button" data-icon-keep-label>Primeira importação (XLS/XLSX)</button><button class="btn-outline" id="queima-relatorio-open" type="button" data-acao-principal data-icon-keep-label>Conferir relatório (XLS/XLSX)</button><button class="btn-outline" id="queima-sug-open" type="button" data-icon-keep-label>Sugestões sem responsável</button>':'')+'<button class="btn-outline" id="gen-print" type="button">Imprimir</button><button class="btn-outline" id="gen-export" type="button">Exportar CSV</button>')+
 `<section class="card card-pad"><div class="filter-row"><input id="gen-search" class="wide" placeholder="Buscar produto, EAN, lote, usuário ou evento"><select id="gen-status"><option value="">Todas as situações</option>
 ${isQueima?'<option value="pendente">Pendente</option><option value="aprovado">Aprovado</option><option value="relancado">Relançado</option>':isSinal?'<option value="aberto">Em aberto</option><option value="resolvido">Resolvido</option><option value="negado">Negado</option>':''}</select>${isQueima?'<label class="queima-import-filter">Aprovação por importação <select id="gen-import-filter" aria-label="Filtrar aprovação via importação"><option value="">Todos os registros</option><option value="todos_importados">Todos aprovados via importação</option><option value="pendentes">Aprovados via importação · a verificar</option><option value="verificados">Importados já verificados</option></select></label><label>Responsável <select id="gen-owner-filter" aria-label="Filtrar responsável da Queima importada"><option value="">Todos</option><option value="sem">Sem responsável</option><option value="com">Com responsável</option><optgroup label="Funcionários">'+nomesResponsaveisQueima.map(nome=>'<option value="func:'+H(nome)+'">'+H(nome)+'</option>').join('')+'</optgroup></select></label><label>Cestão <select id="gen-cestao-filter" aria-label="Filtrar itens do cestão"><option value="">Todos</option><option value="sim">No cestão</option><option value="nao">Fora do cestão</option><option value="verificar">Verificar Cestão</option></select></label>':''}<label>Desde <input id="gen-since" type="date"></label><label>Por página <select id="gen-size"><option>15</option><option>25</option><option>50</option></select></label><button class="btn-outline" id="gen-refresh" type="button">Atualizar</button></div><p id="gen-counter" class="footer-hint"></p><div id="gen-list"></div><div class="pager"><button id="gen-prev" class="btn-outline">Anterior</button><span id="gen-pages"></span><button id="gen-next" class="btn-outline">Próxima</button></div></section>`+
 (!isAudit?`<section class="card card-pad secondary-card"><h2>${isQueima?'Cadastrar produto na Queima':isSinal?'Registrar sinalização':isVenc?'Registrar retirada':'Registrar transferência'}</h2>
 <form id="generic-form" class="form-grid"><label>EAN<input name="ean" inputmode="numeric" pattern="[0-9]{8,14}" ${isVenc?'':'required'}></label>
 ${isVenc?'<label>Código interno (opcional)<input name="codigo_interno"></label><label class="full">Descrição original<input name="descricao_original"></label>':''}
 ${isSinal?'<label class="full">Motivo / observação<input name="observacao" required maxlength="600"></label>':`<label>Lote<input name="lote" maxlength="100"></label><label>Validade<input type="date" name="validade"></label><label>Quantidade<input type="number" min="1" value="1" name="quantidade" required></label>`}
 ${isTrans?`<label>Loja de origem<input name="loja_origem" inputmode="numeric" pattern="[0-9]{1,12}" required></label><label>Romaneio<input name="romaneio" maxlength="100" required></label><div class="notice full">Loja destino: ${H(state.user.loja)} (automática, não editável).</div>`:''}
 ${isQueima?'<label>Registro da Queima<input name="registro_queima" inputmode="numeric" pattern="[0-9]{1,20}" maxlength="20" placeholder="166240" required></label>':''}
 ${isVenc?'<label>Motivo<select name="motivo"><option value="vencido">Vencido</option><option value="danificado">Danificado</option></select></label>':''}
 <div class="form-actions"><button class="primary">Registrar</button></div></form></section>`:'');
 if(isQueima){
  $('#content').insertAdjacentHTML('beforeend',`<input type="file" id="queima-xls-file" accept=".ods,application/vnd.oasis.opendocument.spreadsheet" hidden>
  <dialog id="queima-import-dialog" class="dialog dialog-wide"><div class="dialog-inner"><h2>Importar Queima do Procfit</h2>
   <p id="queima-import-summary" role="status"></p><div id="queima-import-preview" class="queima-import-preview"></div>
   <div class="dialog-actions"><button type="button" id="queima-import-cancel" class="btn-outline">Cancelar</button>
   <button type="button" id="queima-import-confirm" class="primary">Registrar produtos válidos</button></div></div></dialog>
  <dialog id="queima-mapa-dialog" class="dialog dialog-wide conferencia-dialog" aria-labelledby="queima-mapa-titulo"><div class="dialog-inner conferencia-inner">
   <h2 id="queima-mapa-titulo">Conferir Queima × Mapa de Validade</h2>
   <p class="footer-hint">Para cada produto do Queima, marque <strong>o mapa que fica</strong>. Os <strong>outros mapas</strong> do mesmo produto, lote e validade são <strong>arquivados</strong> (exclusão lógica, com histórico). Produtos sem escolha não mudam. Nenhuma quantidade é descontada e abas especiais nunca são arquivadas.</p>
   <p id="queima-mapa-resumo" role="status"></p>
   <div id="queima-dup-bloco" aria-live="polite"></div>
   <div class="conferencia-filtros"><input id="queima-mapa-busca" type="search" placeholder="Buscar produto, código, lote ou responsável" aria-label="Buscar na conferência"><select id="queima-mapa-filtro" aria-label="Mostrar"><option value="todos">Todos os produtos</option><option value="duplicados">Só com mais de um mapa</option><option value="unicos">Só com um mapa</option><option value="sem-escolha">Sem escolha</option><option value="selecionados">Só os selecionados</option></select><button type="button" class="primary" id="queima-mapa-auto" data-acao-confirmar title="Em cada produto, mantém o lançamento de mapa MAIS RECENTE (mesmo funcionário ou funcionários diferentes) e arquiva os mais antigos">Conferir automaticamente</button><button type="button" class="btn-outline" id="queima-mapa-sel-unicos" data-icon-keep-label>Selecionar todos de um mapa só</button><button type="button" class="btn-outline" id="queima-mapa-limpar" data-icon-keep-label>Limpar seleção</button></div>
   <div id="queima-mapa-lista" class="conferencia-lista" aria-live="polite"></div>
   <div class="conferencia-rodape"><div class="pager"><button type="button" class="btn-outline" id="queima-mapa-anterior">Anterior</button><span id="queima-mapa-paginacao"></span><button type="button" class="btn-outline" id="queima-mapa-proximo">Próxima</button></div><span id="queima-mapa-progress" role="status"></span>
   <div class="dialog-actions"><button type="button" id="queima-mapa-fechar" class="btn-outline">Fechar</button><button type="button" id="queima-mapa-aplicar" class="primary" data-acao-confirmar disabled>Aplicar seleção</button></div></div>
  </div></dialog>
  <dialog id="queima-recuperacao-dialog" class="dialog dialog-wide"><div class="dialog-inner">
   <h2>Recuperar conferências antigas</h2><p class="footer-hint">Somente alterações comprovadas pelo histórico podem ser restauradas. O Queima não será alterado. Nenhum registro será restaurado sem sua confirmação.</p>
   <p id="queima-recuperacao-resumo" role="status"></p><div id="queima-recuperacao-lista" class="table-wrap" style="max-height:55vh;overflow:auto"></div>
   <div class="dialog-actions"><button type="button" id="queima-recuperacao-fechar" class="btn-outline">Fechar</button></div>
  </div></dialog>
  <input type="file" id="queima-relatorio-file" accept=".xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden>
  <dialog id="queima-relatorio-dialog" class="dialog dialog-wide" aria-labelledby="queima-relatorio-title"><div class="dialog-inner">
   <h2 id="queima-relatorio-title">Conferir aprovações no relatório Procfit</h2>
   <p class="footer-hint">Colunas: A Data · B Produto · H Validade · I Aprovado (S) do produto · J Unidade. Itens com N são ignorados. Preço e validade da gôndola não vêm do relatório: são informados à mão.</p>
   <label class="formula-especial-field"><input type="checkbox" id="queima-relatorio-primeira"> <span><strong>Primeira importação:</strong> usar este relatório para cadastrar e aprovar todos os produtos elegíveis com S ainda ausentes da Queima. É possível marcar novamente para recuperar itens não importados anteriormente; os que já existem nunca são alterados.</span></label>
   <p class="notice" role="note"><strong>Todos os itens S ainda não lançados serão cadastrados e aprovados.</strong> Quantidade e catálogo/EAN não são obrigatórios: dados ausentes ficam identificados para edição manual. <strong>Apenas produtos vencidos, que vencem hoje ou sem validade verificável não entram.</strong> Itens com N e produtos já cadastrados não são alterados. Nenhum lote, Registro, preço ou EAN será inventado.</p>
   <p class="footer-hint">A conferência é feita em lotes pequenos para evitar o tempo limite do Supabase. Reimportar o relatório não duplica produtos nem altera aprovados existentes.</p>
   <p id="queima-relatorio-resumo" role="status" aria-live="polite"></p>
   <div id="queima-relatorio-previa" class="queima-import-preview"></div>
   <div class="dialog-actions"><button type="button" class="btn-outline" id="queima-relatorio-cancelar">Fechar</button>
   <button type="button" class="primary" id="queima-relatorio-confirmar" disabled>Confirmar operação</button></div></div></dialog>
  <dialog id="queima-atribuir-dialog" class="dialog" aria-labelledby="queima-atribuir-title"><form id="queima-atribuir-form" class="dialog-inner">
   <h2 id="queima-atribuir-title">Atribuir responsável da Queima</h2><p id="queima-atribuir-item" class="footer-hint"></p>
   <p class="notice">A atribuição identifica o funcionário responsável pela conferência. O relatório não contém Lote; por isso nenhum lançamento de mapa será fabricado.</p>
   <label>Responsável<select name="responsavel_id" id="queima-atribuir-select"><option value="">Carregando funcionários…</option></select></label>
   <div class="dialog-actions"><button type="button" class="btn-outline" id="queima-atribuir-cancelar">Cancelar</button><button type="submit" class="primary">Salvar responsável</button></div></form></dialog>
  <dialog id="queima-sug-dialog" class="dialog dialog-wide" aria-labelledby="queima-sug-title"><div class="dialog-inner">
   <h2 id="queima-sug-title">Sugestões para produtos sem responsável</h2>
   <p class="footer-hint">Sugestões com base no mapa e na organização por grupo da loja. Nenhuma atribuição é feita sem sua confirmação. Não será criado lançamento fictício no mapa.</p>
   <label class="checkbox-label"><input type="checkbox" id="queima-sug-grupo"> Atribuir todos os itens sem responsável do mesmo grupo</label>
   <label class="queima-sug-seletor">Produto sem responsável<select id="queima-sug-produto" aria-label="Selecionar produto sem responsável"></select></label>
   <p id="queima-sug-contexto" class="footer-hint"></p>
   <div id="queima-sug-list" class="queima-sug-list" aria-live="polite">Selecione um produto.</div>
   <label class="queima-sug-seletor">Responsável para atribuição<select id="queima-sug-select" aria-label="Escolher responsável sugerido ou manualmente"><option value="">Selecione um funcionário</option></select></label>
   <div class="dialog-actions"><button type="button" id="queima-sug-cancelar" class="btn-outline">Fechar</button>
   <button type="button" id="queima-sug-confirmar" class="primary" disabled>Confirmar atribuição</button></div></div></dialog>
  <dialog id="queima-detalhes-dialog" class="dialog" aria-labelledby="queima-detalhes-title"><div class="dialog-inner">
   <h2 id="queima-detalhes-title">Detalhes do produto na Queima</h2><div id="queima-detalhes-conteudo"></div>
   <div class="dialog-actions"><button type="button" class="btn-outline" id="queima-detalhes-fechar">Fechar</button></div></div></dialog>
  <dialog id="queima-editar-dialog" class="dialog" aria-labelledby="queima-editar-title"><form id="queima-editar-form" class="dialog-inner">
   <h2 id="queima-editar-title">Editar Queima aprovada</h2><p id="queima-editar-item"></p>
   <div class="form-grid"><label>Quantidade<input name="quantidade" type="number" min="0" max="999999" step="1" required></label>
   <label>Validade do Produto<input name="validade" type="date" required></label>
   <label>Validade da Gôndola<input name="validade_gondola" type="date"></label>
   <label>Preço da Gôndola (R$)<input name="preco_gondola" type="text" inputmode="numeric" autocomplete="off" placeholder="12,90" maxlength="16"></label></div>
   <p class="footer-hint">As validades são independentes. Validade e preço da gôndola podem ficar em branco; com os dois, o produto entra no cestão.</p>
   <div class="dialog-actions"><button type="button" class="btn-outline" id="queima-editar-cancelar">Cancelar</button>
   <button type="submit" class="primary">Salvar correção</button></div></form></dialog>
  <dialog id="queima-aprovar-dialog" class="dialog"><form id="queima-aprovar-form" class="dialog-inner">
   <h2>Aprovar produto na Queima</h2><p id="queima-aprovar-item"></p>
   <div class="form-grid"><label>Validade da Gôndola<input type="date" name="validade_gondola" required></label>
   <label>Preço da Gôndola (R$)<input type="text" name="preco_gondola" inputmode="numeric" autocomplete="off" placeholder="12,90" maxlength="16" required></label></div>
   <div class="dialog-actions"><button id="queima-aprovar-cancel" type="button" class="btn-outline">Cancelar</button>
   <button type="submit" class="primary">Aprovar com dados da Gôndola</button></div></form></dialog>`);
 }
 $('#gen-list')?.classList.toggle('queima-table-compacta',isQueima);
 const cols=isAudit?['Data / hora','Usuário','Evento','Descrição']:isQueima?['Data','Produto','Descrição','Registro Procfit','Responsável','Validade','Gôndola','Preço','Qtd.','Situação','Ações']:isVenc?['Data','EAN','Descrição','Lote','Validade','Quantidade','Motivo']:isTrans?['Data','EAN','Descrição','Lote','Validade','Quantidade','Loja origem','Loja destino','Romaneio']:['Data','EAN','Descrição','Observação','Situação','Ações'];
 const td=(v)=>`<td>${H(v??'—')}</td>`;
 const renderTable=data=>table(cols,data.map(r=>{
  const ean=r.ean_resolvido||r.ean||(r.codigo_interno?'Cod. '+r.codigo_interno:'EAN não informado'),desc=r.descricao||r.descricao_original||r.produto_relatorio||'Sem descrição cadastrada';
  if(isAudit){const obj=r.dados&&typeof r.dados==='object'?r.dados:{},orig=r.usuarios?.nome||obj.autor_original||obj.nome_usuario||null;
   return `<tr><td>${dtBR(r.criado_em)}</td><td>${H(orig||'Usuário não identificado')}</td><td>${H(r.acao)}</td><td>${H(obj.descricao||[obj.mapa,obj.ean,obj.lote,obj.destino].filter(Boolean).join(' · ')||'Evento registrado')}</td></tr>`;
  }
  if(isQueima){
    const lastMonth=mesBrasil(r.criado_em)!==nowBrISO().slice(0,7),pendente=r.estado==='pendente';
    const primary=pendente?(lastMonth?`<button class="action-link" data-relaunch="${H(r.id)}">Relançar</button>`:`<button class="action-link" data-approve="${H(r.id)}">Aprovar</button>`):`<button type="button" class="action-link" disabled title="Registro não pode ser aprovado novamente">${r.estado==='aprovado'?'Aprovado':'Relançado'}</button>`;
    const editar=r.estado==='aprovado'?` <button type="button" class="action-link" data-edit-burn="${H(r.id)}">Editar</button>`:'';
    const importado=r.aprovado_via_importacao===true;
    const aguardaVerificacao=importado&&r.importacao_verificada_em==null&&r.estado==='aprovado';
    const cestao=noCestao(r),checarCestao=verificarCestao(r);
    const cestaoVisto=checarCestao?` <button type="button" class="action-link" data-cestao-visto="${H(r.id)}" title="Tirar a marca Verificar Cestão sem mudar o resto">Cestão verificado</button>`:'';
    const verificar=aguardaVerificacao?` <button type="button" class="action-link" data-verify-burn="${H(r.id)}" title="Marcar aprovação importada como conferida sem desfazer a aprovação">Verificado</button>`:'';
    const semResponsavel=r.aprovado_via_importacao===true&&r.estado==='aprovado'&&r.sem_responsavel_importacao===true;
    const nomeResponsavel=responsavelQueima(r)||(semResponsavel?'Sem responsável':(r.responsavel_importacao_id?'Funcionário atribuído':(r.origem_mapa||'—')));
    const atribuir=importado&&r.estado==='aprovado'?` <button type="button" class="action-link" data-assign-burn="${H(r.id)}">${semResponsavel?'Atribuir responsável':'Alterar responsável'}</button>`:'';
    const sugestoes=semResponsavel?` <button type="button" class="action-link" data-suggest-burn="${H(r.id)}">Ver sugestões</button>`:'';
    const gondola=r.estado==='relancado'?'':` <button type="button" class="action-link" data-gondola-burn="${H(r.id)}">Preço e validade da gôndola</button>`;
    const apagar=` <button type="button" class="action-link danger-text" data-delete-burn="${H(r.id)}">Excluir</button>`;
    const detalhe=` <button type="button" class="action-link" data-details-burn="${H(r.id)}">Ver detalhes</button>`;
    const ações=`<details class="queima-actions-menu"><summary title="Abrir ações deste produto" aria-label="Abrir ações deste produto">⋯</summary><div class="queima-actions-dropdown">${detalhe}${primary}${cestaoVisto}${verificar}${atribuir}${sugestoes}${gondola}${editar}${apagar}</div></details>`;
    const celula=(valor,adicional='')=>`<span class="queima-cell-text" title="${H(String(valor??'—'))}" ${adicional}>${H(valor??'—')}</span>`;
    const estado=`<span class="pill ${r.estado==='aprovado'?'green':pendente?'amber':''}" title="${H(r.estado)}" aria-label="${H(r.estado)}">${r.estado==='aprovado'?'Aprovado':r.estado==='pendente'?'Pendente':'Relançado'}</span>${cestao?'<span class="pill green" title="Item do cestão: tem preço e validade da gôndola">Cestão</span>':''}${checarCestao?'<span class="pill amber verificar-cestao" title="Data antiga no relatório da Queima: verificar se o item está no cestão">Verificar Cestão</span>':''}${aguardaVerificacao?'<span class="pill amber" title="Aprovado via importação" aria-label="Aprovado via importação">Importado</span>':''}`;
    const dataCompleta=dtBR(r.criado_em);
    const dataCurta=dataBR(String(r.criado_em||'').slice(0,10)).slice(0,5);
    return `<tr><td title="${H(dataCompleta)}">${celula(dataCurta)}</td><td>${celula(ean)}</td><td>${celula(desc)}</td><td>${celula(r.registro_queima||'—')}</td><td>${semResponsavel?'<span class="queima-owner-unassigned" title="Sem responsável">Sem responsável</span>':celula(nomeResponsavel)}</td><td>${celula(dataBR(r.validade))}</td><td>${celula(dataBR(r.validade_gondola))}</td><td>${celula(r.preco_gondola==null?'—':Number(r.preco_gondola).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}))}</td><td>${celula(r.quantidade_pendente?'Pendente':r.quantidade)}</td><td><div class="queima-status-inline" title="${H([r.estado,aguardaVerificacao?'Aprovado via importação':'',cestao?'Cestão':'',checarCestao?'Verificar Cestão':''].filter(Boolean).join(' · '))}">${estado}</div></td><td class="row-actions">${ações}</td></tr>`;
  }
  if(isVenc)return `<tr><td>${dtBR(r.criado_em)}</td>${td(ean)}${td(desc)}${td(r.lote)}<td>${dataBR(r.validade)}</td>${td(r.quantidade)}${td(r.motivo)}</tr>`;
  if(isTrans)return `<tr><td>${dtBR(r.criado_em)}</td>${td(ean)}${td(desc)}${td(r.lote)}<td>${dataBR(r.validade)}</td>${td(r.quantidade)}${td(r.loja_origem)}${td(r.loja_destino)}${td(r.romaneio)}</tr>`;
  return `<tr><td>${dtBR(r.criado_em)}</td>${td(ean)}${td(desc)}${td(r.observacao)}<td>${pill(r.situacao||'aberto',r.situacao==='resolvido'?'green':r.situacao==='negado'?'red':'amber')}</td><td>${!r.situacao||r.situacao==='aberto'?`<button class="action-link" data-sinal="${H(r.id)}" data-status="resolvido">Resolver</button> <button class="action-link" data-sinal="${H(r.id)}" data-status="negado">Negar</button>`:'—'}</td></tr>`;
 }));
 // V176: depois de mexer em um item, só a linha dele muda na tela; a lista não é buscada de novo no servidor.
 const mudarLinha=(id,dados)=>{const r=rows.find(x=>x.id===id);if(r)Object.assign(r,dados);else rows.unshift({id,...dados});redesenhar();};
 const tirarLinha=id=>{const i=rows.findIndex(x=>x.id===id);if(i>=0)rows.splice(i,1);redesenhar();};
 let abrirSugestoesQueima=null,contarSemTitular=()=>{};
 if(isQueima){
  const dlg=$('#queima-sug-dialog'),produtosSelect=$('#queima-sug-produto'),pessoasSelect=$('#queima-sug-select'),lista=$('#queima-sug-list'),salvar=$('#queima-sug-confirmar');
  let semTitular=[];
  const botaoGeral=$('#queima-sug-open');
  const identificar=x=>`${x.descricao||x.ean_resolvido||x.ean||'Produto'} · ${dataBR(x.validade)} · Registro ${x.registro_queima||'—'}`;
  contarSemTitular=()=>{
   semTitular=rows.filter(x=>x.aprovado_via_importacao===true&&x.estado==='aprovado'&&x.sem_responsavel_importacao===true);
   const texto=`Sugestões sem responsável (${semTitular.length})`,rotulo=botaoGeral.querySelector('.icon-action-label');
   if(rotulo)rotulo.textContent=texto;else botaoGeral.textContent=texto;
   produtosSelect.innerHTML=semTitular.map(x=>`<option value="${H(x.id)}">${H(identificar(x))}</option>`).join('');
  };
  contarSemTitular();
  $('#queima-sug-cancelar').onclick=()=>dlg.close();
  const agrupar=$('#queima-sug-grupo');
  let carregamento=0;
  async function carregarSugestoes(id){
   const versao=++carregamento,produto=semTitular.find(x=>x.id===id);
   if(!produto)return;
   produtosSelect.value=id;
   agrupar.checked=false;agrupar.disabled=!produto.grupo;
   $('#queima-sug-contexto').textContent=identificar(produto);
   lista.textContent='Consultando mapas e organização por grupo…';
   pessoasSelect.innerHTML='<option value="">Aguarde a consulta…</option>';
   salvar.disabled=true;
   try{
    const dados=await request(urlWithLoja('/queima/sugestoes?id='+encodeURIComponent(id)),{retries:0,timeout:50000});
    if(versao!==carregamento||!dlg.open)return;
    pessoasSelect.innerHTML='<option value="">Selecione um funcionário</option>'+(dados.funcionarios||[]).map(u=>`<option value="${H(u.id)}">${H(u.nome)}</option>`).join('');
    salvar.disabled=true;
    const contexto=[dados.grupo?`Grupo: ${dados.grupo}`:'Grupo não identificado',dados.secao?`Seção: ${dados.secao}`:''].filter(Boolean).join(' · ');
    $('#queima-sug-contexto').textContent=identificar(produto)+' · '+contexto;
    const sugestoes=dados.sugestoes||[];
    const avisoAmostra=dados.consulta_parcial?`<p class="notice warn">${H(dados.aviso)}</p>`:'';
    lista.innerHTML=avisoAmostra+(sugestoes.length?sugestoes.map((s,i)=>`<div class="queima-sug-card">
     <div class="queima-sug-card-top"><strong>${i+1}. ${H(s.nome)}</strong><span class="pill ${s.mesmaValidade?'green':s.grupoOrganizado?'amber':''}">${H(s.nivel)}</span></div>
     <ul>${(s.evidencias||[]).map(t=>`<li>${H(t)}</li>`).join('')}</ul>
     <button type="button" class="btn-outline" data-escolher-sugestao="${H(s.id)}">Escolher funcionário</button>
    </div>`).join(''):'<div class="notice">Não há evidências suficientes nos mapas ou na organização por grupo. Você ainda pode escolher manualmente um funcionário da loja.</div>');
   }catch(err){if(versao!==carregamento||!dlg.open)return;
    // A recomendação pode falhar sem impedir atribuição manual: RPC do banco
    // continua validando perfil ativo e loja do funcionário escolhido.
    const ativos=await staffList().then(equipe=>equipe.filter(u=>u.perfil==='funcionario'&&u.ativo===true&&!u.excluido_em)).catch(()=>[]);
    if(versao!==carregamento||!dlg.open)return;
    pessoasSelect.innerHTML='<option value="">Selecione um funcionário</option>'+ativos.map(u=>`<option value="${H(u.id)}">${H(u.nome)}</option>`).join('');
    lista.innerHTML=`<p class="notice warn">Sugestões indisponíveis (${H(err.message)}). ${ativos.length?'A atribuição manual continua disponível.':'Recarregue a equipe para fazer a atribuição manual.'}</p>`;
    salvar.disabled=true;
   }
  }
  produtosSelect.onchange=()=>{void carregarSugestoes(produtosSelect.value);};
  pessoasSelect.onchange=()=>{salvar.disabled=!pessoasSelect.value;};
  lista.onclick=e=>{
   const escolher=e.target.closest('[data-escolher-sugestao]');if(!escolher)return;
   if([...pessoasSelect.options].some(o=>o.value===escolher.dataset.escolherSugestao)){
    pessoasSelect.value=escolher.dataset.escolherSugestao;salvar.disabled=false;
    pessoasSelect.focus();
   }
  };
  salvar.onclick=async()=>{
   const id=produtosSelect.value,responsavel_id=pessoasSelect.value;
   if(!semTitular.some(x=>x.id===id)||!responsavel_id||![...pessoasSelect.options].some(o=>o.value===responsavel_id))return;
   const pessoa=pessoasSelect.selectedOptions[0]?.textContent||'funcionário';
   const produto=semTitular.find(x=>x.id===id);
   if(agrupar.checked&&produto.grupo){
    const ids=semTitular.filter(x=>x.grupo===produto.grupo).map(x=>x.id);
    if(!await confirmDialog('Confirmar atribuição em lote',`Atribuir ${ids.length} item(ns) do grupo ${produto.grupo} a ${pessoa}?`))return;
    salvar.disabled=true;
    try{
     const r=await request('/queima',{method:'PATCH',body:{acao:'atribuir_importacao_lote',ids,responsavel_id}});
     dlg.close();toast(`${r.quantidade} item(ns) atribuídos.`);for(const x of rows)if(ids.includes(x.id))Object.assign(x,{responsavel_importacao_id:responsavel_id,sem_responsavel_importacao:false});redesenhar();
    }catch(err){toast('Não foi possível atribuir: '+err.message,true);salvar.disabled=false;}
    return;
   }
   if(!await confirmDialog('Confirmar atribuição',`Atribuir ${pessoa} ao produto ${semTitular.find(x=>x.id===id)?.descricao||id}? Esta ação não altera a aprovação nem cria mapa.`))return;
   salvar.disabled=true;
   try{await request('/queima',{method:'PATCH',body:{id,acao:'atribuir_importacao',responsavel_id}});
    dlg.close();toast('Responsável atribuído. A aprovação e o registro da Queima foram preservados.');mudarLinha(id,{responsavel_importacao_id:responsavel_id,sem_responsavel_importacao:false});
   }catch(err){toast('Não foi possível atribuir: '+err.message,true);salvar.disabled=false;}
  };
  abrirSugestoesQueima=async(id)=>{
   if(!semTitular.length)return toast('Não há produtos aprovados sem responsável para conferir.',true);
   dlg.showModal();await carregarSugestoes(semTitular.some(x=>x.id===id)?id:semTitular[0].id);
  };
  botaoGeral.onclick=()=>abrirAtribuicaoPorSecao('queima',lotes=>{
   for(const l of lotes)for(const x of rows)if(l.ids.includes(x.id))Object.assign(x,{responsavel_importacao_id:l.responsavel_id,sem_responsavel_importacao:false});
   redesenhar();});
 }
 const filtrar=()=>{const q=$('#gen-search').value.toLowerCase(),status=$('#gen-status').value,from=$('#gen-since').value,importFiltro=isQueima?$('#gen-import-filter').value:'',filtroResponsavel=isQueima?$('#gen-owner-filter').value:'',filtroCestao=isQueima?$('#gen-cestao-filter').value:'';
  filtered=rows.filter(x=>[x.ean,x.ean_resolvido,x.descricao,x.descricao_original,x.lote,x.acao,x.observacao,JSON.stringify(x.dados||{}),x.romaneio].join(' ').toLowerCase().includes(q)&&(!status||String(x.estado||x.situacao)==status)&&(!from||String(x.criado_em||'').slice(0,10)>=from)&&(!importFiltro||(importFiltro==='todos_importados'?x.estado==='aprovado'&&x.aprovado_via_importacao===true:importFiltro==='pendentes'?x.estado==='aprovado'&&x.aprovado_via_importacao===true&&!x.importacao_verificada_em:x.estado==='aprovado'&&x.aprovado_via_importacao===true&&!!x.importacao_verificada_em))&&(!filtroCestao||(filtroCestao==='verificar'?verificarCestao(x):noCestao(x)===(filtroCestao==='sim')))&&(!filtroResponsavel||(filtroResponsavel==='sem'?!responsavelQueima(x):filtroResponsavel==='com'?!!responsavelQueima(x):filtroResponsavel.startsWith('func:')?responsavelQueima(x)===filtroResponsavel.slice(5):true)));
  };
 const apply=()=>{filtrar();page=0;draw();};
 const redesenhar=()=>{contarSemTitular();filtrar();draw();};
 const draw=()=>{const sz=Number($('#gen-size').value),np=Math.max(1,Math.ceil(filtered.length/sz));page=Math.max(0,Math.min(np-1,page));$('#gen-list').innerHTML=renderTable(filtered.slice(page*sz,(page+1)*sz));$('#gen-counter').textContent=`${filtered.length} registro(s)`+(isQueima?` · ${rows.filter(x=>x.estado==='aprovado'&&x.aprovado_via_importacao===true&&!x.importacao_verificada_em).length} aprovação(ões) importada(s) aguardando verificação · ${rows.filter(x=>x.estado==='aprovado'&&x.aprovado_via_importacao===true&&x.sem_responsavel_importacao===true).length} sem responsável`:``);$('#gen-pages').textContent=`Página ${page+1} de ${np}`;$('#gen-prev').disabled=page===0;$('#gen-next').disabled=page>=np-1;};
 for(const id of ['gen-search','gen-status','gen-since',...(isQueima?['gen-import-filter','gen-owner-filter','gen-cestao-filter']:[])])$('#'+id).addEventListener('input',apply);$('#gen-size').onchange=apply;$('#gen-prev').onclick=()=>{page--;draw();};$('#gen-next').onclick=()=>{page++;draw();};
 $('#gen-list').addEventListener('rv:filtros-restaurados',e=>{const n=Number(e.detail?.paginas?.['gen-pages']);if(n>0){page=n-1;draw();}},{once:true});
 $('#gen-refresh').onclick=()=>renderRoute(state.route);$('#gen-print').onclick=()=>printableTable('#gen-list',()=>renderTable(filtered));
 const camposExportacao=isQueima?['Registro','Data','EAN','Descrição','Responsável','Lote','Validade','Validade da Gôndola','Preço da Gôndola','Cestão','Quantidade','Motivo','Situação']:cols;
 $('#gen-export').onclick=()=>exportCsv(`${pathname}-${nowBrISO()}.csv`,camposExportacao,filtered.map(x=>camposExportacao.map(k=>{
  const match={'Registro':x.registro_queima,'Data':x.criado_em,'Data / hora':x.criado_em,'Usuário':x.usuarios?.nome||x.dados?.autor_original||'Não identificado','Evento':x.acao,'Descrição':x.descricao||x.descricao_original||x.dados?.descricao,'Responsável':x.sem_responsavel_importacao?'Sem responsável':(state.staff.find(u=>u.id===x.responsavel_importacao_id)?.nome||x.origem_mapa||''),'EAN':x.ean_resolvido||x.ean||(x.codigo_interno?'Cod. '+x.codigo_interno:''),'Lote':x.lote,'Validade':x.validade,'Validade da Gôndola':x.validade_gondola,'Preço da Gôndola':x.preco_gondola,'Cestão':noCestao(x)?'Sim':verificarCestao(x)?'Verificar':'Não','Quantidade':x.quantidade,'Motivo':x.motivo,'Situação':x.estado||x.situacao,'Observação':x.observacao,'Loja origem':x.loja_origem,'Loja destino':x.loja_destino,'Romaneio':x.romaneio};return match[k]||'';
 })));
 $('#gen-list').onclick=async e=>{
  const appr=e.target.closest('[data-approve]'),rel=e.target.closest('[data-relaunch]'),sin=e.target.closest('[data-sinal]'),del=e.target.closest('[data-delete-burn]'),edit=e.target.closest('[data-edit-burn]'),verify=e.target.closest('[data-verify-burn]'),assign=e.target.closest('[data-assign-burn]'),detalhes=e.target.closest('[data-details-burn]'),sug=e.target.closest('[data-suggest-burn]'),gond=e.target.closest('[data-gondola-burn]'),visto=e.target.closest('[data-cestao-visto]');
  if(!appr&&!rel&&!sin&&!del&&!edit&&!verify&&!assign&&!sug&&!detalhes&&!gond&&!visto)return;
  const id=appr?.dataset.approve||rel?.dataset.relaunch||sin?.dataset.sinal||del?.dataset.deleteBurn||edit?.dataset.editBurn||verify?.dataset.verifyBurn||assign?.dataset.assignBurn||sug?.dataset.suggestBurn||detalhes?.dataset.detailsBurn||gond?.dataset.gondolaBurn||visto?.dataset.cestaoVisto,old=rows.find(x=>x.id===id);if(!old)return;
  if(sug){if(abrirSugestoesQueima)await abrirSugestoesQueima(id);return;}
  if(gond){
    const gravou=await abrirGondola({registro:old,toast,salvar:async dados=>mudarLinha(id,(await request('/queima',{method:'PATCH',body:{id,acao:'gondola',...dados}})).registro)});
    if(gravou)toast('Dados da gôndola salvos.');
    return;
  }
  if(visto){
    if(!await confirmDialog('Cestão verificado',`Tirar a marca Verificar Cestão de ${old.descricao||old.ean||old.codigo_interno}? A situação do item não muda e a próxima conferência do relatório não marca de novo.`))return;
    try{const r=await request('/queima',{method:'PATCH',body:{id,acao:'cestao_verificado'}});toast('Cestão verificado.');mudarLinha(id,r.registro);}
    catch(error){toast(error.message,true);}
    return;
  }
  if(detalhes){
    const dlg=$('#queima-detalhes-dialog'),alvo=$('#queima-detalhes-conteudo');
    const campos=[['Produto',old.descricao||old.descricao_original||old.produto_relatorio],['EAN',old.ean_resolvido||old.ean],
     ['Código interno',old.codigo_interno],['Registro',old.registro_queima],['Lote',old.lote],
     ['Data do lançamento',dtBR(old.criado_em)],['Validade',dataBR(old.validade)],
     ['Validade da gôndola',dataBR(old.validade_gondola)],['Preço da gôndola',old.preco_gondola==null?'Não informado':Number(old.preco_gondola).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})],
     ['Item do cestão',noCestao(old)?'Sim':verificarCestao(old)?'Verificar (data antiga no relatório)':'Não'],['Quantidade',old.quantidade_pendente?'Conferir: '+old.quantidade:old.quantidade],['Motivo',old.motivo],['Situação',old.estado],
     ['Responsável',state.staff.find(x=>x.id===old.responsavel_importacao_id)?.nome||'Sem responsável']];
    alvo.innerHTML='<dl class="queima-detalhes-campos">'+campos.map(([nome,valor])=>`<div><dt>${H(nome)}</dt><dd>${H(valor??'—')}</dd></div>`).join('')+'</dl>';
    $('#queima-detalhes-fechar').onclick=()=>dlg.close();dlg.showModal();return;
  }
  if(assign){
    if(old.estado!=='aprovado'||old.aprovado_via_importacao!==true)
      return toast('Esta ação só está disponível para aprovações via importação.',true);
    const dlg=$('#queima-atribuir-dialog'),form=$('#queima-atribuir-form'),sel=$('#queima-atribuir-select');
    let pessoas;
    try{pessoas=(await staffList()).filter(u=>u.perfil==='funcionario'&&u.ativo===true&&!u.excluido_em)
      .sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR'));}
    catch(err){return toast('Não foi possível carregar funcionários: '+err.message,true);}
    sel.innerHTML='<option value="">Sem responsável</option>'+pessoas.map(u=>`<option value="${H(u.id)}">${H(u.nome)}</option>`).join('');
    sel.value=old.responsavel_importacao_id||'';
    $('#queima-atribuir-item').textContent=`${old.descricao||old.ean} · Validade ${dataBR(old.validade)} · Registro ${old.registro_queima||'não informado'}`;
    $('#queima-atribuir-cancelar').onclick=()=>dlg.close();
    form.onsubmit=async event=>{event.preventDefault();if(!form.reportValidity())return;
      const responsavel_id=sel.value,btn=form.querySelector('[type="submit"]');btn.disabled=true;
      try{await request('/queima',{method:'PATCH',body:{id,acao:'atribuir_importacao',responsavel_id}});
        dlg.close();toast(responsavel_id?'Responsável atribuído à Queima.':'Item mantido Sem responsável.');mudarLinha(id,{responsavel_importacao_id:responsavel_id||null,sem_responsavel_importacao:!responsavel_id});
      }catch(err){toast(err.message,true);}finally{btn.disabled=false;}
    };
    dlg.showModal();return;
  }
  if(verify){
    if(old.estado!=='aprovado'||old.aprovado_via_importacao!==true||old.importacao_verificada_em)
      return toast('Este item não está aguardando verificação de importação.',true);
    if(!await confirmDialog('Conferir aprovação importada',`Marcar a aprovação de ${old.descricao||old.ean} como verificada? O marcador será retirado, mas a aprovação e a origem do relatório serão preservadas.`))return;
    verify.disabled=true;
    try{const r=await request('/queima',{method:'PATCH',body:{id,acao:'verificar_importacao'}});
      toast('Importação verificada. Marcador retirado; o registro permanece aprovado.');mudarLinha(id,r.registro);
    }catch(error){toast(error.message,true);verify.disabled=false;}
    return;
  }
  if(edit){
    if(old.estado!=='aprovado')return toast('Somente itens aprovados podem ser editados.',true);
    const dlg=$('#queima-editar-dialog'),form=$('#queima-editar-form');form.reset();
    $('#queima-editar-item').textContent=`${old.descricao||old.ean} · Registro ${old.registro_queima||'não informado'} · Lote ${old.lote||'não informado'}`;
    form.elements.quantidade.min=old.aprovado_via_importacao&&old.quantidade_pendente?'0':'1';
    form.elements.quantidade.value=old.quantidade;
    form.elements.validade.value=String(old.validade||'').slice(0,10);
    form.elements.validade_gondola.value=String(old.validade_gondola||'').slice(0,10);
    form.elements.preco_gondola.value=precoParaCampo(old.preco_gondola);
    $('#queima-editar-cancelar').onclick=()=>dlg.close();
    form.onsubmit=async evt=>{evt.preventDefault();if(!form.reportValidity())return;const btn=form.querySelector('[type=submit]');btn.disabled=true;
      try{const dados={id,acao:'editar_aprovado',quantidade:Number(form.elements.quantidade.value),
       validade:form.elements.validade.value,validade_gondola:form.elements.validade_gondola.value,
       preco_gondola:form.elements.preco_gondola.value.trim()===''?null:lerPreco(form.elements.preco_gondola.value)};
       const r=await request('/queima',{method:'PATCH',body:dados});dlg.close();toast('Produto aprovado corrigido e auditado.');mudarLinha(id,r.registro);
      }catch(error){toast(error.message,true);}finally{btn.disabled=false;}
    };dlg.showModal();return;
  }
  const action=appr?'aprovar':rel?'relançar':del?'excluir':'alterar sinalização para '+sin.dataset.status;
  const detalhe=del?'O item será retirado da lista, inclusive se aprovado, e a exclusão ficará registrada na auditoria. O relatório não o recriará automaticamente.':`Deseja ${action} este registro?`;
  if(!await confirmDialog('Confirmar operação',detalhe))return;
  try{if(appr){const dados=await solicitarAprovacaoQueima(old);if(!dados)return;await request('/queima',{method:'PATCH',body:{id,estado:'aprovado',...dados}});mudarLinha(id,{estado:'aprovado',...dados});}
   else if(rel){const r=await request('/queima/relancar',{method:'POST',body:{id}}),novo=r.resultado?.novo_id;
    if(!novo){await renderRoute(state.route);return;}
    const copia={...old,estado:'pendente',criado_em:new Date().toISOString(),validade_gondola:null,preco_gondola:null};delete copia.id;
    old.estado='relancado';mudarLinha(novo,copia);}
   else if(del){await request('/queima',{method:'DELETE',body:{id}});tirarLinha(id);}
   else{await request('/sinalizacoes',{method:'PATCH',body:{id,situacao:sin.dataset.status}});mudarLinha(id,{situacao:sin.dataset.status});}
   toast('Operação registrada.');
  }catch(err){toast(err.message,true);}
 };
 const form=$('#generic-form');if(form)form.onsubmit=async e=>{e.preventDefault();const btn=form.querySelector('button.primary'),body=Object.fromEntries(new FormData(form));
  for(const key of Object.keys(body))if(body[key]==='')delete body[key];if(body.quantidade)body.quantidade=Number(body.quantidade);if(isTrans){body.requestId=form.dataset.requestId||newId();form.dataset.requestId=body.requestId;}if(isQueima){body.motivo='4';body.estado='pendente';if(prazoInsuficienteParaQueima(body.validade,nowBrISO()))return toast('Queima exige validade de pelo menos 7 dias a partir de hoje.',true);}
  if(isVenc&&!body.ean&&!body.codigo_interno)return toast('Informe EAN ou código interno.',true);
  btn.disabled=true;try{const r=await request('/'+pathname,{method:'POST',body});toast('Registro incluído.');if(isTrans)delete form.dataset.requestId;
   if(r.registro){form.reset();rows.unshift(r.registro);redesenhar();}else renderRoute(state.route);}catch(err){toast(err.message,true);}finally{btn.disabled=false;}
 };
 if(isQueima){
   $('#queima-cestao-open').onclick=async()=>{
    const total=await abrirItemCestao({abrirScannerEAN,toast,
     buscar:codigo=>request(urlWithLoja('/queima/cestao?codigo='+encodeURIComponent(codigo))),
     salvar:async(id,dados,item)=>{const r=await request('/queima',{method:'PATCH',body:{id,acao:'gondola',...dados}});
      mudarLinha(id,rows.some(x=>x.id===id)?r.registro:{...r.registro,descricao:item.descricao});}});
    if(total&&state.route==='queima')toast(`${total} item(ns) salvo(s) no cestão.`);
   };
   const input=$('#queima-relatorio-file'),dlg=$('#queima-relatorio-dialog'),confirm=$('#queima-relatorio-confirmar');
   const primeira=$('#queima-relatorio-primeira');
   const resumo=$('#queima-relatorio-resumo'),previa=$('#queima-relatorio-previa');
   let relatorio=null,versao=0;
   $('#queima-relatorio-primeira-open').onclick=()=>{primeira.checked=true;confirm.textContent='Cadastrar novos';input.click();};
   $('#queima-relatorio-open').onclick=()=>{primeira.checked=false;confirm.textContent='Aprovar existentes';input.click();};
   $('#queima-relatorio-cancelar').onclick=()=>dlg.close();
   const opcoes=()=>({primeira_carga:primeira.checked,corrigir_aprovados:!primeira.checked});
   const enviarLote=async(itens,simular,modo=opcoes())=>{
    const r=await request('/queima/conciliar-relatorio',{method:'POST',body:{itens,...modo,simular},timeout:65000,retries:0});
    // V177: sem a SQL 078 o banco aprovaria também as datas antigas.
    if(!modo.primeira_carga&&r.resultado?.versao!=='v177')throw Error('A regra da coluna Data ainda está sendo instalada no banco (SQL 078). Tente de novo em um minuto');
    return r;
   };
   let previaConfirmada=false,emExecucao=false;
   const mostrarResumo=(dados)=>{
    const c=dados.contagem||{};
    const apenasConferir=!primeira.checked;
    resumo.textContent=apenasConferir
      ?`Conferir relatório (sem cadastrar): ${relatorio.resumo.total} linhas · data mais atual: ${relatorio.resumo.data_recente?dataBR(relatorio.resumo.data_recente):'não encontrada'} · ${c.aprovar_existente||0} para aprovar · ${c.verificar_cestao||0} de datas antigas para marcar como Verificar Cestão${c.sem_data?` · ${c.sem_data} sem Data (não mudam)`:''}${dados.desempatados?` · ${dados.desempatados} escolhido(s) entre lançamentos iguais pelo dia e quantidade`:''} · ${c.ja_aprovado||0} já aprovados · ${c.sem_correspondencia||0} não encontrados${c.ambiguo?` · ${c.ambiguo} ambíguos`:''}. Produtos desconhecidos nunca serão cadastrados.`
      :`Primeira importação: ${relatorio.resumo.total} linhas · ${c.cadastrar_e_aprovar||0} novos aptos · ${c.ja_existente||0} existentes ignorados · ${c.ja_excluido||0} excluídos · ${c.vencido||0} vencidos.`;
    // V97: avisa quando o SQL 046 não está instalado (a API usa a conferência antiga, que marca iguais como "ambíguo").
    const avisoAntiga=apenasConferir&&dados.conferencia_antiga?'<div class="notice warn" role="alert"><strong>Conferência antiga em uso.</strong> O SQL <code>046_conferencia_queima_desempate_v97.sql</code> ainda não foi instalado no Supabase; por isso itens iguais aparecem como "ambíguo". Rode o SQL 046 e faça a prévia de novo.</div>':'';
    const datas=new Map(relatorio.itens.map(x=>[x.linha,x.data_lancamento]));
    previa.innerHTML=avisoAntiga+`<p>${apenasConferir?'Só produtos já cadastrados: a data mais atual é aprovada; as antigas recebem a marca Verificar Cestão':'Somente novos produtos'}. Até 100 exemplos:</p><div class="table-wrap"><table><thead><tr><th>Linha XLSX</th><th>Código</th><th>Data</th><th>Validade</th><th>Ação</th></tr></thead><tbody>${(dados.amostras||[]).map(x=>`<tr><td>${H(x.linha)}</td><td>${H(x.codigo_interno)}</td><td>${dataBR(datas.get(x.linha))}</td><td>${dataBR(x.validade)}</td><td>${H(String(x.acao||'').replaceAll('_',' '))}</td></tr>`).join('')}</tbody></table></div>`;
   };
   const conferir=async()=>{
     if(!relatorio||emExecucao)return;
     const v=++versao;previaConfirmada=false;confirm.disabled=true;
     resumo.textContent=primeira.checked?'Comparando produtos novos com a Queima…':'Identificando itens pendentes já existentes para aprovação…';
     try{
      const dados=await executarQueimaEmLotes(relatorio.itens,
       (lote)=>enviarLote(lote,true),{
       simular:true,progresso:({indice,total,executado,reduzido,tamanho})=>{
        if(v===versao)resumo.textContent=reduzido?`Tempo limite no lote ${indice}: dividindo ${tamanho} itens em partes menores, sem gravar nada…`:`Prévia sem gravação: ${executado?'Concluído':'Analisando'} lote ${indice} de ${total}…`;
       }});
      if(v!==versao)return;
      mostrarResumo(dados);previaConfirmada=true;
      confirm.disabled=!Number(primeira.checked?dados.contagem?.cadastrar_e_aprovar: (dados.contagem?.aprovar_existente||0)+(dados.contagem?.verificar_cestao||0));
     }catch(error){
      if(v!==versao)return;
      confirm.disabled=true;
      resumo.textContent=`Não foi possível concluir a prévia: ${error.message}. Lote(s) analisado(s): ${error.lotesConcluidos||0} de ${error.totalLotes||'?'}. Nenhum lançamento foi alterado; o botão de confirmação permanece bloqueado.`;
      previa.textContent='Erro da prévia. A mensagem inclui o código do Supabase quando disponível. É seguro tentar a conferência novamente.';
      toast('Conferência não concluída. Confira o erro informado no modal.',true);
     }
   };
   primeira.onchange=()=>{if(relatorio&&!emExecucao&&dlg.open)void conferir();};
   input.onchange=async()=>{const file=input.files?.[0];input.value='';if(!file)return;
     confirm.disabled=true;previaConfirmada=false;resumo.textContent='Lendo relatório XLSX…';
     try{relatorio=await lerRelatorioQueimaXlsx(file,{loja:state.loja});
       if(relatorio.itens.length>50000)throw Error('O relatório ultrapassa 50 mil linhas S.');
       if(!relatorio.itens.length)throw Error('Não há itens S válidos neste arquivo.');
       dlg.showModal();await conferir();
     }catch(error){relatorio=null;toast('Falha ao ler relatório: '+error.message,true);resumo.textContent=error.message;}
   };
   $('#queima-relatorio-cancelar').onclick=()=>{
    // Fechar durante uma confirmação não reverte lotes já aplicados.
    if(emExecucao)return toast('A importação está em andamento. Aguarde a conclusão dos lotes.',true);
    ++versao;dlg.close();
   };
   dlg.oncancel=e=>{if(emExecucao){e.preventDefault();toast('A importação está em andamento. Aguarde a conclusão dos lotes.',true);}else ++versao;};
   confirm.onclick=async()=>{
    if(!relatorio||!previaConfirmada||emExecucao)return;
    confirm.disabled=true;
    if(!await confirmDialog(primeira.checked?'Primeira importação':'Conferir aprovações existentes',
      primeira.checked?'Cadastrar somente produtos novos do relatório?':`Aprovar os itens da data mais atual (${dataBR(relatorio.resumo.data_recente)}) e marcar os de datas antigas como Verificar Cestão? Nenhum produto novo será cadastrado.`)){
       confirm.disabled=false;return;
    }
    emExecucao=true;primeira.disabled=true;
    const modoConfirmado=opcoes();
    try{
      const dados=await executarQueimaEmLotes(relatorio.itens,
       lote=>enviarLote(lote,false,modoConfirmado),{
       simular:false,progresso:({indice,total,executado,reduzido,tamanho})=>{
        resumo.textContent=reduzido?`Tempo limite no lote ${indice}: dividindo ${tamanho} itens.`:`${primeira.checked?'Cadastrando novos':'Conferindo aprovações'}: lote ${indice} de ${total}.`;
       }});
      const c=dados.contagem||{};
      dlg.close();previaConfirmada=false;
      toast(primeira.checked?`Primeira importação concluída: ${c.cadastrar_e_aprovar||0} novos cadastrados.`:`Conferência concluída: ${c.aprovar_existente||0} aprovados, ${c.verificar_cestao||0} marcados como Verificar Cestão, ${c.sem_correspondencia||0} não localizados. Nenhum novo cadastro.`);
      await renderRoute(state.route);
    }catch(error){
      previaConfirmada=false;
      resumo.textContent=`A importação parou no lote ${(error.lotesConcluidos||0)+1} de ${error.totalLotes||'?'}. ${error.message} ${error.lotesConcluidos?'Os lotes anteriores foram confirmados. ':''}Reimporte o mesmo relatório para continuar sem duplicar. Registros existentes não terão quantidade alterada.`;
      toast('Importação interrompida. Confira a situação no modal.',true);
    }finally{emExecucao=false;primeira.disabled=false;confirm.disabled=true;}
   };
 }
 if(isQueima){
   // V96 — Conferência Queima × Mapa: um cartão por produto do Queima; o conferente marca QUAL mapa fica e os
   // demais (mesmo produto, lote e validade) são arquivados ao aplicar. Seleção mantida entre páginas/filtros.
   // Aplicação em lote (/queima/conferir-mapas/lote), com a mesma função do banco usada antes item a item.
   const checkBtn=$('#queima-conferir-mapas'),modal=$('#queima-mapa-dialog');
   let conferenciaRegistro='',conferenciaPagina=1,conferenciaGrupos=[],conferenciaExecutando=false;
   const escolhas=new Map(); // queima_id -> mapa_id que FICA
   const POR_PAGINA=12,LOTE=40;
   const selecionavel=r=>r.tipo_mapa==='funcionario'&&!r.aba_protegida;
   const idGrupo=g=>g[0].queima_id;
   // Conferência automática: mantém o lançamento MAIS RECENTE entre os selecionáveis (mesmo funcionário ou não).
   // Empate de data: o de maior id, só para o resultado ser sempre o mesmo.
   const maisRecente=g=>{const op=g.filter(selecionavel);if(!op.length)return null;
    return [...op].sort((a,b)=>String(b.mapa_criado_em||'').localeCompare(String(a.mapa_criado_em||''))||String(b.mapa_id).localeCompare(String(a.mapa_id)))[0].mapa_id;};
   const arquivaveis=g=>{const fica=escolhas.get(idGrupo(g));return fica&&g.length>1?g.filter(r=>r.mapa_id!==fica&&selecionavel(r)).length:0;};
   const filtrarGrupos=()=>{
    const busca=($('#queima-mapa-busca').value||'').toLowerCase().trim(),filtro=$('#queima-mapa-filtro').value;
    return conferenciaGrupos.filter(g=>{
     if(filtro==='duplicados'&&g.length<2)return false;
     if(filtro==='unicos'&&g.length!==1)return false;
     if(filtro==='selecionados'&&!escolhas.has(idGrupo(g)))return false;
     if(filtro==='sem-escolha'&&escolhas.has(idGrupo(g)))return false;
     return !busca||g.some(r=>[r.descricao,r.codigo_interno,r.ean,r.lote,r.mapa_nome,r.registro_queima].join(' ').toLowerCase().includes(busca));
    });
   };
   const opcao=(g,r)=>{
    const qid=idGrupo(g),fica=escolhas.get(qid),pode=selecionavel(r);
    const estado=!fica?'':r.mapa_id===fica?'fica':g.length>1&&pode?'arquiva':'protegido';
    const destino={fica:'Fica',arquiva:'Será arquivado',protegido:'Mantido (aba especial)'}[estado]||(pode?'':'Aba especial protegida');
    return `<label class="conf-opcao${pode?'':' bloqueada'}" data-estado="${estado}"><input type="radio" name="conf-${H(qid)}" value="${H(r.mapa_id)}" data-conf-grupo="${H(qid)}" ${r.mapa_id===fica?'checked':''} ${pode&&!conferenciaExecutando?'':'disabled'}><span class="conf-info"><b>${H(r.mapa_nome||'—')}</b> · ${H(r.quantidade_mapa)} un. no mapa${r.mapa_criado_em?` · lançado ${H(dataBR(String(r.mapa_criado_em).slice(0,10)))}`:''}${r.tipo_mapa!=='funcionario'?` <span class="pill">${H(r.tipo_mapa)}</span>`:''}</span><span class="conf-destino">${H(destino)}</span></label>`;
   };
   const renderConferencia=()=>{
    const lista=$('#queima-mapa-lista'),grupos=filtrarGrupos();
    const totalPaginas=Math.max(1,Math.ceil(grupos.length/POR_PAGINA));
    conferenciaPagina=Math.min(totalPaginas,Math.max(1,conferenciaPagina));
    const pagina=grupos.slice((conferenciaPagina-1)*POR_PAGINA,conferenciaPagina*POR_PAGINA);
    const duplicados=conferenciaGrupos.filter(g=>g.length>1).length,selecionados=[...escolhas.keys()].length;
    const aArquivar=conferenciaGrupos.reduce((s,g)=>s+arquivaveis(g),0);
    $('#queima-mapa-resumo').innerHTML=(conferenciaRegistro?`Registro Procfit <strong>${H(conferenciaRegistro)}</strong> · `:'')+`<strong>${conferenciaGrupos.length}</strong> produto(s) para conferir · <strong>${duplicados}</strong> com mais de um mapa · <strong>${selecionados}</strong> escolhido(s)${aArquivar?` · <strong class="danger-text">${aArquivar}</strong> mapa(s) serão arquivados`:''}`;
    $('#queima-mapa-paginacao').textContent=`Página ${conferenciaPagina} de ${totalPaginas} · ${grupos.length} produto(s)${grupos.length!==conferenciaGrupos.length?' no filtro':''}`;
    $('#queima-mapa-anterior').disabled=conferenciaExecutando||conferenciaPagina<=1;
    $('#queima-mapa-proximo').disabled=conferenciaExecutando||conferenciaPagina>=totalPaginas;
    const aplicar=$('#queima-mapa-aplicar');aplicar.disabled=conferenciaExecutando||!selecionados;
    aplicar.textContent=selecionados?`Aplicar seleção (${selecionados})`:'Aplicar seleção';
    lista.innerHTML=pagina.length?pagina.map(g=>{
     const r=g[0],qid=idGrupo(g),algumSelecionavel=g.some(selecionavel);
     return `<article class="conf-grupo${g.length>1?' conf-grupo--duplicado':''}${escolhas.has(qid)?' conf-grupo--escolhido':''}"><header><div><strong>${H(r.descricao||'Descrição indisponível')}</strong><span class="second">${H(r.codigo_interno||r.ean||'—')} · Lote ${H(r.lote||'—')} · Validade ${H(dataBR(r.validade))} · Queima: ${H(r.quantidade_queima)} un. · Registro ${H(r.registro_queima||'—')}</span></div>${pill(g.length>1?`${g.length} mapas`:'1 mapa',g.length>1?'amber':'')}</header><div class="conf-opcoes">${g.map(x=>opcao(g,x)).join('')}${algumSelecionavel?`<label class="conf-opcao conf-opcao--nenhuma"><input type="radio" name="conf-${H(qid)}" value="" data-conf-grupo="${H(qid)}" ${escolhas.has(qid)?'':'checked'} ${conferenciaExecutando?'disabled':''}><span class="conf-info">Não mexer agora</span></label>`:'<p class="footer-hint">Só aparece em aba especial protegida: revise manualmente.</p>'}</div></article>`;
    }).join(''):`<p class="conf-vazio">${conferenciaGrupos.length?'Nenhum produto neste filtro.':'Não há itens pendentes. Os já conferidos saem desta lista.'}</p>`;
   };
   // V98: duplicados DENTRO do Queima (mesmo produto, lote e validade). Fica o aprovado ou o mais atual.
   let duplicadosQueima=[];
   const linhaDup=(r,fica)=>`<li class="${fica?'':'danger-text'}">${fica?'<strong>Fica</strong>':'Apaga'}: ${H(r.descricao)} · ${H(r.codigo_interno||r.ean||'—')} · Lote ${H(r.lote)} · Validade ${H(dataBR(r.validade))} · ${H(r.estado==='aprovado'?'Aprovado':'Pendente')} · lançado ${H(dtBR(r.criado_em))}${r.registro_queima?` · Registro ${H(r.registro_queima)}`:''}</li>`;
   const renderDuplicados=(mensagem='')=>{
    const bloco=$('#queima-dup-bloco');if(!bloco)return;
    const total=duplicadosQueima.reduce((s,g)=>s+g.apagar.length,0);
    if(!duplicadosQueima.length){bloco.innerHTML=mensagem?`<p class="notice">${H(mensagem)}</p>`:'';return;}
    bloco.innerHTML=`<div class="notice warn"><p><strong>${duplicadosQueima.length} produto(s) lançados em duplicidade no Queima</strong> (mesmo produto, lote e validade) · <strong>${total}</strong> lançamento(s) sobrando. Fica o <strong>aprovado</strong>; sem aprovado, fica o <strong>mais atual</strong>. Os outros são apagados só do Queima, com histórico; os mapas não mudam.</p>
     <details><summary>Ver duplicados</summary><ul class="conf-dup-lista">${duplicadosQueima.slice(0,200).map(g=>linhaDup(g.fica,true)+g.apagar.map(x=>linhaDup(x,false)).join('')).join('<li aria-hidden="true">—</li>')}</ul>${duplicadosQueima.length>200?'<p class="footer-hint">Mostrando os 200 primeiros.</p>':''}</details>
     <button type="button" class="primary" id="queima-dup-limpar" data-icon-keep-label ${conferenciaExecutando?'disabled':''}>Manter aprovado/mais atual e apagar ${total} duplicado(s)</button></div>`;
    $('#queima-dup-limpar').onclick=async()=>{
     if(conferenciaExecutando)return;
     if(!await confirmDialog('Apagar duplicados do Queima',`Apagar ${total} lançamento(s) duplicado(s) do Queima? Em cada produto fica o aprovado ou, se nenhum estiver aprovado, o mais atual. Os mapas não são alterados. Tudo fica registrado na auditoria.`))return;
     conferenciaExecutando=true;renderDuplicados();
     try{const r=await request('/queima/duplicados',{method:'POST',body:{confirmacao:true},timeout:120000,retries:0});
      toast(`${r.apagados} duplicado(s) apagado(s) do Queima.`);conferenciaExecutando=false;await mostrarConferencia(conferenciaRegistro);}
     catch(err){conferenciaExecutando=false;renderDuplicados();toast('Nada foi apagado ou a operação parou: '+err.message,true);}
    };
   };
   const carregarDuplicados=async()=>{
    try{duplicadosQueima=(await request('/queima/duplicados',{timeout:120000,retries:0})).grupos||[];renderDuplicados('Nenhum lançamento duplicado no Queima (mesmo produto, lote e validade).');}
    catch(err){duplicadosQueima=[];renderDuplicados('Não foi possível verificar duplicados no Queima: '+err.message);}
   };
   const mostrarConferencia=async(registro=conferenciaRegistro,{reiniciar=false}={})=>{
    conferenciaRegistro=registro;
    void carregarDuplicados();
    if(reiniciar){conferenciaPagina=1;escolhas.clear();$('#queima-mapa-busca').value='';$('#queima-mapa-filtro').value='todos';}
    $('#queima-mapa-resumo').textContent='Conferindo itens '+(registro?'do Registro Procfit '+registro:'do Queima')+'…';$('#queima-mapa-lista').innerHTML='';
    if(!modal.open)modal.showModal();
    try{
     const caminho='/queima/conferir-mapas'+(registro?'?registro='+encodeURIComponent(registro):'');
     const dados=(await request(caminho,{timeout:120000,retries:0})).resultado||{};
     const grupos=new Map();
     for(const r of dados.itens||[]){if(!grupos.has(r.queima_id))grupos.set(r.queima_id,[]);grupos.get(r.queima_id).push(r);}
     // Correspondência única já vinculada sai da fila; duplicidade continua até a escolha.
     conferenciaGrupos=[...grupos.values()].filter(g=>g.length>1||g[0].lancamento_id!==g[0].mapa_id);
     const existentes=new Set(conferenciaGrupos.map(idGrupo));for(const k of [...escolhas.keys()])if(!existentes.has(k))escolhas.delete(k);
     $('#queima-mapa-progress').textContent=dados.total>(dados.itens||[]).length?'A consulta atingiu o limite de resultados; filtre por Registro Procfit para ver todos.':'';
     renderConferencia();
    }catch(err){$('#queima-mapa-resumo').textContent='Falha na conferência: '+err.message;}
   };
   checkBtn.onclick=()=>mostrarConferencia('',{reiniciar:true});
   checkBtn.addEventListener('conferir-registro-xls',e=>mostrarConferencia(e.detail?.registro||'',{reiniciar:true}));
   $('#queima-mapa-fechar').onclick=()=>{if(!conferenciaExecutando)modal.close();};
   modal.addEventListener('cancel',e=>{if(conferenciaExecutando)e.preventDefault();});
   $('#queima-mapa-anterior').onclick=()=>{conferenciaPagina--;renderConferencia();$('#queima-mapa-lista').scrollTop=0;};
   $('#queima-mapa-proximo').onclick=()=>{conferenciaPagina++;renderConferencia();$('#queima-mapa-lista').scrollTop=0;};
   $('#queima-mapa-busca').oninput=()=>{conferenciaPagina=1;renderConferencia();};
   $('#queima-mapa-filtro').onchange=()=>{conferenciaPagina=1;renderConferencia();};
   $('#queima-mapa-sel-unicos').onclick=()=>{for(const g of conferenciaGrupos)if(g.length===1&&selecionavel(g[0]))escolhas.set(idGrupo(g),g[0].mapa_id);renderConferencia();};
   $('#queima-mapa-limpar').onclick=()=>{escolhas.clear();renderConferencia();};
   $('#queima-mapa-lista').onchange=e=>{
    const radio=e.target.closest('[data-conf-grupo]');if(!radio||conferenciaExecutando)return;
    if(radio.value)escolhas.set(radio.dataset.confGrupo,radio.value);else escolhas.delete(radio.dataset.confGrupo);
    const topo=$('#queima-mapa-lista').scrollTop;renderConferencia();$('#queima-mapa-lista').scrollTop=topo;
   };
   const aplicarEscolhas=async({confirmar=true}={})=>{
    if(conferenciaExecutando||!escolhas.size)return;
    const porId=new Map(conferenciaGrupos.map(g=>[idGrupo(g),g]));
    const itens=[...escolhas].filter(([q])=>porId.has(q)).map(([queima_id,mapa_id])=>({queima_id,mapa_id,excluir_outros:porId.get(queima_id).length>1}));
    const aArquivar=itens.reduce((s,i)=>s+arquivaveis(porId.get(i.queima_id)),0);
    if(confirmar&&!await confirmDialog('Aplicar seleção',`Vincular ${itens.length} produto(s) do Queima ao mapa escolhido${aArquivar?` e ARQUIVAR ${aArquivar} lançamento(s) de mapa não marcados (mesmo produto, lote e validade)`:''}? Nenhuma quantidade é descontada; o histórico registra tudo. Produtos sem escolha não mudam.`))return;
    conferenciaExecutando=true;renderConferencia();let vinculados=0,arquivados=0;const falhas=[];
    try{
     for(let i=0;i<itens.length;i+=LOTE){
      const parte=itens.slice(i,i+LOTE);
      $('#queima-mapa-progress').textContent=`Aplicando ${Math.min(i+LOTE,itens.length)} de ${itens.length}…`;
      try{const r=(await request('/queima/conferir-mapas/lote',{method:'POST',body:{itens:parte,confirmacao:true},timeout:65000,retries:0})).resultado||{};
       vinculados+=r.vinculados||0;arquivados+=r.arquivados||0;falhas.push(...(r.falhas||[]));}
      catch(err){falhas.push(...parte.map(p=>({queima_id:p.queima_id,erro:err.message})));}
     }
    }finally{
     conferenciaExecutando=false;
     for(const [q] of escolhas)if(!falhas.some(f=>f.queima_id===q))escolhas.delete(q);
     await mostrarConferencia(conferenciaRegistro);
     const nomes=falhas.slice(0,3).map(f=>(porId.get(f.queima_id)?.[0]?.descricao||'item')+': '+f.erro);
     $('#queima-mapa-progress').textContent=`${vinculados} produto(s) vinculado(s), ${arquivados} mapa(s) arquivado(s).`+(falhas.length?` ${falhas.length} falha(s) — continuam selecionadas para tentar de novo: ${nomes.join(' | ')}`:'');
     toast(falhas.length?`Conferência aplicada com ${falhas.length} falha(s). Veja no modal.`:`Conferência aplicada: ${vinculados} vinculado(s), ${arquivados} arquivado(s).`,!!falhas.length);
    }
   };
   $('#queima-mapa-aplicar').onclick=()=>aplicarEscolhas();
   // V96: um clique marca, em TODOS os produtos da conferência, o lançamento mais recente (mesmo funcionário ou
   // funcionários diferentes); os mais antigos serão arquivados. Cancelar deixa a seleção marcada para revisão.
   $('#queima-mapa-auto').onclick=async()=>{
    if(conferenciaExecutando||!conferenciaGrupos.length)return;
    let n=0;for(const g of conferenciaGrupos){const m=maisRecente(g);if(m){escolhas.set(idGrupo(g),m);n++;}}
    if(!n){toast('Nenhum produto pode ser escolhido automaticamente (só aparecem em abas especiais).',true);return;}
    $('#queima-mapa-filtro').value='todos';$('#queima-mapa-busca').value='';conferenciaPagina=1;renderConferencia();
    const aArquivar=conferenciaGrupos.reduce((s,g)=>s+arquivaveis(g),0);
    if(!await confirmDialog('Conferir automaticamente',`Foi marcado o lançamento MAIS RECENTE de ${n} produto(s), seja do mesmo funcionário ou de funcionários diferentes.${aArquivar?` ${aArquivar} lançamento(s) mais antigo(s) serão ARQUIVADOS.`:''} Nenhuma quantidade é descontada. Aplicar agora? Se cancelar, a seleção fica marcada para você revisar.`)){
     $('#queima-mapa-progress').textContent='Seleção automática marcada: revise e use "Aplicar seleção".';return;}
    await aplicarEscolhas({confirmar:false});
   };   const recuperarDialog=$('#queima-recuperacao-dialog');
   const mostrarRecuperacao=async()=>{
    const resumo=$('#queima-recuperacao-resumo'),lista=$('#queima-recuperacao-lista');
    if(!recuperarDialog.open)recuperarDialog.showModal();
    resumo.textContent='Verificando histórico de correções antigas…';lista.innerHTML='';
    try{
     const resposta=await request('/queima/recuperar-conferencia-antiga',{timeout:120000,retries:0});
     const itens=resposta.resultado?.itens||[];
     resumo.textContent=`${itens.length} lançamento(s) encontrado(s) no histórico. Apenas registros sem alterações posteriores podem ser restaurados.`;
     lista.innerHTML=itens.length?`<table><thead><tr><th>Mapa</th><th>EAN / lote</th><th>Validade</th><th>Quantidade atual</th><th>Quantidade a recuperar</th><th>Ação</th></tr></thead><tbody>${itens.map(r=>`<tr><td>${H(r.mapa_nome||'—')}</td><td>${H(r.ean||'—')} · ${H(r.lote||'—')}</td><td>${H(dataBR(r.validade))}</td><td>${H(r.quantidade_atual??'—')}</td><td>${H(r.quantidade_movida??'—')}</td><td>${r.pode_recuperar?`<button type="button" class="btn-outline" data-restaurar-antigo="${H(r.auditoria_id)}">Revisar e restaurar</button>`:'<span class="footer-hint">Bloqueado: registro alterado ou sem evidência suficiente</span>'}</td></tr>`).join('')}</tbody></table>`:'<p>Não foram encontradas correções antigas elegíveis para análise.</p>';
    }catch(err){resumo.textContent='Falha na consulta histórica: '+err.message;}
   };
   $('#queima-recuperar-antigo').onclick=mostrarRecuperacao;
   $('#queima-recuperacao-fechar').onclick=()=>recuperarDialog.close();
   $('#queima-recuperacao-lista').onclick=async e=>{
    const botao=e.target.closest('[data-restaurar-antigo]');if(!botao)return;
    const id=Number(botao.dataset.restaurarAntigo);
    if(!await confirmDialog('Restaurar lançamento retirado',`Restaurar somente a quantidade descontada pela conferência antiga deste registro? O produto continuará no Queima e a operação será registrada no histórico.`))return;
    botao.disabled=true;
    try{await request('/queima/recuperar-conferencia-antiga',{method:'POST',body:{auditoria_id:id,confirmacao:true},timeout:120000});toast('Quantidade do mapa restaurada sem alterar o Queima.');await mostrarRecuperacao();}
    catch(err){toast('Recuperação não permitida: '+err.message,true);botao.disabled=false;}
   };
   const file=$('#queima-xls-file'),dlg=$('#queima-import-dialog'),confirm=$('#queima-import-confirm');let preparado=null;
   $('#queima-import-open').onclick=()=>file.click();
   $('#queima-import-cancel').onclick=()=>dlg.close();
   file.onchange=async()=>{const selected=file.files?.[0];file.value='';if(!selected)return;
    try{
      const dados=await lerArquivoQueimaOds(selected),hoje=nowBrISO();
      const limite=limiteMinimoQueima(hoje);
      const vencidos=dados.itens.filter(r=>r.validade<hoje);
      const prazoInsuficiente=dados.itens.filter(r=>r.validade>=hoje&&prazoInsuficienteParaQueima(r.validade,hoje));
      const validos=dados.itens.filter(r=>!prazoInsuficienteParaQueima(r.validade,hoje));
      if(dados.itens.length>3000)throw new Error('Arquivo com mais de 3000 linhas. Divida o relatório.');
      preparado=dados;
      $('#queima-import-summary').textContent=`Registro ${dados.registro} · ${dados.itens.length} linha(s) · ${validos.length} apta(s) (validade mínima ${dataBR(limite)}) · ${vencidos.length} vencida(s) · ${prazoInsuficiente.length} com menos de 7 dias, todas ignoradas. Motivo 4. A aprovação e os dados da gôndola ficam para depois.`;
      const primeiras=dados.itens.slice(0,40);
      $('#queima-import-preview').innerHTML=`<div class="table-wrap"><table><thead><tr><th>Linha</th><th>Produto</th><th>Descrição</th><th>Lote</th><th>Validade</th><th>Qtd.</th><th>Situação</th></tr></thead><tbody>${primeiras.map(x=>`<tr><td>${x.linha}</td><td>${H(x.codigo_interno||x.ean)}</td><td>${H(x.descricao)}</td><td>${H(x.lote)}</td><td>${dataBR(x.validade)}</td><td>${x.quantidade}</td><td>${x.validade<hoje?pill('Vencido · ignorar','red'):prazoInsuficienteParaQueima(x.validade,hoje)?pill('Menos de 7 dias · ignorar','red'):pill('Validar no catálogo','green')}</td></tr>`).join('')}</tbody></table></div>${dados.itens.length>40?`<p>Exibindo 40 de ${dados.itens.length} linhas. A importação considerará todas as linhas.</p>`:''}`;
      confirm.disabled=!validos.length;dlg.showModal();
    }catch(err){preparado=null;toast('Não foi possível ler o ODS: '+err.message,true);}
   };
   confirm.onclick=async()=>{if(!preparado)return;confirm.disabled=true;
    try{const {registro,itens}=preparado;
      // V96: envia em partes de 150 linhas (antes, até 3000 numa chamada só → "tempo excedido").
      // Repetir é seguro: a função ignora linhas do mesmo Registro já importadas (contam como "já importado").
      const TAMANHO_PARTE=150,partes=[];for(let i=0;i<itens.length;i+=TAMANHO_PARTE)partes.push(itens.slice(i,i+TAMANHO_PARTE));
      const r={};const somar=x=>{for(const [k,v] of Object.entries(x||{}))if(typeof v==='number'&&k!=='total')r[k]=(r[k]||0)+v;};
      for(let n=0;n<partes.length;n++){
        $('#queima-import-summary').textContent=`Importando parte ${n+1} de ${partes.length} (${Math.min((n+1)*TAMANHO_PARTE,itens.length)} de ${itens.length} linhas)… Não feche esta janela.`;
        try{const res=await request('/queima/importar-xls',{method:'POST',body:{registro,itens:partes[n]},timeout:65000,retries:0});somar(res.resultado);}
        catch(err){throw new Error(`parte ${n+1} de ${partes.length} (linhas ${partes[n][0].linha}–${partes[n].at(-1).linha}): ${err.message}. As partes anteriores já foram gravadas; repetir a importação é seguro (linhas já importadas são ignoradas)`);}
      }
      dlg.close();preparado=null;
      toast(`Registro ${registro}: ${r.importados||0} lançado(s); ${r.ignorados_vencidos||0} vencido(s), ${r.ignorados_prazo_insuficiente||0} com menos de 7 dias, ${r.ignorados_duplicados||0} já importado(s), ${r.ignorados_sem_catalogo||0} sem catálogo, ${r.ignorados_formula_especial||0} Fórmula(s) Especial(is), ${r.ignorados_abas_especiais||0} de abas especiais e ${r.ignorados_invalidos||0} inválidos ignorados.`);
      await renderRoute(state.route);
      // Conferência automática SOMENTE do registro importado; não movimenta nem exclui mapas.
      const conferir=$('#queima-conferir-mapas');
      if(conferir)conferir.dispatchEvent(new CustomEvent('conferir-registro-xls',{detail:{registro}}));
    }catch(err){toast('Falha na importação: '+err.message,true);$('#queima-import-summary').textContent='Importação não confirmada: '+err.message+' Confira o Registro antes de repetir.';}
    finally{confirm.disabled=false;}
   };
 }
 apply();
}
  return generic(...args);
}
