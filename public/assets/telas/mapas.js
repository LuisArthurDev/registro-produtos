/* Tela "mapas" — separada de app.js na V93, com o código da tela INALTERADO.
 * As dependências chegam do app.js por parâmetro (mesmo padrão de organizacao-secoes.js e visualizacao.js).
 * Lista gerada por análise de escopo: só constantes e funções do app.js, nunca variáveis mutáveis. */
// V127: Fórmula Especial bloqueia pelo EAN e por QUALQUER EAN do mesmo Código Interno.
export function formulasBloqueadas(atual){
  const eans=new Set((atual?.eans||[]).map(String)),codigos=new Set((atual?.codigos||[]).map(String));
  const semZeros=v=>String(v??'').trim().replace(/^0+(?=\d)/,'');
  return r=>eans.has(String(r.ean))||(!!semZeros(r.codigoInterno??r.codigo_interno)&&codigos.has(semZeros(r.codigoInterno??r.codigo_interno)));
}
export function telaMapas(ctx, ...args) {
  const { $, H, ITENS_POR_PARTE_PADRAO, abrirNovoLancamento, baixarArquivoBinario, carregarTodasPaginas, conciliarMapaComEstoque, confirmDialog, copiarListaProcfit, dataBR, dtBR, exportCsv, filtrarMapasParaConferencia, gerarTxtProcfit, getMaps, header, isAdmin, mapsTable, mesReferenciaMapa, montarListaProcfit, newId, nomesMapasComFuncionariosAtivos, nowBrISO, opcoesMesesMapa, openMapEdit, prazoInsuficienteParaQueima, printableTable, renderRoute, request, solicitarRegistroQueima, special, staffList, state, statusVal, table, toast, urlWithLoja } = ctx;
async function mapas(forced=''){
 const rows=await getMaps(forced),tipo=forced==='Estoque'?[]:await nomesMapasComFuncionariosAtivos(rows);
 try{const sinal=await request('/mapas/sinalizacoes-queima',{timeout:120000,retries:0});state.mapaEmQueima=new Set((sinal.mapa_ids||[]).map(String));state.mapaEmQueimaDisponivel=true;}catch(err){console.warn('Não foi possível carregar badges Queima:',err.message);state.mapaEmQueima=new Set();state.mapaEmQueimaDisponivel=false;toast('Não foi possível consultar os produtos no Queima. O filtro ficará indisponível até atualizar.',true);}
 const isStock=forced==='Estoque',able=isAdmin();let page=0,selected=new Set(),filtered=[],grupoMapaAtivo='funcionarios';
 const ehMapaEspecial=r=>special.includes(String(r.mapa_nome||''))||special.includes(String(r.tipo_mapa||''))||String(r.tipo_mapa||'').toLowerCase()==='especial';
 const title=isStock?'Estoque':'Mapa de Validade';
 const head=header(title,isStock?'Produtos armazenados antes de irem à seção.':'Mapas de todos os meses; o mês do mapa é o mês seguinte ao lançamento (ex.: novembro lançado em outubro).',
 `${!isStock?'<button type="button" class="primary" id="map-novo">Novo lançamento</button>':''}<button class="btn-outline" id="map-print" type="button">Imprimir mapa</button><button class="btn-outline" id="map-csv" type="button">Exportar CSV</button>${!isStock?'<button class="btn-outline" id="map-copy-procfit" data-icon-keep-label type="button" title="Conferir com estoque e copiar os itens corrigidos para o Conector Procfit" aria-label="Copiar para Procfit após conferência com estoque">Copiar para Procfit</button><button class="btn-outline" id="map-txt" data-acao-principal data-icon-keep-label type="button" aria-label="Gerar TXT Procfit" title="Gerar TXT para a Importação de dados do Procfit, em partes de até 80 produtos">Gerar TXT Procfit</button><label class="checkbox-label" title="Gera um único TXT com todos os produtos, sem dividir em partes"><input type="checkbox" id="map-txt-unico"> Arquivo único</label>':''}`);
 $('#content').innerHTML=head+(isStock?'':`<div class="page-subnav compare-tabs" role="tablist" aria-label="Mapa e conferência"><button id="map-tab-list" type="button" class="btn-outline" role="tab" aria-selected="true">Mapa de Validade</button><button id="map-tab-compare" type="button" class="btn-outline" role="tab" aria-selected="false">Conferir com estoque</button></div>`)+`<section class="card card-pad" id="map-main-card">${!isStock?`<div class="page-subnav compare-tabs map-group-tabs" role="tablist" aria-label="Separar mapas por tipo"><button type="button" id="map-group-staff" class="btn-outline" role="tab" aria-selected="true">Funcionários</button><button type="button" id="map-group-special" class="btn-outline" role="tab" aria-selected="false">Abas especiais</button></div>`:''}<div class="filter-row map-primary-filters">
 <input id="map-search" class="wide" aria-label="Buscar produto ou EAN" placeholder="Produto, EAN ou código interno">
 <input id="map-lot" placeholder="Lote" aria-label="Filtrar lote">
 ${!isStock&&able?`<select id="map-owner"><option value="">Todos os mapas</option>${tipo.map(x=>`<option value="${H(x)}">${H(x)}</option>`).join('')}</select>`:''}
 <select id="map-status"><option value="">Todas as situações</option><option value="Vencido">Retirar / vencido</option><option value="A vencer">A vencer</option><option value="Vendável">Vendável</option></select>
 ${!isStock?`<label>Situação no Queima <select id="map-queima-status" aria-label="Filtrar produtos que estão ou não estão no Queima" ${state.mapaEmQueimaDisponivel?'':'disabled title="Não foi possível consultar o Queima; atualize a página"'}><option value="">Todos</option><option value="sim">No Queima</option><option value="nao">Fora do Queima</option></select></label>`:''} ${!isStock?`<label>Possíveis duplicidades <select id="map-duplicados" aria-label="Filtrar produtos repetidos por EAN, lote e validade"><option value="">Todos</option><option value="sim">Repetidos</option><option value="nao">Não repetidos</option></select></label>`:''}
 </div><div class="filter-row map-secondary-filters"><label>Mês do mapa <select id="map-month" aria-label="Filtrar mês de referência do mapa (mês seguinte ao lançamento)" title="Exemplo: mapa de novembro lançado em outubro"><option value="">Todos os meses</option>${opcoesMesesMapa(rows,r=>mesReferenciaMapa(r.mes_lancamento))}</select></label><label>Mês lançado <select id="map-launch-month" aria-label="Filtrar mês em que o mapa foi lançado"><option value="">Todos os lançamentos</option>${opcoesMesesMapa(rows,r=>String(r.mes_lancamento||'').slice(0,7))}</select></label><label>Validade a partir de <input type="date" id="map-valid-from" class="filter-date"></label>
 <label>Validade até <input type="date" id="map-valid-to" class="filter-date"></label>
 <label>Linhas por página <select id="map-size"><option>15</option><option>25</option><option>50</option></select></label>
 <button class="btn-outline" id="map-clear" type="button">Limpar filtros</button><button class="btn-outline" id="reload-maps" type="button">Atualizar</button></div>
 ${isStock?'<div class="page-subnav"><button id="stock-all" class="btn-outline" type="button" aria-pressed="true">Estoque atual</button><button id="stock-expired" class="btn-outline" type="button" aria-pressed="false">Vencidos do Estoque</button></div>':''}<div class="panel-actions">${able?'<label class="toolbar-checkbox"><input id="map-select-all" type="checkbox"> Selecionar todos da lista</label><button class="btn-outline" id="map-to-queima" type="button">Lançar na Queima</button><button class="btn-outline" id="map-to-vencidos" type="button">Mover para Vencidos</button><button class="btn-outline" id="map-unselect" type="button">Limpar seleção</button><button class="btn-outline" id="map-formula-on" type="button" data-icon-keep-label disabled>Marcar Fórmulas Especiais</button><button class="btn-outline" id="map-formula-off" type="button" data-icon-keep-label disabled>Desmarcar Fórmulas Especiais</button>'+(isStock?'<button class="btn-outline" id="stock-select-filtered" data-icon-keep-label type="button">Selecionar todos filtrados</button><button class="primary" id="stock-descend-selected" data-icon-keep-label type="button" disabled>Descer selecionados para o mapa</button>':'<button class="btn-outline" id="map-select-filtered" data-icon-keep-label type="button">Selecionar todos filtrados</button><button class="btn-outline" id="map-transfer-bulk" data-icon-keep-label type="button" disabled title="Transferir itens selecionados para outro funcionário">Transferir selecionados</button><button class="btn-outline danger-text" id="map-delete-filtered" data-icon-keep-label type="button" disabled>Excluir em lote</button>'):''}</div>
 <p class="footer-hint" id="map-counter"></p><div id="maps-table"></div><div class="pager"><button id="map-prev" class="btn-outline" type="button">Anterior</button><span id="map-page-label"></span><button id="map-next" class="btn-outline" type="button">Próxima</button></div></section>`+(isStock?'':`<section id="map-compare-section" class="card card-pad" hidden><h2>Conferência do mapa com o estoque importado</h2><p class="footer-hint">Usa os saldos do ODS já importado em <strong>Controle de Estoque / Saldo Procfit</strong>. Considera apenas os mapas dos funcionários e a aba especial <strong>Estoque</strong>; não inclui Termolabil, Psicotropicos e Antibioticos. Não altera nenhuma quantidade dos mapas. O saldo do produto é distribuído entre os lotes, começando pela validade mais próxima.</p><div class="filter-row"><label>Mês do mapa <input id="compare-month" type="month" aria-label="Mês para comparar ao estoque"></label><label>Itens por página <select id="compare-size"><option>25</option><option>50</option><option>100</option></select></label><button class="btn-outline" id="compare-refresh" type="button">Reconsultar estoque</button><button class="btn-outline" id="compare-txt" type="button" data-icon-keep-label aria-label="Gerar TXT Procfit" title="Gerar TXT com a quantidade corrigida para a Importação de dados do Procfit">Gerar TXT Procfit</button><label class="checkbox-label" title="Gera um único TXT com todos os produtos, sem dividir em partes"><input type="checkbox" id="compare-txt-unico"> Arquivo único</label><button class="btn-outline" id="compare-copy-procfit" data-icon-keep-label type="button" title="Copiar os itens conferidos com quantidade corrigida">Copiar para Conector Procfit — v1.0</button></div><div id="compare-notice" class="notice">Selecione o mês do mapa para comparar com o saldo importado.</div><div id="compare-filtros" class="notice warn compare-filtros" role="status" hidden><span id="compare-filtros-texto"></span><button class="btn-outline" id="compare-limpar-filtros" type="button">Limpar filtros do Mapa</button></div><div id="compare-summary" class="compare-summary" aria-live="polite"></div><div id="compare-table"></div><div class="pager"><button id="compare-prev" class="btn-outline" type="button">Anterior</button><span id="compare-page"></span><button id="compare-next" class="btn-outline" type="button">Próxima</button></div></section>`);

 // Transferência individual: reutiliza a RPC validada e auditada já usada em Funcionários.
 // Origem e destino são identificadores de conta, nunca nomes informados pelo navegador.
 if(!isStock&&able){
  const dlg=document.createElement('dialog');dlg.id='map-transfer-item-dialog';dlg.className='dialog';
  dlg.setAttribute('aria-labelledby','map-transfer-item-title');
  dlg.innerHTML=`<form class="dialog-inner" id="map-transfer-item-form">
    <h2 id="map-transfer-item-title">Transferir item do Mapa de Validade</h2>
    <p id="map-transfer-item-description" class="footer-hint"></p>
    <label>Funcionário de destino<select id="map-transfer-item-target" required><option value="">Selecione um funcionário</option></select></label>
    <p id="map-transfer-item-error" class="notice warn" hidden role="alert"></p>
    <div class="dialog-actions"><button type="button" class="btn-outline" id="map-transfer-item-cancel">Cancelar</button><button type="submit" class="primary" id="map-transfer-item-confirm">Confirmar transferência</button></div>
   </form>`;
  $('#content').append(dlg);
  dlg.addEventListener('close',()=>dlg.remove());
  $('#map-transfer-item-cancel').onclick=()=>dlg.close();
  let itemTransferencia=null,origemTransferencia=null;
  const abrirTransferencia=async reg=>{
   itemTransferencia=reg;origemTransferencia=null;
   const select=$('#map-transfer-item-target');select.innerHTML='<option value="">Carregando funcionários...</option>';
   $('#map-transfer-item-error').hidden=true;
   $('#map-transfer-item-description').textContent=`${reg.descricao||reg.ean} · EAN ${reg.ean} · Lote ${reg.lote} · ${reg.quantidade} unidade(s) · Atual: ${reg.mapa_nome}`;
   dlg.showModal();
   try{
    const funcionarios=await staffList();
    const origem=funcionarios.find(u=>u.perfil==='funcionario'&&(reg.funcionario_id?String(u.id)===String(reg.funcionario_id):u.nome===reg.mapa_nome));
    if(!origem&&reg.mapa_nome!=='Sem responsável')throw new Error('O responsável atual não foi localizado no cadastro. Use a tela Funcionários para conferir a titularidade.');
    origemTransferencia=origem?.id||'flutuando';
    const destinos=funcionarios.filter(u=>u.perfil==='funcionario'&&u.ativo===true&&!u.excluido_em&&u.id!==origemTransferencia);
    select.innerHTML='<option value="">Selecione um funcionário</option>'+destinos.map(u=>`<option value="${H(u.id)}">${H(u.nome)}</option>`).join('');
    if(!destinos.length)throw new Error('Não há outro funcionário ativo disponível para receber este item.');
   }catch(e){$('#map-transfer-item-error').textContent=e.message;$('#map-transfer-item-error').hidden=false;select.innerHTML='<option value="">Indisponível</option>';}
  };
  $('#map-transfer-item-form').onsubmit=async e=>{
   e.preventDefault();const destino=$('#map-transfer-item-target').value,reg=itemTransferencia;
   if(!reg||!origemTransferencia||!destino||destino===origemTransferencia)return;
   const target=state.staff.find(u=>u.id===destino);
   if(!target||target.ativo!==true)return toast('Escolha um funcionário ativo.',true);
   if(!await confirmDialog('Confirmar transferência',`Transferir somente o lançamento ${reg.ean}, lote ${reg.lote}, de ${reg.mapa_nome} para ${target.nome}? A quantidade, validade e mês de lançamento serão preservados.`))return;
   const btn=$('#map-transfer-item-confirm');btn.disabled=true;$('#map-transfer-item-error').hidden=true;
   try{
    const r=await request('/usuarios/transferir',{method:'POST',body:{origem:origemTransferencia,destino,mes:'',secao:'',todos:false,ids:[reg.id]}});
    if(r.quantidade!==1)throw new Error('A transferência não retornou um item transferido. Confira a listagem.');
    dlg.close();toast(`Item transferido para ${target.nome}.`);await renderRoute('mapas');
   }catch(err){$('#map-transfer-item-error').textContent=err.message;$('#map-transfer-item-error').hidden=false;}
   finally{if(btn.isConnected)btn.disabled=false;}
  };
  // Transferência em lote no mapa: cada origem é validada individualmente pela RPC auditada.
  $('#map-transfer-bulk').onclick=async()=>{
   const itens=filtered.filter(r=>selected.has(r.id));
   if(!itens.length)return toast('Selecione itens na aba Funcionários.',true);
   if(itens.some(r=>ehMapaEspecial(r)))return toast('Transfira somente mapas de funcionários. Abas especiais não são elegíveis.',true);
   if(itens.length>10000)return toast('Selecione até 10.000 registros por operação.',true);
   const painel=document.createElement('dialog');painel.className='dialog';painel.id='map-transfer-bulk-dialog';
   painel.innerHTML=`<form class="dialog-inner" id="map-transfer-bulk-form"><h2>Transferir lançamentos selecionados</h2>
    <p id="map-transfer-bulk-info" class="footer-hint">${itens.length} registro(s), incluindo outras páginas. A quantidade, validade, lote e mês serão preservados.</p>
    <label>Funcionário de destino<select required name="destino"><option value="">Carregando funcionários...</option></select></label>
    <p class="notice warn" id="map-transfer-bulk-error" hidden role="alert"></p>
    <div class="dialog-actions"><button class="btn-outline" type="button" id="map-transfer-bulk-cancel">Cancelar</button><button class="primary" type="submit">Transferir ${itens.length} item(ns)</button></div></form>`;
   $('#content').append(painel);painel.addEventListener('close',()=>painel.remove());
   const form=painel.querySelector('form'),erro=painel.querySelector('#map-transfer-bulk-error'),select=form.elements.destino;
   painel.querySelector('#map-transfer-bulk-cancel').onclick=()=>painel.close();
   painel.showModal();let funcionarios=[];
   try{
    funcionarios=await staffList();
    const ativos=funcionarios.filter(u=>u.perfil==='funcionario'&&u.ativo===true&&!u.excluido_em);
    if(!ativos.length)throw new Error('Nenhum funcionário ativo disponível.');
    select.innerHTML='<option value="">Selecione um funcionário</option>'+ativos.map(u=>`<option value="${H(u.id)}">${H(u.nome)}</option>`).join('');
   }catch(e){erro.hidden=false;erro.textContent=e.message;select.innerHTML='<option value="">Indisponível</option>';}
   form.onsubmit=async e=>{
    e.preventDefault();const destino=select.value,target=funcionarios.find(u=>u.id===destino);
    if(!target||target.ativo!==true)return;
    const origens=new Map();
    for(const r of itens){
     const origem=funcionarios.find(u=>u.perfil==='funcionario'&&(r.funcionario_id?String(u.id)===String(r.funcionario_id):u.nome===r.mapa_nome));
     if(!origem&&r.mapa_nome!=='Sem responsável'){erro.hidden=false;erro.textContent=`Origem não identificada para EAN ${r.ean}, mapa ${r.mapa_nome}.`;return;}
     const origemId=origem?.id||'flutuando';
     if(origemId===destino){erro.hidden=false;erro.textContent='A seleção contém itens já atribuídos ao destino. Retire-os da seleção antes de continuar.';return;}
     if(!origens.has(origemId))origens.set(origemId,[]);
     origens.get(origemId).push(r.id);
    }
    if(!await confirmDialog('Transferir em lote',`Transferir ${itens.length} lançamento(s) de ${origens.size} origem(ns) para ${target.nome}? Cada lote ficará registrado no histórico.`))return;
    const btn=form.querySelector('[type=submit]');btn.disabled=true;select.disabled=true;let feitos=0;
    painel.querySelector('#map-transfer-bulk-cancel').disabled=true;
    painel.oncancel=e=>e.preventDefault();
    try{
     for(const [origem,ids] of origens){for(let i=0;i<ids.length;i+=500){
      const parte=ids.slice(i,i+500);painel.querySelector('#map-transfer-bulk-info').textContent=`Transferindo ${feitos} de ${itens.length} registro(s)...`;
      const r=await request('/usuarios/transferir',{method:'POST',body:{origem,destino,mes:'',secao:'',todos:false,ids:parte},retries:0,timeout:58000});
      if(Number(r.quantidade)!==parte.length)throw new Error(`O servidor confirmou ${r.quantidade} de ${parte.length} itens. Confira o histórico.`);
      feitos+=parte.length;
     }}
     painel.close();toast(`${feitos} lançamento(s) transferido(s) para ${target.nome}.`);await renderRoute('mapas');
    }catch(err){erro.hidden=false;erro.textContent=`${feitos} item(ns) confirmados antes da interrupção. ${err.message} Atualize a tela antes de repetir a operação.`;
     // Não permita reenviar uma seleção potencialmente alterada sem nova consulta.
     btn.disabled=true;select.disabled=true;const c=painel.querySelector('#map-transfer-bulk-cancel');c.disabled=false;c.textContent='Fechar e atualizar';c.onclick=()=>{painel.close();void renderRoute('mapas');};painel.oncancel=null;
    }
   };
  };
  $('#maps-table').addEventListener('click',e=>{const bt=e.target.closest('[data-transfer-map]');if(!bt)return;const reg=rows.find(x=>x.id===bt.dataset.transferMap);if(reg)void abrirTransferencia(reg);});
 }
 const paged=()=>filtered.slice(page*Number($('#map-size').value),(page+1)*Number($('#map-size').value));
 const draw=()=>{
  page=Math.min(page,Math.max(0,Math.ceil(filtered.length/Number($('#map-size').value))-1));
  $('#maps-table').innerHTML=mapsTable(paged(),{actions:able,selectable:able});
  for(const cb of document.querySelectorAll('[data-check-map]'))cb.checked=selected.has(cb.dataset.checkMap);
  $('#map-prev').disabled=page===0;$('#map-next').disabled=(page+1)*Number($('#map-size').value)>=filtered.length;
  if($('#map-select-all')){$('#map-select-all').checked=filtered.length>0&&filtered.every(x=>selected.has(x.id));$('#map-select-all').indeterminate=filtered.some(x=>selected.has(x.id))&&!$('#map-select-all').checked;}
  $('#map-page-label').textContent=`Página ${page+1} de ${Math.max(1,Math.ceil(filtered.length/Number($('#map-size').value)))}`;
  $('#map-counter').textContent=`${filtered.length} registro(s) · ${filtered.reduce((n,r)=>n+Number(r.quantidade||0),0)} unidade(s) · ${selected.size} selecionado(s)`;
  for(const id of ['map-formula-on','map-formula-off'])if($('#'+id))$('#'+id).disabled=!selected.size;
  const mover=$('#map-transfer-bulk');if(mover)mover.disabled=!filtered.some(r=>selected.has(r.id)&&!ehMapaEspecial(r));
  const apagar=$('#map-delete-filtered');
  if(apagar)apagar.disabled=apagar.dataset.excluindo==='1'||!filtered.some(r=>selected.has(r.id));
  const descida=$('#stock-descend-selected');
  if(descida){const validos=[...selected].filter(id=>rows.some(r=>r.id===id&&Number(r.quantidade)>0&&r.tipo_mapa==='Estoque'));
    descida.disabled=!validos.length;descida.textContent=validos.length?`Descer ${validos.length} selecionado(s) para mapa`:'Descer selecionados para o mapa';}

 };
 const chaveDuplicidadeMapa=r=>[r.ean,String(r.lote||'').trim().toUpperCase(),String(r.validade||'').slice(0,10)].join('|');
 const frequenciaMapa=new Map();
 for(const reg of rows){const chave=chaveDuplicidadeMapa(reg);frequenciaMapa.set(chave,(frequenciaMapa.get(chave)||0)+1);}
 // ignorarMesLancamento: a Conferência tem o próprio mês (compare-month) e não pode
 // somar o filtro "mês de lançamento" do Mapa; meses diferentes zeravam a conferência.
 const filtrarMapaLinhas=(incluirAba=true,{ignorarMesLancamento=false}={})=>{const q=$('#map-search').value.toLowerCase().trim(),l=$('#map-lot').value.toLowerCase().trim(),st=$('#map-status').value,owner=$('#map-owner')?.value||forced,
 m=$('#map-month').value,lancamento=ignorarMesLancamento?'':$('#map-launch-month').value,v1=$('#map-valid-from').value,v2=$('#map-valid-to').value,queima=state.mapaEmQueimaDisponivel?($('#map-queima-status')?.value||''):'',duplicados=$('#map-duplicados')?.value||'';
  return rows.filter(r=>(!incluirAba||isStock||(grupoMapaAtivo==='especiais'?ehMapaEspecial(r):!ehMapaEspecial(r)))&&(!owner||r.mapa_nome===owner)&&(!st||statusVal(r.validade,r.secao,!!state.mapaEmQueima?.has(String(r.id)))[0]===st)
   &&(!queima||(queima==='sim' ? state.mapaEmQueima.has(String(r.id)) : !state.mapaEmQueima.has(String(r.id))))&&(!duplicados||(duplicados==='sim'?(frequenciaMapa.get(chaveDuplicidadeMapa(r))||0)>1:(frequenciaMapa.get(chaveDuplicidadeMapa(r))||0)===1))&&(!m||mesReferenciaMapa(r.mes_lancamento)===m)&&(!lancamento||String(r.mes_lancamento||'').slice(0,7)===lancamento)&&(!v1||r.validade>=v1)&&(!v2||r.validade<=v2)
   &&(!l||String(r.lote).toLowerCase().includes(l))&&(!q||[r.ean,r.codigoInterno,r.descricao,r.secao].join(' ').toLowerCase().includes(q)));
 };
 const apply=()=>{filtered=filtrarMapaLinhas(true);page=0;draw();};
 // As abas reutilizam os mesmos filtros e operações. Apenas a origem dos mapas muda.
 // O responsável exibido no seletor acompanha o conjunto atual e não mistura abas especiais.
 const atualizarListaMapas=()=>{
  const seletor=$('#map-owner');if(!seletor)return;
  const anterior=seletor.value;
  const nomes=grupoMapaAtivo==='especiais'
   ?[...new Set(rows.filter(ehMapaEspecial).map(r=>r.mapa_nome).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'))
   :tipo.filter(nome=>!special.includes(nome));
  seletor.innerHTML='<option value="">Todos os mapas</option>'+nomes.map(nome=>`<option value="${H(nome)}">${H(nome)}</option>`).join('');
  if(nomes.includes(anterior))seletor.value=anterior;
 };
 if(!isStock){
  const mudarGrupoMapa=grupo=>{
   if(grupo===grupoMapaAtivo)return;
   grupoMapaAtivo=grupo;
   selected.clear();atualizarListaMapas();
   $('#map-group-staff').setAttribute('aria-selected',String(grupo==='funcionarios'));
   $('#map-group-special').setAttribute('aria-selected',String(grupo==='especiais'));
   apply();
  };
  $('#map-group-staff').onclick=()=>mudarGrupoMapa('funcionarios');
  $('#map-group-special').onclick=()=>mudarGrupoMapa('especiais');
  atualizarListaMapas();
 }
 for(const id of ['map-search','map-lot','map-status','map-queima-status','map-duplicados','map-owner','map-month','map-launch-month','map-valid-from','map-valid-to'])$('#'+id)?.addEventListener('input',apply);
 $('#map-size').onchange=()=>{page=0;draw();};
 $('#map-clear').onclick=()=>{for(const id of ['map-search','map-lot','map-status','map-queima-status','map-duplicados','map-owner','map-month','map-launch-month','map-valid-from','map-valid-to']){const el=$('#'+id);if(el)el.value='';}selected.clear();apply();};
 $('#map-prev').onclick=()=>{if(page){page--;draw();}};$('#map-next').onclick=()=>{if((page+1)*Number($('#map-size').value)<filtered.length){page++;draw();}};
 $('#map-main-card').addEventListener('rv:filtros-restaurados',e=>{const p=Number(e.detail?.paginas?.['map-page-label']);if(p>0){page=Math.min(p-1,Math.max(0,Math.ceil(filtered.length/Number($('#map-size').value))-1));draw();}} ,{once:true});
 $('#reload-maps').onclick=()=>renderRoute(state.route);
 $('#map-print').onclick=()=>printableTable('#maps-table',()=>mapsTable(filtered,{actions:false}));
 $('#map-csv').onclick=()=>exportCsv('mapa-'+nowBrISO()+'.csv',['Mapa','EAN','Codigo interno','Descricao','Lote','Validade','Quantidade','Mes lancamento','Situacao'],filtered.map(r=>[r.mapa_nome,r.ean,r.codigoInterno,r.descricao,r.lote,r.validade,r.quantidade,String(r.mes_lancamento).slice(0,7),statusVal(r.validade,r.secao,!!state.mapaEmQueima?.has(String(r.id)))[0]]));
 const copiarProcfit=async(registros)=>{
  let bloqueados;
  try{
    // Revalidar antes de copiar. Se outro administrador acabou de marcar
    // Fórmula Especial, nenhuma linha com o EAN pode escapar via cache.
    const atual=await request('/produtos/formulas',{retries:0,timeout:60000});
    bloqueados=formulasBloqueadas(atual);
  }catch(err){
    toast('Não foi possível confirmar as Fórmulas Especiais no catálogo. Cópia bloqueada por segurança: '+err.message,true);return;
  }
  const listaAtual=registros.map(r=>({...r,formulaEspecial:r.formulaEspecial===true||bloqueados(r)}));
  const resultado=montarListaProcfit(listaAtual,{corrigido:true});
  const modal=$('#procfit-copy-dialog'),campo=$('#procfit-copy-text'),estado=$('#procfit-copy-status');
  if(!resultado.total){toast('Nenhum item com saldo positivo e dados válidos para o Procfit. Verifique a conferência.',true);return;}
  // A prévia permanece disponível caso o navegador bloqueie o Clipboard API.
  campo.value=resultado.texto;
  const i=resultado.ignorados;
  const paginas=Math.max(1,Math.ceil(registros.length/(Number($('#compare-size')?.value)||25)));
  $('#procfit-copy-count').textContent=`Conferência completa: ${registros.length} registro(s) em ${paginas} página(s) · ${resultado.total} copiado(s) · ${i.zerados} com saldo zero ignorado(s) · ${i.formulasEspeciais||0} Fórmula(s) Especial(is) ignorada(s) · ${i.invalidos} inválido(s) · ${i.duplicados||0} duplicado(s) ignorado(s) (mesmo código, lote e validade)`;
  if(resultado.duplicados?.length)console.warn('Duplicados fora da lista (mesmo código, lote e validade):',resultado.duplicados);
  estado.textContent='Preparando cópia para a área de transferência…';
  modal.showModal();
  const manual=()=>{campo.focus();campo.select();campo.setSelectionRange(0,campo.value.length);};
  $('#procfit-copy-select').onclick=()=>{manual();estado.textContent='Texto selecionado. Use Ctrl+C (ou Copiar no celular) e cole no Conector Procfit.';};
  $('#procfit-copy-repeat').onclick=async()=>{
    try{await copiarListaProcfit(campo.value);estado.textContent='Cópia concluída. Abra o Conector Procfit e cole a lista.';}
    catch(err){manual();estado.textContent=`O navegador bloqueou a cópia automática: ${err.message}. O texto está selecionado para Ctrl+C.`;}
  };
  try{
    await copiarListaProcfit(resultado.texto);
    estado.textContent='Copiado! Abra o Conector Procfit — v1.0 e cole a lista.';
    toast(`${resultado.total} lançamento(s) corrigido(s) copiado(s). ${i.zerados} sem saldo ignorado(s).`);
  }catch(err){
    manual();
    estado.textContent=`Cópia automática bloqueada pelo navegador: ${err.message}. Use Ctrl+C com o texto já selecionado.`;
    toast('Permissão para copiar bloqueada: use Ctrl+C na janela aberta.',true);
  }
 };
 // Ambos os formatos exportam a lista filtrada completa (ou apenas os selecionados, se houver).
 const itensParaArquivo=()=>selected.size?filtered.filter(r=>selected.has(r.id)):filtered;
 // TXT para a "Importação de dados de outra fonte" do Procfit (formato validado em 01/12/2026).
 // Revalida Fórmulas Especiais no servidor antes de gerar, como a cópia para o Conector.
 const gerarTxt=async(registros,{corrigido,unico,botao})=>{
  if(botao)botao.disabled=true;
  try{
   let bloqueados;
   try{const atual=await request('/produtos/formulas',{retries:0,timeout:60000});bloqueados=formulasBloqueadas(atual);}
   catch(err){toast('Não foi possível confirmar as Fórmulas Especiais no catálogo. TXT bloqueado por segurança: '+err.message,true);return;}
   const lista=registros.map(r=>({...r,formulaEspecial:r.formulaEspecial===true||bloqueados(r)}));
   const r=gerarTxtProcfit(lista,{corrigido,arquivoUnico:unico,itensPorParte:ITENS_POR_PARTE_PADRAO,loja:state.user?.loja||state.loja,data:nowBrISO()});
   const i=r.ignorados;
   const fora=`Fora do TXT: ${i.formulasEspeciais||0} Fórmula(s) Especial(is), ${i.abasEspeciais} de abas especiais (Termolábil/Psicotrópicos/Antibióticos), ${i.foraDoPrazo} com validade após ${r.limite}, ${i.zerados} sem saldo, ${i.duplicados||0} duplicado(s) (mesmo código, lote e validade), ${i.invalidos+(i.semSaldo||0)} inválido(s) e ${i.caracteres} com caractere não aceito pelo Procfit.`;
   if(r.duplicados?.length)console.warn('Duplicados fora do TXT (mesmo código, lote e validade):',r.duplicados);
   if(!r.total){toast('Nenhum item para o Procfit. '+fora,true);return;}
   if(r.caracteres.length)console.warn('Itens fora do TXT por caracteres não aceitos (aspas ou fora do ANSI):',r.caracteres);
   baixarArquivoBinario(r.bytes,r.nome);
   toast(r.compactado
     ? `${r.total} produto(s) em ${r.totalPartes} TXT de até ${ITENS_POR_PARTE_PADRAO}. Extraia o ZIP e importe uma parte por vez no Procfit. ${fora}`
     : `${r.total} produto(s) em um TXT${unico&&r.total>ITENS_POR_PARTE_PADRAO?' único (acima de 100 itens a importação pode falhar)':''}. ${fora}`);
  }catch(err){toast('Erro ao gerar TXT: '+err.message,true);}
  finally{if(botao)botao.disabled=false;}
 };
 // Usa todos os produtos dos filtros ativos, ou apenas os selecionados dentro desses filtros.
 $('#map-txt')?.addEventListener('click',()=>void gerarTxt(itensParaArquivo(),{corrigido:false,unico:$('#map-txt-unico')?.checked===true,botao:$('#map-txt')}));
 $('#map-novo')?.addEventListener('click',abrirNovoLancamento);
 $('#maps-table').onclick=async e=>{
   const cb=e.target.closest('[data-check-map]');if(cb){if(cb.checked)selected.add(cb.dataset.checkMap);else selected.delete(cb.dataset.checkMap);draw();return;}
   const edit=e.target.closest('[data-edit]');if(edit){const reg=rows.find(x=>x.id===edit.dataset.edit);if(reg)openMapEdit(reg);return;}
   const remove=e.target.closest('[data-remove-map]');if(remove){const reg=rows.find(x=>x.id===remove.dataset.removeMap);if(!reg)return;
     if(!await confirmDialog('Excluir lançamento',`Excluir o lançamento do mapa ${reg.mapa_nome} (EAN ${reg.ean}, lote ${reg.lote})? Esta ação será registrada na auditoria.`))return;
     try{await request('/mapas',{method:'DELETE',body:{id:reg.id}});toast('Lançamento excluído.');await renderRoute(state.route);}catch(err){toast(err.message,true);}return;
   }
   const descer=e.target.closest('[data-descer-map]');if(descer){const reg=rows.find(x=>x.id===descer.dataset.descerMap);if(!reg)return;
     try{
       const staff=await staffList(),destinos=[...new Set([...staff.filter(x=>x.perfil==='funcionario'&&x.ativo).map(x=>x.nome),...special.filter(x=>x!=='Estoque')])];
       const dlg=$('#stock-descent-dialog'),form=$('#stock-descent-form');
       $('#stock-descent-label').textContent=`${reg.ean} · ${reg.lote} · ${reg.quantidade} unidade(s) disponíveis`;
       form.elements.destino.innerHTML=destinos.map(x=>`<option value="${H(x)}">${H(x)}</option>`).join('');
       form.elements.quantidade.max=String(reg.quantidade);form.elements.quantidade.value=String(reg.quantidade);
       form.onsubmit=async ev=>{ev.preventDefault();const quantity=Number(form.elements.quantidade.value);
         if(!Number.isInteger(quantity)||quantity<1||quantity>Number(reg.quantidade)){toast('Quantidade inválida para o Estoque.',true);return;}
         const btn=form.querySelector('[type=submit]');btn.disabled=true;
         try{await request('/mapas/descer',{method:'POST',body:{id:reg.id,destino:form.elements.destino.value,quantidade:quantity,requestId:newId()}});dlg.close();toast('Produto encaminhado ao mapa.');await renderRoute(state.route);}
         catch(err){toast(err.message,true);}finally{btn.disabled=false;}
       };dlg.showModal();
     }catch(err){toast(err.message,true);}return;
   }
   const marcar=e.target.closest('[data-formula-map]');if(marcar){
     const ativo=marcar.dataset.formulaValue==='true',ean=marcar.dataset.formulaMap;
     if(!await confirmDialog('Fórmulas Especiais',`${ativo?'Marcar':'Retirar marcação de'} o EAN ${ean} como Fórmula Especial? Produtos marcados não entram na Queima nem na cópia para Procfit.`))return;
     try{await request('/produtos/formula-especial',{method:'POST',body:{ean,formula_especial:ativo}});toast(`Fórmula Especial ${ativo?'ativada':'desativada'} para ${ean}.`);await renderRoute(state.route);}catch(err){toast(err.message,true);}
     return;
   }
   const send=e.target.closest('[data-send-map]');if(send){const destino=send.dataset.sendTo,reg=rows.find(x=>x.id===send.dataset.sendMap);if(!reg)return;
     if(destino==='queima'&&(prazoInsuficienteParaQueima(reg.validade,nowBrISO())||reg.formula_especial||['Termolabil','Psicotropicos','Antibioticos'].includes(reg.tipo_mapa)))return toast('Este produto não pode entrar na Queima. Verifique o prazo mínimo de 7 dias e as demais restrições.',true);
     const registro=destino==='queima'?await solicitarRegistroQueima([reg]):{};if(destino==='queima'&&!registro)return;
     if(!await confirmDialog(destino==='vencidos'?'Lançar como Vencido':'Lançar na Queima',`Encaminhar ${reg.quantidade} unidade(s) do EAN ${reg.ean} (${reg.mapa_nome})?`))return;
     try{await request('/mapas/encaminhar',{method:'POST',body:{ids:[reg.id],destino,...registro}});toast('Encaminhamento concluído.');await renderRoute(state.route);}catch(err){toast(err.message,true);}return;
   }
 };
 if(able){
  $('#map-select-all').onchange=e=>{for(const r of filtered){if(e.target.checked)selected.add(r.id);else selected.delete(r.id);}draw();};
  $('#map-unselect').onclick=()=>{selected.clear();$('#map-select-all').checked=false;draw();};
  const excluirLote=$('#map-delete-filtered');
  if(excluirLote)excluirLote.onclick=async()=>{
    const ids=filtered.filter(r=>selected.has(r.id)).map(r=>r.id);
    if(!ids.length)return;
    if(ids.length>10000)return toast('Selecione até 10.000 lançamentos. Use os filtros para dividir a seleção.',true);
    if(!await confirmDialog('Excluir em lote',`Excluir ${ids.length} lançamento(s) selecionado(s) nos filtros atuais, incluindo outras páginas? A exclusão será registrada na auditoria.`))return;
    excluirLote.dataset.excluindo='1';excluirLote.disabled=true;
    try{
      const r=await request('/mapas/excluir-lote',{method:'DELETE',body:{ids},retries:0,timeout:58000});
      toast(`${r.quantidade} lançamento(s) excluído(s).`);await renderRoute(state.route);
    }catch(err){toast(err.message,true);}
    finally{delete excluirLote.dataset.excluindo;if(excluirLote.isConnected)draw();}
  };
  if($('#map-select-filtered'))$('#map-select-filtered').onclick=()=>{for(const item of filtered)selected.add(item.id);draw();};
  async function salvarFormulasSelecionadas(ativo){
    // Seleção é de lançamentos; marcação é DO PRODUTO, uma vez por EAN.
    const eans=[...new Set([...selected].map(id=>rows.find(r=>r.id===id)?.ean).filter(Boolean))];
    if(!eans.length)return toast('Selecione pelo menos um produto no mapa.',true);
    if(eans.length>500)return toast('Selecione até 500 EANs por operação de Fórmulas Especiais.',true);
    if(!await confirmDialog('Fórmulas Especiais em lote',`${ativo?'Marcar':'Desmarcar'} ${eans.length} EAN(s)? A regra será aplicada a todos os lançamentos desses produtos e bloqueará Queima/Procfit quando ativada.`))return;
    const b=$('#map-formula-'+(ativo?'on':'off'));b.disabled=true;
    try{
      const resultado=await request('/produtos/formulas-lote',{method:'POST',body:{eans,formula_especial:ativo}});
      toast(`${resultado.selecionados} EAN(s) processados; ${resultado.alterados} alteração(ões) realizadas.`);
      await renderRoute(state.route);
    }catch(err){toast('Nenhuma classificação foi aplicada: '+err.message,true);draw();}
  }
  $('#map-formula-on').onclick=()=>void salvarFormulasSelecionadas(true);
  $('#map-formula-off').onclick=()=>void salvarFormulasSelecionadas(false);
  if(isStock){
   $('#stock-select-filtered').onclick=()=>{for(const r of filtered)if(r.tipo_mapa==='Estoque'&&Number(r.quantidade)>0)selected.add(r.id);draw();};
   $('#stock-descend-selected').onclick=async()=>{
     const aptos=[...selected].map(id=>rows.find(r=>r.id===id)).filter(r=>r&&r.tipo_mapa==='Estoque'&&Number(r.quantidade)>0);
     if(!aptos.length)return toast('Selecione produtos do Estoque com quantidade positiva.',true);
     if(aptos.length>500)return toast('Para movimentações seguras, selecione até 500 registros por operação.',true);
     try{
       const colaboradores=await staffList();
       const destinos=[...new Set([...colaboradores.filter(x=>x.perfil==='funcionario'&&x.ativo).map(x=>x.nome),...special.filter(x=>x!=='Estoque')])];
       if(!destinos.length)return toast('Não há mapas de destino disponíveis.',true);
       const dlg=$('#stock-bulk-dialog'),form=$('#stock-bulk-form');
       dlg.oncancel=e=>{if(form.querySelector('[type=submit]')?.disabled)e.preventDefault();};
       form.elements.destino.innerHTML=destinos.map(nome=>`<option value="${H(nome)}">${H(nome)}</option>`).join('');
       const quantidadeTotal=aptos.reduce((n,r)=>n+Number(r.quantidade),0);
       $('#stock-bulk-count').textContent=`${aptos.length} registro(s) · ${quantidadeTotal} unidade(s) selecionadas, incluindo outras páginas.`;
       $('#stock-bulk-feedback').textContent='Todas as unidades disponíveis desses registros serão transferidas para o mesmo mapa de destino. O lote é transacional: se um item falhar, nada será movimentado.';
       const requestId=newId(),ids=aptos.map(x=>x.id);
       form.onsubmit=async event=>{
         event.preventDefault();
         const destino=form.elements.destino.value;
         if(!destino||destino==='Estoque')return toast('Selecione o mapa de destino.',true);
         if(!await confirmDialog('Confirmar descida em lote',`Mover ${ids.length} registros (${quantidadeTotal} unidades, conforme a última consulta) para ${destino}? Esta operação movimenta o Estoque e será auditada.`))return;
         const botao=form.querySelector('[type=submit]'),cancelar=$('#stock-bulk-cancel');botao.disabled=true;cancelar.disabled=true;
         $('#stock-bulk-feedback').textContent='Movimentando lote no Supabase. Não feche a página até receber a confirmação…';
         try{
           const resultado=await request('/mapas/descer-lote',{method:'POST',body:{ids,destino,requestId},timeout:120000,retries:0});
           if(!resultado.sucesso)throw new Error('O Supabase não confirmou a transação. Verifique o estoque antes de tentar novamente.');
           dlg.close();
           toast(`${resultado.movimentados||ids.length} registro(s) encaminhado(s) para ${destino}.`);
           await renderRoute(state.route);
         }catch(err){
           $('#stock-bulk-feedback').textContent=`A movimentação não foi confirmada: ${err.message}. Confira o Estoque antes de repetir; a tentativa mantém o mesmo identificador.`;
           toast(err.message,true);
         }finally{botao.disabled=false;cancelar.disabled=false;}
       };
       dlg.showModal();
     }catch(err){toast(err.message,true);}
   };
  }

  for(const destino of ['queima','vencidos'])$('#map-to-'+destino).onclick=async()=>{
   const ids=[...selected].filter(id=>rows.some(r=>r.id===id&&Number(r.quantidade)>0));
   if(!ids.length)return toast('Selecione ao menos um lançamento.',true);
   if(destino==='queima'&&ids.some(id=>rows.some(r=>r.id===id&&(prazoInsuficienteParaQueima(r.validade,nowBrISO())||r.formula_especial||['Termolabil','Psicotropicos','Antibioticos'].includes(r.tipo_mapa)||['Termolabil','Psicotropicos','Antibioticos'].includes(r.mapa_nome)))))return toast('A seleção contém item com menos de 7 dias de validade, Fórmula Especial ou aba bloqueada para Queima.',true);
   const selecionados=ids.map(id=>rows.find(r=>r.id===id)).filter(Boolean);
   const registro=destino==='queima'?await solicitarRegistroQueima(selecionados):{};if(destino==='queima'&&!registro)return;
   if(!await confirmDialog('Encaminhar '+ids.length+' produto(s)',destino==='queima'?'O lançamento original será preservado e incluído na Queima com motivo 4.':'A quantidade do mapa será zerada e o registro será preservado para auditoria.'))return;
   try{await request('/mapas/encaminhar',{method:'POST',body:{ids,destino,...registro}});toast('Encaminhamento concluído.');renderRoute(state.route);}catch(err){toast(err.message,true);}
  };
 }
 apply();
 if(!isStock){
  let compareActive=false, saldos=null, compareRows=[],comparePage=0,compareResult=null;
  let restaurarPaginaConferencia=null;
  const base=$('#map-main-card'),pane=$('#map-compare-section');
  const desenharComparacao=()=>{
    const tam=Number($('#compare-size').value)||25,total=compareRows.length;
    comparePage=Math.min(comparePage,Math.max(0,Math.ceil(total/tam)-1));
    const pageRows=compareRows.slice(comparePage*tam,(comparePage+1)*tam);
    $('#compare-table').innerHTML=table(['Código interno','EAN (se sem código)','Lote','Validade','Qtd corrigida / mapa','Qtd estoque'],pageRows.map(r=>`<tr>
      <td><strong>${H(r.codigoInterno||'—')}</strong><span class="compare-product-desc">${H(r.descricao||'Sem descrição')}</span></td>
      <td>${r.codigoInterno?'—':H(r.ean)}</td><td>${H(r.lote)}</td><td>${dataBR(r.validade)}</td>
      <td class="compare-quantity"><strong class="${r.situacao==='reduzido'?'danger-text':''}">${H(r.quantidadeCorrigida)}</strong><small>Mapa: ${H(r.quantidadeMapa)}</small></td>
      <td>${r.situacao==='nao_localizado'?`${H(r.quantidadeEstoque)} <span class="second">Não localizado</span>`:H(r.quantidadeEstoque)}${r.estoqueAtualizadoEm?`<span class="second">${dtBR(r.estoqueAtualizadoEm)}</span>`:''}</td></tr>`));
    $('#compare-page').textContent=`Página ${comparePage+1} de ${Math.max(1,Math.ceil(total/tam))} · ${total} registro(s)`;
    $('#compare-prev').disabled=comparePage===0;
    $('#compare-next').disabled=(comparePage+1)*tam>=total;
  };
  // A Conferência herda os filtros da aba Mapa (busca, lote, responsável...). Um filtro
  // esquecido (ex.: EAN inexistente na busca) zerava a conferência sem explicação.
  const FILTROS_MAPA_CONFERENCIA=[['map-search','busca'],['map-lot','lote'],['map-owner','responsável'],['map-status','situação'],
    ['map-queima-status','em Queima'],['map-duplicados','duplicados'],['map-month','mês de referência'],['map-valid-from','validade a partir de'],['map-valid-to','validade até']];
  const filtrosMapaAtivos=()=>FILTROS_MAPA_CONFERENCIA.map(([id,rotulo])=>{
    const el=$('#'+id);if(!el||!String(el.value||'').trim()||el.disabled)return null;
    const valor=el.tagName==='SELECT'?(el.selectedOptions?.[0]?.textContent||el.value):el.value;
    return `${rotulo} “${String(valor).trim()}”`;
  }).filter(Boolean);
  const avisarFiltrosConferencia=(mes,passaram)=>{
    const caixa=$('#compare-filtros');if(!caixa)return;
    const ativos=mes?filtrosMapaAtivos():[];
    caixa.hidden=!ativos.length;
    if(!ativos.length)return;
    const doMes=rows.filter(r=>String(r.mes_lancamento).slice(0,7)===mes).length;
    $('#compare-filtros-texto').textContent=`Filtros da aba Mapa aplicados: ${ativos.join(', ')}. ${passaram} de ${doMes} lançamento(s) do mês passaram nesses filtros.`;
  };
  const atualizarComparacao=async(atualizarSaldo=false)=>{
    if(!compareActive)return;
    const mes=$('#compare-month').value;
    compareResult=null;compareRows=[];
    avisarFiltrosConferencia('',0);
    if(!mes){$('#compare-notice').textContent='Escolha o mês do lançamento para conferir.';return;}
    const notice=$('#compare-notice');notice.textContent='Comparando mapa com os saldos importados…';
    try{
      if(!saldos||atualizarSaldo){
        // Carrega TODOS os saldos importados, inclusive além da paginação da API.
        saldos=await carregarTodasPaginas(request,urlWithLoja('/estoque'));
      }
      if(!saldos.length){notice.textContent='Não há saldos importados nesta loja. Importe o ODS em Controle de Estoque antes de realizar a conferência.';
        $('#compare-table').innerHTML='';$('#compare-summary').innerHTML='';return;}
      const candidatos=filtrarMapaLinhas(false,{ignorarMesLancamento:true}).filter(r=>String(r.mes_lancamento).slice(0,7)===mes);
      avisarFiltrosConferencia(mes,candidatos.length);
      // Abas especiais são excluídas ANTES de conciliar o saldo. Caso contrário,
      // elas poderiam consumir saldo de um produto e reduzir incorretamente o mapa.
      const lista=filtrarMapasParaConferencia(candidatos);
      const especiaisIgnoradas=candidatos.length-lista.length;
      compareResult=conciliarMapaComEstoque(lista,saldos);compareRows=compareResult.itens;comparePage=restaurarPaginaConferencia??0;restaurarPaginaConferencia=null;
      const res=compareResult.resumo;
      notice.textContent=`Base: ${saldos.length} saldo(s) importado(s) para a loja. Mês ${mes}. Somente funcionários e Estoque; ${especiaisIgnoradas} registro(s) de abas não elegíveis ignorado(s). A conferência é somente leitura. A cópia para Procfit considera todos os registros filtrados, independentemente da página exibida.`;
      $('#compare-summary').innerHTML=`<span>${res.registros} registros</span><span>${res.unidadesMapa} un. no mapa</span><span>${res.unidadesCorrigidas} un. corrigidas (localizadas)</span><span>${res.registrosReduzidos} reduzidos</span><span>${res.naoEncontrados} não localizados (saldo 0)</span>`;
      desenharComparacao();
    }catch(err){notice.textContent='Não foi possível consultar o saldo importado: '+err.message;
      $('#compare-table').innerHTML='';$('#compare-summary').innerHTML='';toast(err.message,true);}
  };
  const mudarAba=async(paraComparacao)=>{
    compareActive=paraComparacao;base.hidden=paraComparacao;pane.hidden=!paraComparacao;
    $('#map-tab-list').setAttribute('aria-selected',String(!paraComparacao));
    $('#map-tab-compare').setAttribute('aria-selected',String(paraComparacao));
    if(paraComparacao){
      // Conferência possui seu próprio mês; não restringir o Mapa de Validade inteiro.
      if(!$('#compare-month').value)$('#compare-month').value=$('#map-launch-month').value||nowBrISO().slice(0,7);
      await atualizarComparacao();
    }
  };
  $('#map-tab-list').onclick=()=>mudarAba(false);
  $('#map-tab-compare').onclick=()=>mudarAba(true);
  $('#compare-month').onchange=()=>atualizarComparacao();
  $('#compare-refresh').onclick=()=>atualizarComparacao(true);
  // Reaproveita o "Limpar filtros" do Mapa (mesmos campos e persistência) e refaz a conferência.
  $('#compare-limpar-filtros').onclick=()=>{$('#map-clear')?.click();comparePage=0;void atualizarComparacao();};
  $('#compare-size').onchange=()=>{comparePage=0;desenharComparacao();};
  $('#map-compare-section').addEventListener('rv:filtros-restaurados',e=>{const n=Number(e.detail?.paginas?.['compare-page']);if(n>0){restaurarPaginaConferencia=n-1;if(compareRows.length){comparePage=n-1;desenharComparacao();}}},{once:true});
  $('#compare-prev').onclick=()=>{if(comparePage){comparePage--;desenharComparacao();}};
  $('#compare-next').onclick=()=>{if((comparePage+1)*Number($('#compare-size').value)<compareRows.length){comparePage++;desenharComparacao();}};
  // Botão disponível no Mapa: realiza a conferência antes de copiar,
  // mantendo a regra de saldo e bloqueio de Fórmulas Especiais.
  $('#map-copy-procfit').onclick=async()=>{
    const botao=$('#map-copy-procfit');
    botao.disabled=true;
    try{
      await mudarAba(true);
      if(!compareResult)return toast('Não foi possível concluir a conferência. Confira os saldos importados e o mês selecionado.',true);
      await copiarProcfit(filtrarMapasParaConferencia(compareRows));
    }finally{botao.disabled=false;}
  };
  $('#compare-copy-procfit').onclick=()=>{
    if(!compareResult)return toast('Faça a conferência antes de copiar os registros corrigidos.',true);
    // NUNCA usar pageRows / comparePage aqui: a lista completa já contempla
    // todas as páginas da conferência e seus filtros, inclusive 100+ páginas.
    void copiarProcfit(filtrarMapasParaConferencia(compareRows));
  };
  $('#compare-txt').onclick=()=>{
    if(!compareResult)return toast('Abra uma conferência antes de gerar o TXT.',true);
    // Nunca usar pageRows: o TXT leva TODOS os itens elegíveis do filtro, com quantidade corrigida.
    void gerarTxt(filtrarMapasParaConferencia(compareRows),{corrigido:true,unico:$('#compare-txt-unico')?.checked===true,botao:$('#compare-txt')});
  };
 }
 if(isStock){$('#stock-all').onclick=()=>{$('#map-status').value='';$('#stock-all').setAttribute('aria-pressed','true');$('#stock-expired').setAttribute('aria-pressed','false');apply();};$('#stock-expired').onclick=()=>{$('#map-status').value='Vencido';$('#stock-all').setAttribute('aria-pressed','false');$('#stock-expired').setAttribute('aria-pressed','true');apply();};}
 if(isStock&&able){
  $('#content').insertAdjacentHTML('beforeend',`<section class="card card-pad secondary-card"><h2>Descer para o mapa</h2><form id="move-form" class="form-grid"><label>Registro em estoque<select name="id">${rows.filter(r=>Number(r.quantidade)>0).map(r=>`<option value="${H(r.id)}">${H(r.descricao||r.ean)} · ${H(r.lote)} · ${H(r.quantidade)} un.</option>`).join('')}</select></label><label>Mapa de destino<select name="destino"></select></label><label>Quantidade<input name="quantidade" type="number" min="1" step="1" required></label><div class="form-actions"><button class="primary" type="submit">Descer para mapa</button></div></form></section>`);
  const pessoas=await staffList();$('#move-form').elements.destino.innerHTML=pessoas.filter(u=>u.ativo&&u.perfil!=='geral').map(u=>`<option>${H(u.nome)}</option>`).join('')+special.filter(x=>x!=='Estoque').map(x=>`<option>${H(x)}</option>`).join('');
  $('#move-form').onsubmit=async e=>{e.preventDefault();const f=e.target;try{await request('/mapas/descer',{method:'POST',body:{id:f.elements.id.value,destino:f.elements.destino.value,quantidade:Number(f.elements.quantidade.value),requestId:newId()}});toast('Estoque transferido para o mapa.');renderRoute(state.route);}catch(err){toast(err.message,true);}};
 }
}
  return mapas(...args);
}
