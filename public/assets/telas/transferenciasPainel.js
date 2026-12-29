/* Tela "transferenciasPainel" — separada de app.js na V93, com o código da tela INALTERADO.
 * As dependências chegam do app.js por parâmetro (mesmo padrão de organizacao-secoes.js e visualizacao.js).
 * Lista gerada por análise de escopo: só constantes e funções do app.js, nunca variáveis mutáveis. */
export function telaTransferenciasPainel(ctx, ...args) {
  const { $, H, confirmDialog, dataBR, dtBR, exportCsv, header, isAdmin, newId, nowBrISO, printableTable, renderRoute, request, state, table, toast } = ctx;
async function transferenciasPainel(){
 if(!isAdmin())throw new Error('Somente o Administrador de Loja acessa Transferências.');
 const rotaAlvo=state.route;
 const response=await request('/transferencias');const registros=response.registros||[];
 if(state.route!==rotaAlvo)return;   // trocou de aba enquanto carregava
 let page=0,filtered=[];
 $('#content').innerHTML=header('Transferências','Transferências recebidas pela sua loja; todos os movimentos são auditados.',
 '<button class="primary" id="transfer-new" type="button">Registrar Transferência</button><button class="btn-outline" id="transfer-print" type="button">Imprimir</button><button class="btn-outline" id="transfer-csv" type="button">Exportar CSV</button>')+
 `<section class="card card-pad"><div class="filter-row"><input class="wide" id="transfer-search" placeholder="EAN, descrição, lote, romaneio ou origem"><label>Por página <select id="transfer-size"><option>15</option><option>25</option><option>50</option></select></label><button type="button" id="transfer-refresh" class="btn-outline">Atualizar</button></div><p id="transfer-count" class="footer-hint"></p><div id="transfer-list"></div><div class="pager"><button type="button" id="transfer-prev" class="btn-outline">Anterior</button><span id="transfer-pages"></span><button type="button" id="transfer-next" class="btn-outline">Próxima</button></div></section>
 <dialog id="transfer-dialog" class="dialog operational-dialog"><form id="transfer-form" class="dialog-inner"><h2 id="transfer-title">Registrar Transferência</h2><p class="footer-hint">A loja de destino é definida pela sua sessão e não pode ser modificada.</p><div class="form-grid">
 <label>EAN<input name="ean" inputmode="numeric" pattern="[0-9]{8,14}" maxlength="14" required></label><label>Lote<input name="lote" maxlength="100" required></label>
 <label>Validade<input name="validade" type="date" required></label><label>Quantidade<input name="quantidade" type="number" min="1" max="999999" step="1" required></label>
 <label>Loja de origem<input name="loja_origem" pattern="[0-9]{1,12}" inputmode="numeric" maxlength="12" required></label><label>Romaneio<input name="romaneio" maxlength="100" required></label>
 <div class="notice full">Loja de destino: ${H(state.user.loja)} (automaticamente)</div></div>
 <div class="dialog-actions"><button type="button" id="transfer-cancel" class="btn-outline">Cancelar</button><button type="submit" class="primary" id="transfer-save">Salvar Transferência</button></div><p id="transfer-error" role="alert" class="error-note" hidden></p></form></dialog>`;
 const form=$('#transfer-form'),dlg=$('#transfer-dialog');let editId='',requestId='';
 const renderRows=records=>table(['Data','Produto / EAN','Lote','Validade','Qtd.','Origem','Romaneio','Ações'],records.map(r=>`<tr><td>${dtBR(r.criado_em)}</td><td><strong>${H(r.descricao||'Sem descrição')}</strong><span class="second">${H(r.ean_resolvido||r.ean)}</span></td><td>${H(r.lote)}</td><td>${dataBR(r.validade)}</td><td>${H(r.quantidade)}</td><td>${H(r.loja_origem)}</td><td>${H(r.romaneio)}</td><td class="row-actions"><button type="button" class="action-link" data-transfer-edit="${H(r.id)}">Editar</button><button type="button" class="action-link danger-text" data-transfer-delete="${H(r.id)}">Excluir</button></td></tr>`));
 const draw=()=>{const size=Number($('#transfer-size').value),total=Math.max(1,Math.ceil(filtered.length/size));page=Math.min(page,total-1);$('#transfer-list').innerHTML=renderRows(filtered.slice(page*size,(page+1)*size));$('#transfer-count').textContent=`${filtered.length} transferência(s)`;$('#transfer-pages').textContent=`Página ${page+1} de ${total}`;$('#transfer-prev').disabled=page===0;$('#transfer-next').disabled=page===total-1;};
 const filtrar=()=>{const q=$('#transfer-search').value.toLowerCase().trim();filtered=registros.filter(r=>[r.ean,r.ean_resolvido,r.descricao,r.lote,r.loja_origem,r.romaneio].join(' ').toLowerCase().includes(q));};
 const apply=()=>{filtrar();page=0;draw();},redesenhar=()=>{filtrar();draw();};   // V177: redesenhar mantém a página
 const abrir=registro=>{form.reset();editId=registro?.id||'';requestId=editId?'':newId();$('#transfer-title').textContent=editId?'Editar Transferência':'Registrar Transferência';$('#transfer-error').hidden=true;
  if(registro)for(const key of ['ean','lote','validade','quantidade','loja_origem','romaneio'])form.elements[key].value=key==='validade'?String(registro[key]||'').slice(0,10):registro[key]??'';
  dlg.showModal();form.elements.ean.focus();};
 $('#transfer-new').onclick=()=>abrir(null);$('#transfer-cancel').onclick=()=>dlg.close();$('#transfer-refresh').onclick=()=>renderRoute(state.route);
 $('#transfer-search').oninput=apply;$('#transfer-size').onchange=apply;$('#transfer-prev').onclick=()=>{page--;draw();};$('#transfer-next').onclick=()=>{page++;draw();};
 $('#transfer-list').addEventListener('rv:filtros-restaurados',e=>{const n=Number(e.detail?.paginas?.['transfer-pages']);if(n>0){page=n-1;draw();}},{once:true});
 $('#transfer-print').onclick=()=>printableTable('#transfer-list',()=>renderRows(filtered));
 $('#transfer-csv').onclick=()=>exportCsv('transferencias-'+nowBrISO()+'.csv',['Data','EAN','Descrição','Lote','Validade','Quantidade','Origem','Destino','Romaneio'],filtered.map(r=>[r.criado_em,r.ean,r.descricao,r.lote,r.validade,r.quantidade,r.loja_origem,r.loja_destino,r.romaneio]));
 $('#transfer-list').onclick=async e=>{
  const edit=e.target.closest('[data-transfer-edit]'),del=e.target.closest('[data-transfer-delete]');if(!edit&&!del)return;
  const id=edit?.dataset.transferEdit||del?.dataset.transferDelete,reg=registros.find(r=>r.id===id);if(!reg)return;
  if(edit){abrir(reg);return;}
  if(!await confirmDialog('Excluir Transferência',`Excluir a transferência ${reg.romaneio||reg.ean} da listagem? Os dados originais permanecerão na auditoria.`))return;
  del.disabled=true;try{await request('/transferencias',{method:'DELETE',body:{id:reg.id}});toast('Transferência excluída e auditada.');registros.splice(registros.indexOf(reg),1);redesenhar();}catch(err){toast(err.message,true);del.disabled=false;}
 };
 form.onsubmit=async e=>{e.preventDefault();if(!form.reportValidity())return;
  const data={...Object.fromEntries(new FormData(form)),quantidade:Number(form.elements.quantidade.value)};
  if(data.loja_origem===String(state.user.loja))return toast('A loja de origem deve ser diferente da loja de destino.',true);
  if(!editId)data.requestId=requestId;
  const btn=$('#transfer-save');btn.disabled=true;$('#transfer-error').hidden=true;
  try{const r=await request('/transferencias',{method:editId?'PATCH':'POST',body:editId?{...data,id:editId}:data});dlg.close();requestId='';toast(editId?'Transferência atualizada.':'Transferência registrada.');
   if(!r.registro)return void await renderRoute(state.route);          // reenvio que o servidor já tinha gravado
   if(editId)Object.assign(registros.find(x=>x.id===editId),r.registro);else registros.unshift(r.registro);
   redesenhar();}
  catch(err){$('#transfer-error').textContent=err.message;$('#transfer-error').hidden=false;}
  finally{btn.disabled=false;}
 };apply();
}
  return transferenciasPainel(...args);
}
