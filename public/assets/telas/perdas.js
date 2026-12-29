/* Tela "perdas" — separada de app.js na V93, com o código da tela INALTERADO.
 * As dependências chegam do app.js por parâmetro (mesmo padrão de organizacao-secoes.js e visualizacao.js).
 * Lista gerada por análise de escopo: só constantes e funções do app.js, nunca variáveis mutáveis. */
export function telaPerdas(ctx, ...args) {
  const { $, H, confirmDialog, dataBR, dtBR, getMaps, header, pill, printableTable, request, state, statusVal, table, toast } = ctx;
async function perdas(){
 const rotaAlvo=state.route;
 const [v,m]=await Promise.all([request('/vencidos'),getMaps()]),items=v.registros||[],salon=m.filter(x=>statusVal(x.validade,x.secao)[0]==='Vencido'&&Number(x.quantidade)>0);
 if(state.route!==rotaAlvo)return;   // trocou de aba enquanto carregava
 let tab='retirados',q='';const danificado=x=>x.motivo==='danificado';
 const showEan=x=>x.ean_resolvido||x.ean||'Não informado';
 $('#content').innerHTML=header('Perdas e retiradas','Registros de produtos vencidos, danificados e produtos vencidos ainda em mapas.',
 '<button class="btn-outline" id="loss-print" type="button">Imprimir</button>')+
 `<div class="stat-grid"><div class="card stat"><small>Retirados / Vencidos</small><strong id="loss-n-retirados"></strong></div><div class="card stat"><small>Danificados</small><strong id="loss-n-danificados"></strong></div><div class="card stat warn"><small>Vencidos nos mapas</small><strong>${salon.length}</strong></div><div class="card stat"><small>Unidades registradas</small><strong id="loss-n-unidades"></strong></div></div>
 <section class="card card-pad"><div class="page-subnav"><button class="btn-outline" data-loss-tab="retirados" aria-pressed="true">Retirados</button><button class="btn-outline" data-loss-tab="danificados" aria-pressed="false">Danificados</button><button class="btn-outline" data-loss-tab="salao" aria-pressed="false">Vencidos no mapa</button></div>
 <div class="filter-row"><input id="loss-search" class="wide" placeholder="Buscar EAN, descrição ou lote"><button id="loss-new" class="primary" type="button">Adicionar danificado</button></div><p id="loss-total" class="footer-hint"></p><div id="loss-list"></div></section>
 <dialog id="loss-edit-dialog" class="dialog operational-dialog"><form id="loss-edit-form" class="dialog-inner"><h2>Editar registro de Perdas</h2><div class="form-grid"><label>EAN<input name="ean" inputmode="numeric" maxlength="14"></label><label>Código interno<input name="codigo_interno"></label><label class="full">Descrição<input name="descricao_original"></label><label>Lote<input name="lote" maxlength="100"></label><label>Validade<input name="validade" type="date"></label><label>Quantidade<input name="quantidade" type="number" min="1" max="999999" step="1" required></label><label>Motivo<select name="motivo"><option value="vencido">Vencido</option><option value="danificado">Danificado</option><option value="retirado">Retirado</option></select></label></div><p id="loss-edit-error" class="error-note" role="alert" hidden></p><div class="dialog-actions"><button type="button" id="loss-edit-cancel" class="btn-outline">Cancelar</button><button class="primary" type="submit" id="loss-edit-save">Salvar alterações</button></div></form></dialog>
 <section class="card card-pad secondary-card" id="loss-form-card" hidden><h2>Registrar produto danificado</h2><form id="loss-form" class="form-grid"><label>EAN<input name="ean" inputmode="numeric" pattern="[0-9]{8,14}"></label><label>Código interno<input name="codigo_interno"></label><label class="full">Descrição<input name="descricao_original" required></label><label>Lote<input name="lote"></label><label>Validade<input name="validade" type="date" required></label><label>Quantidade<input name="quantidade" type="number" min="1" required></label><div class="form-actions"><button class="primary">Salvar danificado</button></div></form></section>`;
 // V177: totais e lista saem de items; depois de mexer em um registro, só ele muda.
 const draw=()=>{const danificados=items.filter(danificado),retirados=items.filter(x=>!danificado(x)),list=tab==='danificados'?danificados:tab==='salao'?salon:retirados,found=list.filter(x=>[x.ean,x.ean_resolvido,x.descricao,x.descricao_original,x.lote].join(' ').toLowerCase().includes(q));
 $('#loss-n-retirados').textContent=retirados.length;$('#loss-n-danificados').textContent=danificados.length;$('#loss-n-unidades').textContent=items.reduce((a,x)=>a+Number(x.quantidade||0),0);
 $('#loss-total').textContent=`${found.length} registro(s)`;
 $('#loss-list').innerHTML=table(['EAN','Descrição','Lote','Validade','Quantidade','Registrado em',...(tab==='salao'?[]:['Ações'])],found.map(x=>`<tr><td>${H(showEan(x))}</td><td>${H(x.descricao||x.descricao_original||'Sem descrição')}</td><td>${H(x.lote)}</td><td>${dataBR(x.validade)}</td><td>${H(x.quantidade)}</td><td>${tab==='salao'?H(x.mapa_nome):dtBR(x.criado_em)}</td>${tab!=='salao'?`<td class="row-actions"><button type="button" class="action-link" data-loss-edit="${H(x.id)}">Editar</button><button type="button" class="action-link danger-text" data-loss-delete="${H(x.id)}">Excluir</button>${tab==='danificados'?(x.retirado_em?pill('Retirado','green'):`<button type="button" class="action-link" data-remove-damaged="${H(x.id)}">Confirmar retirada</button>`):''}</td>`:''}</tr>`));};
 for(const b of document.querySelectorAll('[data-loss-tab]'))b.onclick=()=>{tab=b.dataset.lossTab;document.querySelectorAll('[data-loss-tab]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));draw();};
 $('#loss-search').oninput=e=>{q=e.target.value.toLowerCase();draw();};$('#loss-new').onclick=()=>{$('#loss-form-card').hidden=!$('#loss-form-card').hidden;};
 $('#loss-print').onclick=()=>printableTable('#loss-list',()=>$('#loss-list').innerHTML);
 const editDlg=$('#loss-edit-dialog'),editForm=$('#loss-edit-form');let editId='';$('#loss-edit-cancel').onclick=()=>editDlg.close();
 $('#loss-list').onclick=async e=>{
  const editar=e.target.closest('[data-loss-edit]'),excluir=e.target.closest('[data-loss-delete]'),retirar=e.target.closest('[data-remove-damaged]');
  if(!editar&&!excluir&&!retirar)return;
  const id=editar?.dataset.lossEdit||excluir?.dataset.lossDelete||retirar?.dataset.removeDamaged,item=items.find(x=>x.id===id);if(!item)return;
  if(editar){editId=id;editForm.reset();for(const key of ['ean','codigo_interno','descricao_original','lote','validade','quantidade','motivo'])editForm.elements[key].value=key==='validade'?String(item[key]||'').slice(0,10):(item[key]??'');$('#loss-edit-error').hidden=true;editDlg.showModal();return;}
  if(excluir){if(!await confirmDialog('Excluir registro de Perdas',`Excluir ${item.ean||item.codigo_interno} (lote ${item.lote||'—'}) da listagem? Os dados serão preservados para auditoria.`))return;
   excluir.disabled=true;try{await request('/vencidos',{method:'DELETE',body:{id}});toast('Registro de Perdas excluído.');items.splice(items.indexOf(item),1);draw();}catch(err){toast(err.message,true);excluir.disabled=false;}return;}
  if(!await confirmDialog('Confirmar retirada','Confirmar que o danificado foi retirado da loja? O registro será preservado no histórico.'))return;
  try{await request('/vencidos/retirar',{method:'POST',body:{id}});toast('Retirada confirmada.');item.retirado_em=new Date().toISOString();draw();}catch(err){toast(err.message,true);}
 };
 editForm.onsubmit=async e=>{e.preventDefault();if(!editForm.reportValidity())return;const btn=$('#loss-edit-save');btn.disabled=true;$('#loss-edit-error').hidden=true;
  const data={...Object.fromEntries(new FormData(editForm)),id:editId,quantidade:Number(editForm.elements.quantidade.value)};
  try{const r=await request('/vencidos',{method:'PATCH',body:data});editDlg.close();toast('Perdas atualizadas.');Object.assign(items.find(x=>x.id===data.id),r.registro);draw();}
  catch(err){$('#loss-edit-error').textContent=err.message;$('#loss-edit-error').hidden=false;}finally{btn.disabled=false;}
 };
 $('#loss-form').onsubmit=async e=>{e.preventDefault();const form=e.target,body={...Object.fromEntries(new FormData(form)),motivo:'danificado',quantidade:Number(form.elements.quantidade.value)};
  if(!body.ean&&!body.codigo_interno)return toast('Informe EAN ou código interno.',true);
  try{const r=await request('/vencidos',{method:'POST',body});toast('Danificado registrado.');items.unshift(r.registro);form.reset();draw();}catch(err){toast(err.message,true);}
 };draw();
}
  return perdas(...args);
}
