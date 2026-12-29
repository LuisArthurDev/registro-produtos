/* Visualização do próprio mapa: página dedicada e compartilhada com a SPA.
   O backend aplica autorização independentemente dos filtros enviados pelo navegador. */
import { abrirGondola, abrirItemCestao, noCestao, precoParaCampo } from './gondola.js';
const escapeHtml=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>Number(n||0).toLocaleString('pt-BR');
const formatDate=v=>{const s=String(v||'').slice(0,10);const p=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s);return p?`${p[3]}/${p[2]}/${p[1]}`:'—';};
const formatTime=v=>v?new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(new Date(v)):'—';
const prefs={tab:'mapas',mode:'mes',month:'',allMonths:true,status:'criticos',owner:'',search:'',lote:'',validade:'',size:15,page:0};
const reasons=['Não Entrou na Queima','Muita Quantidade','Outras'];
export function downloadVisualizacaoCSV(nome,colunas,linhas){
 const safe=s=>{const val=String(s??'');const guarded=/^[\s]*[=+@\-]/.test(val)?"'"+val:val;return '"'+guarded.replaceAll('"','""')+'"';};
 const content='\ufeff'+[colunas,...linhas].map(row=>row.map(safe).join(';')).join('\r\n');
 const blob=new Blob([content],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=nome;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
export async function renderVisualizacao({request,abrirScannerEAN,content,user,isAdmin,statusVal,badgeValidade,nowBrISO,toast,confirmDialog}){
 if(user.perfil==='geral')throw new Error('O Administrador Geral deve utilizar o Painel Geral.');
 const loggedAdmin=isAdmin();
 // Esta tela apresenta somente Mapa/Lançamentos; os demais históricos
 // continuam no Painel Conferente e não são consultados pela Visualização.
 const mapData=await request('/visualizacao/mapas');
 const mapas=mapData.registros||[];
 let mapaQueimaIds=new Set();
 try{const badges=await request('/mapas/sinalizacoes-queima');mapaQueimaIds=new Set(badges.mapa_ids||[]);}
 catch(error){console.warn('Badges Queima indisponíveis nesta consulta:',error.message);}
 prefs.tab='mapas';
 const hoje=nowBrISO(),mesAtual=hoje.slice(0,7);
 if(!prefs.month)prefs.month=mesAtual;
 if(!['mes','validade','queima'].includes(prefs.mode))prefs.mode='mes';
 const owners=loggedAdmin?(mapData.abasPermitidas||['Estoque','Termolabil','Psicotropicos','Antibioticos']):[user.nome];
 const ownerOptions=loggedAdmin?`<label>Mapa<select id="view-owner"><option value="">Todas as abas especiais</option>${owners.map(x=>`<option value="${escapeHtml(x)}">${escapeHtml(x)}</option>`).join('')}</select></label>`:`<div class="notice view-fixed-owner"><strong>Meu mapa:</strong> ${escapeHtml(user.nome)} · Loja ${escapeHtml(user.loja)}</div>`;
 const actions=`<button class="primary" type="button" id="view-cestao" aria-label="Item do Cestão" data-icon-keep-label>Item do Cestão</button><a class="btn-outline" href="/lancamentos.html">← Lançamentos</a>${loggedAdmin?'<a class="btn-outline" href="/#dashboard">Painel Conferente</a>':user?.perfil==='gerente'?'<a class="btn-outline" href="/#romaneios">Painel</a>':''}<button class="btn-outline" type="button" id="view-logout">Sair da conta</button>`;
 content.innerHTML=`<div class="page-head view-title"><div><span class="eyebrow">Registro de validades</span><h1>Visualização dos Lançamentos</h1><p>${loggedAdmin?'Histórico das abas especiais da loja, com filtros de mapa, mês e validade.':`Histórico do mapa de ${escapeHtml(user.nome)}, com filtros de lançamento e validade.`}</p></div><div class="toolbar">${actions}</div></div>
 <section class="card card-pad view-quick-stats"><div class="stat-grid view-stats" id="view-stats"></div></section>
 <section class="card card-pad view-filter-card"><div class="view-tabs" role="group" aria-label="Visualizar dados"><button type="button" data-view-tab="mapas">Mapa / Lançamentos</button></div>
 <div id="view-month-mode" class="view-month-modes"><button type="button" data-view-mode="mes">Por mês de lançamento</button><button type="button" data-view-mode="validade">Validade (a vencer)</button><button type="button" data-view-mode="queima" data-nao-restaurar title="Consulta de toda a Queima da loja (não só do seu mapa)">Queima da loja (consulta)</button></div>
 <div class="filter-row view-filters">${ownerOptions}
 <label id="view-month-field">Mês do lançamento<input id="view-month" type="month" data-nao-restaurar></label>
 <label class="toolbar-checkbox" id="view-all-month-field"><input id="view-all-months" type="checkbox" data-nao-restaurar> Todos os meses</label>
 <label id="view-status-field" hidden>Situação da validade<select id="view-status"><option value="criticos">Vencidos e a vencer</option><option value="vencido">Somente vencidos</option><option value="avencer">Somente a vencer</option><option value="vendavel">Somente vendáveis</option><option value="todos">Todos</option></select></label>
 ${loggedAdmin?'':'<label id="view-dono-field" hidden>Mostrar<select id="view-dono"><option value="todos">Queima de toda a loja</option><option value="meu">Só o meu Queima</option></select></label>'}
 <label id="view-estado-field" hidden>Situação no Queima<select id="view-estado"><option value="todos">Todas</option><option value="aprovado">Aprovados</option><option value="pendente">Pendentes</option></select></label>
 <label>Pesquisar EAN / descrição<input id="view-search" type="search" placeholder="Nome, EAN, código interno ou validade"></label>
 <label>Pesquisar lote<input id="view-lote" type="search" placeholder="Lote"></label>
 <label>Filtrar validade<input id="view-validade" type="date"></label>
 <button class="btn-outline" id="view-clear" type="button">Limpar filtros</button></div>
 <div class="view-controls"><label>Itens por página<select id="view-size"><option value="15">15</option><option value="25">25</option><option value="50">50</option></select></label><button id="view-refresh" class="btn-outline" type="button">Atualizar</button><button id="view-export" class="btn-outline" type="button">Exportar CSV</button><button id="view-print" class="btn-outline" type="button">Imprimir</button></div>
 </section><div id="view-warnings" role="status"></div><p class="notice warn" id="view-queima-alert" role="note" hidden><strong>Atenção:</strong> a quantidade informada na Queima pode estar incorreta. Confira o produto e o estoque antes de utilizar essa quantidade como saldo.</p><section class="card card-pad" id="view-results"><h2>Histórico</h2><p id="view-summary" class="footer-hint"></p><div id="view-table"></div><div class="pager"><button id="view-prev" class="btn-outline" type="button">Anterior</button><span id="view-page-label"></span><button id="view-next" class="btn-outline" type="button">Próxima</button></div></section>
 <dialog class="dialog view-dialog" id="view-edit-dialog"><form id="view-edit-form" class="dialog-inner"><h2>Editar lançamento</h2><p>As alterações são registradas na auditoria. O mapa de destino não poderá ser alterado.</p><div class="form-grid"><label>EAN<input name="ean" required inputmode="numeric" pattern="[0-9]{8,14}" maxlength="14"></label><label>Lote<input name="lote" required maxlength="100"></label><label>Validade<input name="validade" type="date" required></label><label>Quantidade<input name="quantidade" type="number" min="0" max="999999" step="1" required></label></div><p class="error-note" id="view-edit-error" role="alert" hidden></p><div class="dialog-actions"><button id="view-edit-cancel" class="btn-outline" type="button">Cancelar</button><button class="primary" type="submit">Salvar alterações</button></div></form></dialog>
 <dialog class="dialog view-dialog" id="view-signal-dialog"><form id="view-signal-form" class="dialog-inner"><h2>Sinalizar ao Administrador</h2><p id="view-signal-product"></p><p>A sinalização ficará visível na aba Sinalizados do Painel Conferente.</p><fieldset class="view-reasons"><legend>Motivo</legend>${reasons.map((x,i)=>`<label><input type="radio" name="motivo" value="${escapeHtml(x)}" ${i===0?'required':''}> ${escapeHtml(x)}</label>`).join('')}</fieldset><label id="view-other-reason" hidden>Descreva o motivo<textarea name="observacao" rows="3" maxlength="500" placeholder="Explique o problema"></textarea></label><p id="view-signal-error" role="alert" class="error-note" hidden></p><div class="dialog-actions"><button class="btn-outline" type="button" id="view-signal-cancel">Cancelar</button><button type="submit" class="primary">Enviar sinalização</button></div></form></dialog>
 <dialog class="dialog view-dialog" id="view-aprovar-dialog"><form id="view-aprovar-form" class="dialog-inner"><h2>Marcar como aprovado</h2><p id="view-aprovar-item"></p><p>Informe os dados da gôndola, como na aprovação do Queima. A alteração fica registrada na auditoria.</p><div class="form-grid"><label>Validade da Gôndola<input name="validade_gondola" type="date" required></label><label>Preço da Gôndola (R$)<input name="preco_gondola" type="text" inputmode="numeric" autocomplete="off" placeholder="12,90" maxlength="16" required></label></div><div class="dialog-actions"><button id="view-aprovar-cancel" class="btn-outline" type="button">Cancelar</button><button class="primary" type="submit">Marcar aprovado</button></div></form></dialog>
 <dialog class="dialog view-dialog" id="view-info-dialog"><div class="dialog-inner"><h2>Histórico completo da Queima</h2><div id="view-info-content"></div><div class="dialog-actions"><button id="view-info-close" type="button" class="btn-outline">Fechar</button></div></div></dialog>`;
 const $=selector=>content.querySelector(selector);
 $('#view-logout').onclick=()=>document.querySelector('#btn-logout')?.click();
 $('#view-warnings').textContent=mapData.warning||'';
 $('#view-month').value=prefs.month;$('#view-all-months').checked=prefs.allMonths;$('#view-status').value=prefs.status;if(!['todos','aprovado','pendente'].includes(prefs.estado))prefs.estado='todos';$('#view-estado').value=prefs.estado;if(!['todos','meu'].includes(prefs.dono)||loggedAdmin)prefs.dono='todos';if(!loggedAdmin)$('#view-dono').value=prefs.dono;
 $('#view-search').value=prefs.search;$('#view-lote').value=prefs.lote;$('#view-validade').value=prefs.validade;
 $('#view-size').value=String(prefs.size);if(loggedAdmin)$('#view-owner').value=prefs.owner;
 const withdrawn=x=>statusVal(x.validade,x.secao)[0]==='Vencido';
 const days=iso=>{const a=Date.parse(String(iso||'').slice(0,10)+'T12:00:00Z');const b=Date.parse(hoje+'T12:00:00Z');return Number.isFinite(a)&&Number.isFinite(b)?Math.round((a-b)/864e5):null;};
 const prettyStatus=r=>{const badge=badgeValidade(r.validade,r.secao,mapaQueimaIds.has(r.id));const d=days(r.validade);return badge+(d!==null&&d<=0?` <small class="second">${Math.abs(d)} dia(s) após a validade</small>`:'')+(mapaQueimaIds.has(r.id)?'<div class="queima-mapa-badge"><span class="pill amber">Queima</span></div>':'');};
 const asRow=(cells)=>`<tr>${cells.map(c=>`<td>${c}</td>`).join('')}</tr>`;
 const link=x=>escapeHtml(x);
 let queimaRows=[],queimaLoaded=false,queimaBusy=false,queimaWarning='';
 const loadQueima=async()=>{
  if(queimaBusy)return;
  queimaBusy=true;queimaLoaded=false;draw();
  try{
   // V97: consulta de TODOS os itens da Queima da loja (independente de seção/mapa), somente leitura.
   const r=await request('/visualizacao/queima-consulta');
   queimaRows=r.registros||[];
   queimaWarning=r.aviso||'';queimaLoaded=true;
  }catch(err){queimaRows=[];queimaWarning=err.message;queimaLoaded=false;toast(err.message,true);}
  finally{queimaBusy=false;draw();}
 };
 // V176: depois de mexer em um item, só ele muda na tela; a lista não é buscada de novo no servidor.
 const mudarQueima=(id,registro,item)=>{
  const r=queimaRows.find(x=>x.id===id);
  if(r)Object.assign(r,registro);
  else if(queimaLoaded)queimaRows.unshift({...registro,descricao:item?.descricao||registro.descricao_original||'Produto não identificado',codigoInterno:registro.codigo_interno||'',
   meu:registro.responsavel_importacao_id?registro.responsavel_importacao_id===user.id:registro.origem_mapa===user.nome});
  draw();
 };
 const tirarDoMapa=id=>{const i=mapas.findIndex(x=>x.id===id);if(i>=0)mapas.splice(i,1);refreshStats();draw();};
 // V132: busca sem diferenciar maiúsculas/acentos; EAN e código interno sem zeros à esquerda; também por lote e
 // validade; e por OUTRO EAN do mesmo código interno (1 código pode ter vários EANs no catálogo).
 const semAcento=v=>String(v??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
 const semZeros=v=>String(v??'').replace(/\D/g,'').replace(/^0+/,'');
 let codigosDoEan=new Map();   // EAN buscado → códigos internos (sem zeros) do catálogo
 const bateBusca=(r,campos)=>{
  const q=semAcento(prefs.search);if(!q)return true;
  if(campos.some(v=>semAcento(v).includes(q)))return true;
  const num=semZeros(q);
  if(num&&/^\d[\d\s.-]*$/.test(q)){
   if([r.ean,r.codigoInterno].some(v=>{const z=semZeros(v);return z&&(z===num||(num.length>=4&&z.includes(num)));}))return true;
   const cods=codigosDoEan.get(num);if(cods&&cods.has(semZeros(r.codigoInterno)))return true;
  }
  return false;
 };
 const bateLote=r=>!prefs.lote||semAcento(r.lote).includes(semAcento(prefs.lote));
 const buscando=()=>Boolean(semAcento(prefs.search)||prefs.lote||prefs.validade);
 const rowsForTab=()=>{
  if(prefs.mode==='queima')return queimaRows.filter(r=>(prefs.dono!=='meu'||r.meu)&&bateBusca(r,[r.descricao,r.ean,r.codigoInterno,r.produto_relatorio,r.lote,formatDate(r.validade),r.validade])&&
   bateLote(r)&&(!prefs.validade||r.validade===prefs.validade)&&
   // V97: Aprovados = estado aprovado; Pendentes = qualquer outro (pendente, relançado ou sem estado).
   (prefs.estado==='aprovado'?r.estado==='aprovado':prefs.estado==='pendente'?r.estado!=='aprovado':true));
  // V132: com algo digitado na busca, procura no mapa inteiro (todos os meses e situações) — antes um mês ou uma
  // situação de validade esquecidos no filtro escondiam o produto lançado.
  const livre=buscando();
  return mapas.filter(r=>(!prefs.owner||r.mapa_nome===prefs.owner)&&
   (livre||prefs.mode==='validade'||prefs.allMonths||String(r.mes_lancamento||'').slice(0,7)===prefs.month)&&
   (livre||prefs.mode!=='validade'||prefs.status==='todos'||(prefs.status==='criticos'?['Vencido','A vencer'].includes(statusVal(r.validade,r.secao)[0]):
    ({vencido:'Vencido',avencer:'A vencer',vendavel:'Vendável'}[prefs.status]===statusVal(r.validade,r.secao)[0])))&&
   bateBusca(r,[r.descricao,r.ean,r.codigoInterno,r.secao,r.lote,formatDate(r.validade),r.validade])&&
   bateLote(r)&&(!prefs.validade||r.validade===prefs.validade));
 };
 // EAN digitado que não está no mapa: consulta o catálogo para achar o código interno e mostrar o lançamento
 // feito com outro EAN do mesmo produto.
 let buscaTimer=null;
 const resolverEan=()=>{
  clearTimeout(buscaTimer);
  const num=semZeros(prefs.search);
  if(!/^\d{8,14}$/.test(String(prefs.search||'').replace(/\D/g,''))||codigosDoEan.has(num))return;
  buscaTimer=setTimeout(async()=>{
   try{
    const r=await request('/produtos?q='+encodeURIComponent(String(prefs.search).replace(/\D/g,''))+'&limite=20');
    const cods=new Set((r.produtos||[]).filter(p=>semZeros(p.ean)===num).map(p=>semZeros(p.codigo_interno)).filter(Boolean));
    codigosDoEan.set(num,cods);if(cods.size)draw();
   }catch{codigosDoEan.set(num,new Set());}
  },350);
 };
 const refreshStats=()=>{
  const a=mapas.filter(r=>Number(r.quantidade)>0);const win=a.filter(r=>statusVal(r.validade,r.secao)[0]==='A vencer');const expired=a.filter(withdrawn);
  const closest=win.map(x=>days(x.validade)).filter(Number.isFinite).sort((x,y)=>x-y)[0];
  $('#view-stats').innerHTML=`<div class="card stat"><small>Lançamentos</small><strong>${money(mapas.length)}</strong><p>Todos os meses</p></div><div class="card stat"><small>Unidades</small><strong>${money(a.reduce((n,r)=>n+Number(r.quantidade||0),0))}</strong><p>Quantidade registrada</p></div><button type="button" data-no-action-icon class="card stat warn clickable" data-view-stat="avencer"><small>A vencer</small><strong>${money(win.length)}</strong><p>${closest!==undefined?`Próximo em ${closest} ${closest===1?'dia':'dias'}`:'Nenhum próximo ao vencimento'}</p></button><button type="button" data-no-action-icon class="card stat danger clickable" data-view-stat="vencido"><small>Vencidos / Prazo de retirada</small><strong>${money(expired.length)}</strong><p>Itens que exigem atenção</p></button>${loggedAdmin?`<div class="card stat"><small>Abas especiais disponíveis</small><strong>${money(owners.length)}</strong><p>Selecione a aba no filtro Mapa</p></div>`:''}`;
 };
 let showing=[];
 const draw=()=>{
  for(const b of content.querySelectorAll('[data-view-tab]')){const active=b.dataset.viewTab===prefs.tab;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));}
  for(const b of content.querySelectorAll('[data-view-mode]')){const active=b.dataset.viewMode===prefs.mode;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));}
  $('#view-month-mode').hidden=false;$('#view-queima-alert').hidden=prefs.mode!=='queima';$('#view-month-field').hidden=prefs.mode!=='mes';$('#view-all-month-field').hidden=prefs.mode!=='mes';$('#view-status-field').hidden=prefs.mode!=='validade';$('#view-estado-field').hidden=prefs.mode!=='queima';if(!loggedAdmin)$('#view-dono-field').hidden=prefs.mode!=='queima';
  $('#view-results').classList.toggle('view-queima-results',prefs.mode==='queima');
  showing=rowsForTab();const maxPage=Math.max(1,Math.ceil(showing.length/prefs.size));prefs.page=Math.min(prefs.page,maxPage-1);
  const pageRows=showing.slice(prefs.page*prefs.size,(prefs.page+1)*prefs.size);
  let headings=[];let trs=[];
  if(prefs.mode==='queima'){
   // V97: consulta de toda a Queima da loja; ações: marcar aprovado (pendentes) e apagar (Queima + mapa de origem).
   headings=['Produto / EAN','Cód. interno','Lote','Validade','Registro','Validade da Gôndola','Preço da Gôndola','Qtd. informada','Situação','Ações'];
   trs=pageRows.map(r=>asRow([
    `<div class="view-product-first"><div><strong>${link(r.descricao||'Produto não identificado')}</strong><span class="second">${link(r.ean||'EAN não informado')}</span></div></div>`,
    link(r.codigoInterno||'—'),link(r.lote||'Não informado'),formatDate(r.validade),link(r.registro_queima||'—'),
    r.validade_gondola?formatDate(r.validade_gondola):'Não informada',r.preco_gondola==null?'Não informado':Number(r.preco_gondola).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),
    r.quantidade_pendente?'A conferir':money(r.quantidade),`<span class="pill ${r.estado==='aprovado'?'green':'amber'}">${link({aprovado:'Aprovado',pendente:'Pendente',relancado:'Relançado'}[r.estado]||r.estado||'Pendente')}</span>${noCestao(r)?' <span class="pill green" title="Tem preço e validade da gôndola">Cestão</span>':''}`,
    `<div class="view-row-actions">${r.estado==='pendente'?`<button type="button" class="action-link" data-view-aprovar-queima="${link(r.id)}" data-icon-keep-label aria-label="Marcar aprovado" title="Marcar este produto como aprovado no Queima">Marcar aprovado</button>`:''}${r.estado==='relancado'?'':`<button type="button" class="action-link" data-view-gondola="${link(r.id)}" data-icon-keep-label aria-label="Gôndola" title="Informar preço e validade da gôndola">Gôndola</button>`}<button type="button" class="action-link danger-text" data-view-apagar-queima="${link(r.id)}" data-icon-keep-label aria-label="Apagar do Queima" title="Apagar este registro do Queima e do mapa de origem">Apagar</button></div>`
   ]));
  }else{
   headings=['Produto / EAN','Mapa','Lote','Validade','Quantidade','Mês lançado','Situação','Ações'];
   trs=pageRows.map(r=>asRow([
    `<div class="view-product-first"><button type="button" class="view-eye-queima" data-view-info="${link(r.id)}" title="Ver todos os lançamentos do produto na Queima (inclusive aprovados)" aria-label="Ver histórico completo da Queima do EAN ${link(r.ean)}"><svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true"><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg></button><div><strong>${link(r.descricao||'Produto não identificado')}</strong><span class="second">${link(r.ean)}${r.codigoInterno?` · cód. ${link(r.codigoInterno)}`:''}</span>${r.formula_especial?'<span class="pill amber">Fórmula Especial · Queima bloqueada</span>':''}</div></div>`,
    link(r.mapa_nome),link(r.lote),formatDate(r.validade),money(r.quantidade),link(String(r.mes_lancamento||'').slice(0,7)),prettyStatus(r),
    `<div class="view-row-actions"><button class="action-link" data-view-edit="${link(r.id)}">Editar</button><button class="action-link danger-text" data-view-delete="${link(r.id)}">Excluir</button><button class="action-link" data-view-signal="${link(r.id)}">Sinalizar</button>${Number(r.quantidade)>0&&withdrawn(r)?`<button class="action-link" data-view-retirar="${link(r.id)}">Encaminhar para Vencidos</button>`:''}</div>`]));
  }
  $('#view-table').innerHTML=prefs.mode==='queima'&&!queimaLoaded?`<div class="empty"><strong>${queimaBusy?'Consultando produtos aprovados…':'Não foi possível carregar a Queima.'}</strong><p>${link(queimaWarning||'Tente Atualizar.')}</p></div>`:showing.length?`<div class="table-wrap" id="view-own-table"><table><thead><tr>${headings.map(x=>`<th>${link(x)}</th>`).join('')}</tr></thead><tbody>${trs.join('')}</tbody></table></div>`:`<div class="empty"><strong>Nenhum registro encontrado.</strong><p>Altere os filtros ou consulte novamente.</p></div>`;
  $('#view-summary').textContent=prefs.mode==='queima'?`${showing.length} produto(s) no ${prefs.dono==='meu'?'meu Queima':'Queima da loja'} · quantidade sujeita a conferência`:`${showing.length} registro(s) · ${showing.reduce((n,r)=>n+Number(r.quantidade||0),0)} unidade(s) · mapa de validade${buscando()?' · busca em todos os meses e situações':''}`;
  $('#view-prev').disabled=prefs.page===0;$('#view-next').disabled=prefs.page>=maxPage-1;$('#view-page-label').textContent=`Página ${prefs.page+1} de ${maxPage}`;
  $('#view-results h2').textContent=prefs.mode==='queima'?'Produtos no Queima (consulta)':'Histórico dos lançamentos';
 };
 const markChanged=(key,value)=>{prefs[key]=value;prefs.page=0;draw();if(key==='search')resolverEan();};
 for(const x of content.querySelectorAll('[data-view-tab]'))x.onclick=()=>markChanged('tab',x.dataset.viewTab);
 for(const x of content.querySelectorAll('[data-view-mode]'))x.onclick=async()=>{markChanged('mode',x.dataset.viewMode);if(prefs.mode==='queima'&&!queimaLoaded)await loadQueima();};
 // V190: cards "A vencer" e "Vencidos" filtram a lista por validade.
 $('#view-stats').addEventListener('click',e=>{const b=e.target.closest('[data-view-stat]');if(!b)return;prefs.mode='validade';prefs.status=b.dataset.viewStat;prefs.page=0;$('#view-status').value=b.dataset.viewStat;draw();$('#view-results').scrollIntoView({behavior:'smooth',block:'start'});});
 const bind=(id,key,fn=x=>x.value)=>{$('#'+id).addEventListener('input',event=>markChanged(key,fn(event.target)));};
 bind('view-month','month');bind('view-all-months','allMonths',x=>x.checked);bind('view-status','status');bind('view-estado','estado');if(!loggedAdmin)bind('view-dono','dono');bind('view-search','search');bind('view-lote','lote');bind('view-validade','validade');if(loggedAdmin){$('#view-owner').addEventListener('input',async event=>{markChanged('owner',event.target.value);if(prefs.mode==='queima')await loadQueima();});}bind('view-size','size',x=>Number(x.value));
 $('#view-clear').onclick=()=>{Object.assign(prefs,{owner:'',search:'',lote:'',validade:'',status:'criticos',estado:'todos',dono:'todos',month:mesAtual,allMonths:true,page:0});
  for(const [id,val] of [['view-search',''],['view-lote',''],['view-validade',''],['view-status','criticos'],['view-estado','todos'],['view-month',mesAtual]])$('#'+id).value=val;
  $('#view-all-months').checked=true;if(loggedAdmin)$('#view-owner').value='';else $('#view-dono').value='todos';draw();};
 $('#view-cestao').onclick=()=>void abrirItemCestao({abrirScannerEAN,toast,
  buscar:codigo=>request('/visualizacao/queima-cestao?codigo='+encodeURIComponent(codigo)),
  salvar:async(id,dados,item)=>mudarQueima(id,(await request('/visualizacao/queima-gondola',{method:'POST',body:{id,...dados}})).registro,item)});
 $('#view-refresh').onclick=()=>prefs.mode==='queima'?loadQueima():renderVisualizacao({request,abrirScannerEAN,content,user,isAdmin,statusVal,badgeValidade,nowBrISO,toast,confirmDialog});
 $('#view-prev').onclick=()=>{prefs.page--;draw();};$('#view-next').onclick=()=>{prefs.page++;draw();};
 $('#view-results').addEventListener('rv:filtros-restaurados',e=>{const n=Number(e.detail?.paginas?.['view-page-label']);if(n>0){prefs.page=n-1;draw();}},{once:true});
 $('#view-print').onclick=()=>{
  const originalPage=prefs.page,originalSize=prefs.size;
  prefs.page=0;prefs.size=Math.max(15,showing.length);draw();
  const restore=()=>{prefs.page=originalPage;prefs.size=originalSize;draw();window.removeEventListener('afterprint',restore);};
  window.addEventListener('afterprint',restore,{once:true});window.print();setTimeout(restore,3000);
 };
 $('#view-export').onclick=()=>{
  const queimando=prefs.mode==='queima';
  // V97: situação real (antes saía sempre "Aprovado") + registro da consulta.
  const situacao=r=>({aprovado:'Aprovado',pendente:'Pendente',relancado:'Relançado'}[r.estado]||r.estado||'Pendente');
  const all=queimando?showing.map(r=>[r.descricao,r.ean||'',r.codigoInterno||'',r.lote||'',r.validade,r.registro_queima||'',r.validade_gondola||'',r.preco_gondola??'',noCestao(r)?'Sim':'Não',r.quantidade_pendente?'Pendente':r.quantidade,situacao(r)]):showing.map(r=>[r.mapa_nome,r.ean,r.descricao,r.lote,r.validade,r.quantidade,String(r.mes_lancamento||'').slice(0,7),statusVal(r.validade,r.secao)[0]]);
  const cols=queimando?['Descrição','EAN','Código Interno','Lote','Validade','Registro','Validade da Gôndola','Preço da Gôndola','Cestão','Quantidade informada','Situação']:['Mapa','EAN','Descrição','Lote','Validade','Quantidade','Mês','Situação'];
  downloadVisualizacaoCSV(`visualizacao-${queimando?'queima':'mapas'}-${hoje}.csv`,cols,all);
 };
 const editDialog=$('#view-edit-dialog'),editForm=$('#view-edit-form'),signalDialog=$('#view-signal-dialog'),signalForm=$('#view-signal-form'),infoDialog=$('#view-info-dialog');
 let editing=null,signaling=null;
 $('#view-edit-cancel').onclick=()=>editDialog.close();$('#view-signal-cancel').onclick=()=>signalDialog.close();$('#view-info-close').onclick=()=>infoDialog.close();
 content.querySelectorAll('[name="motivo"]').forEach(x=>x.onchange=()=>{const other=signalForm.elements.motivo.value==='Outras';$('#view-other-reason').hidden=!other;signalForm.elements.observacao.required=other;});
 $('#view-table').onclick=async event=>{
  const btn=event.target.closest('button[data-view-edit],button[data-view-delete],button[data-view-signal],button[data-view-info],button[data-view-retirar],button[data-view-delete-queima],button[data-view-apagar-queima],button[data-view-aprovar-queima],button[data-view-gondola]');if(!btn)return;
  if(btn.dataset.viewGondola){
   const id=btn.dataset.viewGondola,registro=queimaRows.find(r=>r.id===id);if(!registro)return;
   if(await abrirGondola({registro,toast,salvar:async dados=>mudarQueima(id,(await request('/visualizacao/queima-gondola',{method:'POST',body:{id,...dados}})).registro)}))toast('Dados da gôndola salvos.');
   return;
  }
  // V97: ações da consulta da Queima.
  if(btn.dataset.viewApagarQueima){
   const id=btn.dataset.viewApagarQueima,reg=queimaRows.find(r=>r.id===id);if(!reg)return;
   if(!await confirmDialog('Apagar do Queima',`Apagar ${reg.descricao||reg.ean||'produto'} (lote ${reg.lote||'não informado'}, validade ${formatDate(reg.validade)}) do Queima E do mapa de origem? A exclusão fica registrada na auditoria.`))return;
   btn.disabled=true;try{const r=await request('/visualizacao/queima-apagar',{method:'POST',body:{id}});toast(r.mapaExcluido?'Apagado do Queima e do mapa de origem.':'Apagado do Queima. Este item não estava vinculado a um lançamento do mapa; o mapa não foi alterado.');
    queimaRows=queimaRows.filter(x=>x.id!==id);if(r.mapaExcluido)tirarDoMapa(reg.lancamento_id);else draw();}
   catch(err){toast(err.message,true);btn.disabled=false;}return;
  }
  if(btn.dataset.viewAprovarQueima){
   const id=btn.dataset.viewAprovarQueima,reg=queimaRows.find(r=>r.id===id);if(!reg)return;
   const dlg=$('#view-aprovar-dialog'),form=$('#view-aprovar-form');form.reset();
   if(reg.validade_gondola)form.elements.validade_gondola.value=reg.validade_gondola;
   if(reg.preco_gondola!=null)form.elements.preco_gondola.value=precoParaCampo(reg.preco_gondola);
   $('#view-aprovar-item').textContent=`${reg.descricao||reg.ean||'Produto'} · Lote ${reg.lote||'não informado'} · Validade ${formatDate(reg.validade)}`;
   $('#view-aprovar-cancel').onclick=()=>dlg.close();
   form.onsubmit=async e=>{e.preventDefault();if(!form.reportValidity())return;const enviar=form.querySelector('[type="submit"]');enviar.disabled=true;
    try{const r=await request('/visualizacao/queima-aprovar',{method:'POST',body:{id,validade_gondola:form.elements.validade_gondola.value,preco_gondola:form.elements.preco_gondola.value.replace(/\./g,'')}});
     dlg.close();toast('Produto marcado como aprovado no Queima.');mudarQueima(id,r.registro);}
    catch(err){toast(err.message,true);}finally{enviar.disabled=false;}};
   dlg.showModal();form.elements.validade_gondola.focus();return;
  }
  if(btn.dataset.viewDeleteQueima){
   const id=btn.dataset.viewDeleteQueima,reg=queimaRows.find(r=>r.id===id);if(!reg)return;
   if(!await confirmDialog('Excluir Queima e Mapa',`Excluir ${reg.descricao||reg.ean||'produto'} (lote ${reg.lote||'não informado'}) do Queima E do mapa original? A exclusão será registrada na auditoria.`))return;
   btn.disabled=true;try{await request('/visualizacao/queima-excluir',{method:'POST',body:{id}});toast('Produto excluído do Queima e do mapa original.');await renderVisualizacao({request,abrirScannerEAN,content,user,isAdmin,statusVal,badgeValidade,nowBrISO,toast,confirmDialog});}
   catch(err){toast(err.message,true);btn.disabled=false;}return;
  }
  const id=btn.dataset.viewEdit||btn.dataset.viewDelete||btn.dataset.viewSignal||btn.dataset.viewInfo||btn.dataset.viewRetirar;
  const reg=mapas.find(r=>r.id===id);if(!reg)return;
  if(btn.dataset.viewEdit){editing=reg;editForm.reset();for(const k of ['ean','lote','validade','quantidade'])editForm.elements[k].value=reg[k]??'';$('#view-edit-error').hidden=true;editDialog.showModal();return;}
  if(btn.dataset.viewDelete){if(!await confirmDialog('Excluir lançamento',`Excluir o registro EAN ${reg.ean}, lote ${reg.lote}, do seu mapa? A operação ficará na auditoria.`))return;
    try{await request('/mapas',{method:'DELETE',body:{id}});toast('Registro excluído.');tirarDoMapa(id);}catch(err){toast(err.message,true);}return;}
  if(btn.dataset.viewSignal){signaling=reg;signalForm.reset();$('#view-signal-product').textContent=`${reg.descricao||reg.ean} · Lote ${reg.lote}`;$('#view-signal-error').hidden=true;$('#view-other-reason').hidden=true;signalDialog.showModal();return;}
  if(btn.dataset.viewInfo){infoDialog.showModal();$('#view-info-content').textContent='Consultando registros na Queima…';
   try{const rsp=await request('/visualizacao/queima?id='+encodeURIComponent(reg.id));const found=rsp.registros||[];
    $('#view-info-content').innerHTML=found.length?`<p class="footer-hint">${found.length} lançamento(s) encontrados, incluindo repetições, aprovados e relançados.</p><div class="table-wrap"><table><thead><tr><th>Lançado</th><th>EAN</th><th>Lote</th><th>Validade</th><th>Validade da Gôndola</th><th>Preço da Gôndola</th><th>Qtd.</th><th>Situação</th></tr></thead><tbody>${found.map(x=>asRow([formatTime(x.criado_em),link(x.ean),link(x.lote),formatDate(x.validade),formatDate(x.validade_gondola),x.preco_gondola==null?'—':Number(x.preco_gondola).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),money(x.quantidade),`<span class="pill ${x.estado==='aprovado'?'green':x.estado==='relancado'?'':'amber'}">${link(x.estado||'pendente')}</span>`])).join('')}</tbody></table></div>`:'<p>Nenhum lançamento deste item encontrado na Queima.</p>';
   }catch(err){$('#view-info-content').textContent=err.message;}return;}
  if(btn.dataset.viewRetirar){if(!await confirmDialog('Encaminhar para Vencidos',`Mover ${reg.quantidade} unidade(s) de ${reg.ean} para Vencidos? Esta operação será registrada.`))return;
   try{await request('/visualizacao/retirar',{method:'POST',body:{id}});toast('Produto movido para Vencidos.');tirarDoMapa(id);}catch(err){toast(err.message,true);}return;}
 };
 editForm.onsubmit=async ev=>{ev.preventDefault();if(!editing)return;
  const save=editForm.querySelector('[type=submit]');save.disabled=true;$('#view-edit-error').hidden=true;
  try{const r=await request('/mapas',{method:'PATCH',body:{id:editing.id,...Object.fromEntries(new FormData(editForm)),quantidade:Number(editForm.elements.quantidade.value)}});
    editDialog.close();toast('Lançamento atualizado.');
    Object.assign(editing,r.registro);refreshStats();draw();
  }catch(err){$('#view-edit-error').textContent=err.message;$('#view-edit-error').hidden=false;}finally{save.disabled=false;}
 };
 signalForm.onsubmit=async ev=>{ev.preventDefault();if(!signaling)return;
  const save=signalForm.querySelector('[type=submit]');save.disabled=true;$('#view-signal-error').hidden=true;
  try{await request('/visualizacao/sinalizar',{method:'POST',body:{id:signaling.id,motivo:signalForm.elements.motivo.value,observacao:signalForm.elements.observacao.value}});
    signalDialog.close();toast('Sinalização enviada ao administrador.');
  }catch(err){$('#view-signal-error').textContent=err.message;$('#view-signal-error').hidden=false;}finally{save.disabled=false;}
 };
 refreshStats();draw();if(prefs.mode==='queima')await loadQueima();
}
