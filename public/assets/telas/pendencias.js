/* Tela "pendencias" — separada de app.js na V93, com o código da tela INALTERADO.
 * As dependências chegam do app.js por parâmetro (mesmo padrão de organizacao-secoes.js e visualizacao.js).
 * Lista gerada por análise de escopo: só constantes e funções do app.js, nunca variáveis mutáveis. */
export function telaPendencias(ctx, ...args) {
  const { $, H, header, openPendingActions, pill, request, state, table } = ctx;
async function pendencias(){
 const rotaAlvo=state.route;
 const data=await request('/pendencias',{timeout:55000});
 if(state.route!==rotaAlvo)return;   // trocou de aba enquanto carregava
 const catalogo=data.catalogo||[], migracao=data.migracao||[], lacunas=data.lancamentos||[];
 const all=[...lacunas.map(v=>({...v,_tipo:'lancamento',_id:v.id,tabela_origem:'mapa_lancamentos',
   motivo:'EAN não encontrado no catálogo',dados:{...v.mapa_lancamentos,loja_id:v.loja_id,ean:v.ean,lancamento_id:v.lancamento_id}})),
   ...migracao.map(v=>({...v,_tipo:'migracao',_id:v.origem_migracao})),
   ...catalogo.map(v=>({...v,_tipo:'catalogo',_id:v.codigo_original}))];
 $('#content').innerHTML=header('Pendências','Revise EANs desconhecidos e registros históricos. Ignorar não apaga lançamentos.')+
 `<section class="card card-pad"><div class="stat-grid" style="margin-bottom:20px"><div class="stat card"><small>EANs não encontrados nos lançamentos</small><strong data-pend-total="lancamento">${lacunas.length}</strong><p>Produtos lançados sem cadastro no catálogo</p></div><div class="stat card"><small>Catálogo para revisão</small><strong data-pend-total="catalogo">${catalogo.length}</strong><p>Produtos com código de barras incompleto ou irregular</p></div><div class="stat card"><small>Registros operacionais</small><strong data-pend-total="migracao">${migracao.length}</strong><p>Mapas, vencidos e Queima</p></div></div>
 <div class="filter-row"><input id="pending-search" class="wide" placeholder="Pesquisar EAN, lote, mapa ou motivo" aria-label="Pesquisar pendências"><select id="pending-kind"><option value="">Todas</option><option value="lancamento">EAN não encontrado</option><option value="catalogo">Produtos EAN legados</option><option value="migracao">Migração de mapas</option></select></div>
 <p id="pending-count" class="footer-hint"></p><div id="pending-table"></div></section>`;
 const area=$('#pending-table');
 const render=()=>{
  const q=$('#pending-search').value.toLowerCase().trim(),tipo=$('#pending-kind').value;
  const selected=all.filter(r=>(!tipo||r._tipo===tipo)&&(!q||[r.codigo_original,r.codigo_interno,r.descricao,r.motivo,r.tabela_origem,JSON.stringify(r.dados||{})].join(' ').toLowerCase().includes(q)));
  $('#pending-count').textContent=`${selected.length} pendência(s) localizada(s).`;
  area.innerHTML=table(['Origem','Identificação','Motivo','Ação'],selected.slice(0,500).map(r=>{
    const d=r.dados||{};const title=r._tipo==='catalogo'?`Código original: ${r.codigo_original}`:`${r.tabela_origem} · ${d.mapa_nome||d.mapa_origem||d.loja_id||'sem loja'}`;
    const sub=r._tipo==='catalogo'?r.descricao||'Sem descrição':`${d.ean||d.codigo_interno||'Sem EAN'} · ${d.lote||'Sem lote'}`;
    return `<tr><td>${pill(r._tipo==='lancamento'?'EAN desconhecido':r._tipo==='catalogo'?'Produto EAN':'Registro','amber')}</td><td><strong>${H(title)}</strong><span class="second">${H(sub)}</span></td><td>${H(r.motivo)}</td><td><button class="action-link" type="button" data-pending-id="${H(r._id)}" data-pending-type="${H(r._tipo)}">Ações</button></td></tr>`;
  }));
  if(selected.length>500)area.insertAdjacentHTML('beforeend','<p class="footer-hint">Exibindo até 500 registros. Use a busca para encontrar os demais.</p>');
 };
 $('#pending-search').addEventListener('input',render);$('#pending-kind').addEventListener('change',render);
 area.onclick=e=>{const b=e.target.closest('[data-pending-id]');if(!b)return;const r=all.find(x=>x._tipo===b.dataset.pendingType&&x._id===b.dataset.pendingId);if(r)openPendingActions(r,()=>{   // V177: resolvida sai da lista, sem recarregar as outras
  all.splice(all.indexOf(r),1);document.querySelectorAll('[data-pend-total]').forEach(x=>{x.textContent=all.filter(y=>y._tipo===x.dataset.pendTotal).length;});render();});};
 render();
}
  return pendencias(...args);
}
