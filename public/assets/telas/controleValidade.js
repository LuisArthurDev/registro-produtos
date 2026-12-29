/* Tela "controleValidade" — separada de app.js na V93, com o código da tela INALTERADO.
 * As dependências chegam do app.js por parâmetro (mesmo padrão de organizacao-secoes.js e visualizacao.js).
 * Lista gerada por análise de escopo: só constantes e funções do app.js, nunca variáveis mutáveis. */
export function telaControleValidade(ctx, ...args) {
  const { $, H, badgeValidade, carregarTodasPaginas, confirmDialog, dataBR, diasVencimento, elegivelTentativaVenda, exportCsv, getMaps, header, isAdmin, nomesMapasComFuncionariosAtivos, nowBrISO, printableTable, renderRoute, request, state, statusVal, table, toast } = ctx;
async function controleValidade(){
 const rotaAlvo=state.route;
 const [rows,stock]=await Promise.all([getMaps(),carregarTodasPaginas(request,'/estoque?comSaldo=1').then(registros=>({registros})).catch(()=>({registros:[]}))]);
 if(state.route!==rotaAlvo)return;   // trocou de aba enquanto carregava: não sobrepor a nova tela
 const nomesAtivosControle=await nomesMapasComFuncionariosAtivos(rows);
 const vivos=rows.filter(x=>Number(x.quantidade)>0),saldos=(stock.registros||[]).filter(x=>Number(x.quantidade)>0),emap=new Set(vivos.map(x=>x.ean));
 const falta=saldos.filter(x=>x.ean&&!emap.has(x.ean));
 const vencidos=vivos.filter(x=>statusVal(x.validade,x.secao)[0]==='Vencido');
 const em7=vivos.filter(x=>{const d=diasVencimento(x.validade);return d!=null&&d>=0&&d<=7;});
 const elegiveis=vivos.filter(x=>elegivelTentativaVenda(x.validade,nowBrISO()));
 let page=0,filtered=[];
 $('#content').innerHTML=header('Controle de Validade','Situação por produto, meses e seções. Os saldos Procfit sem mapa são mostrados separadamente.',
 '<button class="btn-outline" id="ctrl-update" type="button">Atualizar controle</button>')+
 `<div class="stat-grid"><button type="button" data-no-action-icon class="card stat clickable" data-ctrl-filtro="vendavel"><small>Dentro da validade</small><strong id="ctrl-n-dentro"></strong></button><button type="button" data-no-action-icon class="card stat warn clickable" data-ctrl-filtro="sete"><small>Vencem em 7 dias</small><strong id="ctrl-n-sete"></strong></button><button type="button" data-no-action-icon class="card stat danger clickable" data-ctrl-filtro="vencido"><small>A retirar (regras da loja)</small><strong id="ctrl-n-vencidos"></strong></button><button type="button" data-no-action-icon class="card stat clickable" data-ctrl-filtro="falta"><small>Saldo sem mapa</small><strong id="ctrl-n-falta"></strong></button><button type="button" data-no-action-icon class="card stat clickable" data-ctrl-filtro="elegiveis"><small>Tentativa de Venda (3–9 meses)</small><strong id="ctrl-n-elegiveis"></strong></button></div>
 <section class="card card-pad"><h2>Controle de vencimentos</h2><div class="filter-row"><input id="ctrl-search" class="wide" placeholder="Produto, EAN, código ou lote"><select id="ctrl-status"><option value="todos">Todas as situações</option><option value="vencido">A retirar / vencidos</option><option value="a-vencer">A vencer</option><option value="vendavel">Dentro da validade</option><option value="sete">Vencem em 7 dias</option><option value="elegiveis">Elegíveis de 3 a 9 meses</option></select><select id="ctrl-page-size"><option>15</option><option>25</option><option>50</option></select><button class="btn-outline" id="ctrl-export" type="button">Exportar CSV</button><button class="btn-outline" id="ctrl-print" type="button">Imprimir</button></div><p class="footer-hint" id="ctrl-count"></p><div id="ctrl-list"></div><div class="pager"><button id="ctrl-prev" class="btn-outline">Anterior</button><span id="ctrl-pages"></span><button id="ctrl-next" class="btn-outline">Próxima</button></div></section>
 <section class="card card-pad"><div class="page-head subsection-head"><div><h2>Elegíveis a Tentativa de Venda / Prevenção</h2><p>Validade entre 3 e 9 meses de calendário a partir de hoje (inclusive).</p></div><div class="toolbar"><button class="btn-outline" id="tv-export" type="button">Exportar CSV</button><button class="btn-outline" id="tv-print" type="button">Imprimir</button></div></div><div class="filter-row"><select id="tv-owner"><option value="">Todos os funcionários / abas</option>${nomesAtivosControle.map(nome=>`<option value="${H(nome)}">${H(nome)}</option>`).join('')}</select><input id="tv-search" class="wide" placeholder="Buscar código, descrição, lote ou funcionário"><label>Por página <select id="tv-size"><option>15</option><option>25</option><option>50</option></select></label></div><p id="tv-count" class="footer-hint"></p><div id="tv-list"></div><div class="pager"><button id="tv-prev" type="button" class="btn-outline">Anterior</button><span id="tv-pages"></span><button id="tv-next" type="button" class="btn-outline">Próxima</button></div></section>
 <section class="card card-pad secondary-card"><h2>Saldo Procfit ainda não mapeado</h2><p>Itens com quantidade em estoque, mas sem correspondência no Mapa de Validade. Não são registros de vencimento.</p><div id="ctrl-falta"></div></section>`;
 const resumir=()=>{
  for(const [id,n] of [['dentro',vivos.length-vencidos.length],['sete',em7.length],['vencidos',vencidos.length],['falta',falta.length],['elegiveis',elegiveis.length]])$('#ctrl-n-'+id).textContent=n;
  $('#ctrl-falta').innerHTML=table(['EAN','Descrição','Código interno','Saldo Procfit'],falta.slice(0,200).map(x=>`<tr><td>${H(x.ean)}</td><td>${H(x.descricao)}</td><td>${H(x.codigo_interno)}</td><td>${H(x.quantidade)}</td></tr>`));
 };
 // V177: retirado sai das listas e dos totais aqui mesmo, sem consultar mapas e saldos de novo.
 const tirarDaTela=reg=>{
  for(const lista of [vivos,vencidos,em7,elegiveis]){const i=lista.indexOf(reg);if(i>=0)lista.splice(i,1);}
  if(!vivos.some(x=>x.ean===reg.ean))falta.push(...saldos.filter(x=>x.ean===reg.ean));
  resumir();render();tvRender();
 };
 const makeTable=data=>table(['Produto / EAN','Mapa','Lote','Validade','Dias restantes','Quantidade','Status'],data.map(r=>`<tr><td><strong>${H(r.descricao||r.ean)}</strong><span class="second">${H(r.ean)}</span></td><td>${H(r.mapa_nome)}</td><td>${H(r.lote)}</td><td>${dataBR(r.validade)}</td><td>${H(diasVencimento(r.validade)??'—')}</td><td>${H(r.quantidade)}</td><td>${badgeValidade(r.validade,r.secao)}</td></tr>`));
 const render=()=>{const q=$('#ctrl-search').value.trim().toLowerCase(),st=$('#ctrl-status').value;
  filtered=vivos.filter(x=>(!q||[x.ean,x.descricao,x.lote,x.codigoInterno].join(' ').toLowerCase().includes(q))&&(st==='todos'||st==='vencido'&&statusVal(x.validade,x.secao)[0]==='Vencido'||st==='a-vencer'&&statusVal(x.validade,x.secao)[0]==='A vencer'||st==='vendavel'&&statusVal(x.validade,x.secao)[0]==='Vendável'||st==='sete'&&em7.includes(x)||st==='elegiveis'&&elegiveis.includes(x)));
  const sz=Number($('#ctrl-page-size').value),np=Math.max(1,Math.ceil(filtered.length/sz));page=Math.min(page,np-1);
  $('#ctrl-list').innerHTML=makeTable(filtered.slice(page*sz,(page+1)*sz));$('#ctrl-count').textContent=`${filtered.length} registros · ${filtered.reduce((n,x)=>n+Number(x.quantidade||0),0)} unidades`;
  $('#ctrl-pages').textContent=`Página ${page+1} de ${np}`;$('#ctrl-prev').disabled=page===0;$('#ctrl-next').disabled=page>=np-1;
 };
 $('#ctrl-search').oninput=()=>{page=0;render();};$('#ctrl-status').onchange=()=>{page=0;render();};$('#ctrl-page-size').onchange=()=>{page=0;render();};
 $('#ctrl-prev').onclick=()=>{page--;render();};$('#ctrl-next').onclick=()=>{page++;render();};
 $('#ctrl-export').onclick=()=>exportCsv('controle-validades-'+nowBrISO()+'.csv',['Mapa','EAN','Descricao','Lote','Validade','Quantidade','Dias','Status'],filtered.map(x=>[x.mapa_nome,x.ean,x.descricao,x.lote,x.validade,x.quantidade,diasVencimento(x.validade),statusVal(x.validade,x.secao)[0]]));
 const eligibleHeader=['Código/EAN','Descrição','Lote','Validade','Dias','Quantidade','Funcionário / Aba','Ações'];
 const tvTable=data=>table(eligibleHeader,data.map(r=>`<tr><td>${H(r.codigoInterno||r.ean)}</td><td>${H(r.descricao||'Sem descrição')}</td><td>${H(r.lote)}</td><td>${dataBR(r.validade)}</td><td>${H(diasVencimento(r.validade))}</td><td>${H(r.quantidade)}</td><td>${H(r.mapa_nome)}</td><td>${isAdmin()?`<button type="button" class="action-link danger-text" data-tv-retirar="${H(r.id)}" title="Retirar da Loja (registrado no histórico)">Retirar da Loja</button>`:'—'}</td></tr>`));
 let tvPagina=0,tvFiltrados=[];
 const tvRender=()=>{
  const busca=$('#tv-search').value.toLocaleLowerCase('pt-BR').trim(),owner=$('#tv-owner').value;
  tvFiltrados=elegiveis.filter(r=>(!owner||r.mapa_nome===owner)&&(!busca||[r.ean,r.codigoInterno,r.descricao,r.lote,r.mapa_nome].join(' ').toLocaleLowerCase('pt-BR').includes(busca)));
  const size=Number($('#tv-size').value),pages=Math.max(1,Math.ceil(tvFiltrados.length/size));tvPagina=Math.min(tvPagina,pages-1);
  $('#tv-list').innerHTML=tvTable(tvFiltrados.slice(tvPagina*size,(tvPagina+1)*size));
  $('#tv-count').textContent=`${tvFiltrados.length} produtos elegíveis · ${tvFiltrados.reduce((n,r)=>n+Number(r.quantidade||0),0)} unidades`;
  $('#tv-pages').textContent=`Página ${tvPagina+1} de ${pages}`;$('#tv-prev').disabled=tvPagina===0;$('#tv-next').disabled=tvPagina>=pages-1;
 };
 $('#tv-search').oninput=$('#tv-owner').onchange=$('#tv-size').onchange=()=>{tvPagina=0;tvRender();};
 $('#tv-prev').onclick=()=>{tvPagina--;tvRender();};$('#tv-next').onclick=()=>{tvPagina++;tvRender();};
 $('#ctrl-list').addEventListener('rv:filtros-restaurados',e=>{const n=Number(e.detail?.paginas?.['ctrl-pages']);if(n>0){page=n-1;render();}},{once:true});
 $('#tv-list').addEventListener('rv:filtros-restaurados',e=>{const n=Number(e.detail?.paginas?.['tv-pages']);if(n>0){tvPagina=n-1;tvRender();}},{once:true});
 $('#tv-export').onclick=()=>exportCsv('tentativa-de-venda-'+nowBrISO()+'.csv',eligibleHeader.slice(0,7),tvFiltrados.map(r=>[r.codigoInterno||r.ean,r.descricao,r.lote,r.validade,diasVencimento(r.validade),r.quantidade,r.mapa_nome]));
 $('#tv-print').onclick=()=>printableTable('#tv-list',()=>tvTable(tvFiltrados));
 $('#tv-list').onclick=async e=>{
  const btn=e.target.closest('[data-tv-retirar]');if(!btn||!isAdmin())return;
  const reg=elegiveis.find(x=>x.id===btn.dataset.tvRetirar);if(!reg)return;
  if(!await confirmDialog('Retirar da Loja',`Remover ${reg.descricao||reg.ean} (lote ${reg.lote}) da lista de produtos da loja? O registro será preservado para auditoria.`))return;
  btn.disabled=true;
  try{await request('/mapas/retirar-loja',{method:'POST',body:{id:reg.id}});toast('Registro retirado da loja e auditado.');tirarDaTela(reg);}
  catch(err){toast(err.message,true);btn.disabled=false;}
 };
 // V190: cartões de indicador clicáveis levam à lista já filtrada.
 for(const b of $('#content').querySelectorAll('[data-ctrl-filtro]'))b.onclick=()=>{
  const f=b.dataset.ctrlFiltro;
  if(f==='falta'){$('#ctrl-falta').closest('.card').scrollIntoView({behavior:'smooth',block:'start'});return;}
  $('#ctrl-status').value=f;page=0;render();
  $('#ctrl-search').closest('.card').scrollIntoView({behavior:'smooth',block:'start'});
 };
 resumir();tvRender();
 $('#ctrl-print').onclick=()=>printableTable('#ctrl-list',()=>makeTable(filtered));$('#ctrl-update').onclick=()=>renderRoute(state.route);render();
}
  return controleValidade(...args);
}
