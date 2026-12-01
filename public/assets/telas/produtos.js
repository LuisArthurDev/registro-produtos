/* Tela "produtos" — separada de app.js na V93, com o código da tela INALTERADO.
 * As dependências chegam do app.js por parâmetro (mesmo padrão de organizacao-secoes.js e visualizacao.js).
 * Lista gerada por análise de escopo: só constantes e funções do app.js, nunca variáveis mutáveis. */
export function telaProdutos(ctx, ...args) {
  const { $, H, confirmDialog, header, isAdmin, request, table, toast } = ctx;
async function produtos(){
 const d=await request('/produtos?limite=200');
 const selecionados=new Set();let apresentados=[];
 $('#content').innerHTML=header('Produtos EAN','Catálogo com EAN, Código Interno, Descrição, Seção e Grupo do relatório ODS.',isAdmin()?'<button class="primary" id="add-product" type="button">Adicionar produto</button>':'')+
 `<section class="card card-pad"><div class="filter-row"><input id="product-search" class="wide" placeholder="EAN, código, descrição ou grupo"><button id="product-go" class="primary" type="button">Pesquisar</button></div>
 ${isAdmin()?'<div class="panel-actions formula-bulk-controls"><label class="toolbar-checkbox"><input id="product-select-page" type="checkbox"> Selecionar resultados desta busca</label><button type="button" class="btn-outline" id="product-formula-on" data-icon-keep-label disabled>Marcar Fórmulas Especiais</button><button type="button" class="btn-outline" id="product-formula-off" data-icon-keep-label disabled>Desmarcar Fórmulas Especiais</button><button type="button" class="btn-outline" id="product-unselect" disabled>Limpar seleção</button><span id="product-selected-count" role="status" aria-live="polite">0 selecionado(s)</span></div>':''}<div id="product-list"></div></section>`;
 const atualizarSelecao=()=>{
  if(!isAdmin())return;
  const cb=$('#product-select-page');if(!cb)return;
  cb.checked=apresentados.length>0&&apresentados.every(x=>selecionados.has(x.ean));
  cb.indeterminate=apresentados.some(x=>selecionados.has(x.ean))&&!cb.checked;
  for(const id of ['product-formula-on','product-formula-off','product-unselect'])$('#'+id).disabled=!selecionados.size;
  $('#product-selected-count').textContent=`${selecionados.size} EAN(s) selecionado(s)`;
 };
 const render=a=>{
  apresentados=a;
  $('#product-list').innerHTML=table([...(isAdmin()?['Selecionar']:[]),'EAN','Cód. interno','Descrição','Seção','Grupo','Fórmulas Especiais',...(isAdmin()?['Ações']:[])],a.map(r=>`<tr>${isAdmin()?`<td><input type="checkbox" class="row-select" data-select-product="${H(r.ean)}" ${selecionados.has(r.ean)?'checked':''} aria-label="Selecionar EAN ${H(r.ean)}"></td>`:''}<td>${H(r.ean)}</td><td>${H(r.codigo_interno||'—')}</td><td>${H(r.descricao)}</td><td>${H(r.secao||'—')}</td><td>${H(r.grupo||'—')}</td><td>${r.formula_especial?'<span class="pill amber">Sim · Queima/Procfit bloqueados</span>':'Não'}</td>${isAdmin()?`<td><button class="action-link" type="button" title="Editar produto ${H(r.ean)}" aria-label="Editar produto ${H(r.ean)}" data-edit-product="${H(r.id)}">Editar</button><button class="action-link" type="button" data-product-formula="${H(r.ean)}" data-formula-value="${r.formula_especial?'false':'true'}">${r.formula_especial?'Desativar Fórmula Especial':'Ativar Fórmula Especial'}</button></td>`:''}</tr>`));
  atualizarSelecao();
  $('#product-list').querySelectorAll('[data-select-product]').forEach(cb=>cb.addEventListener('change',()=>{
    if(cb.checked)selecionados.add(cb.dataset.selectProduct);else selecionados.delete(cb.dataset.selectProduct);
    atualizarSelecao();
  }));
  $('#product-list').querySelectorAll('[data-edit-product]').forEach(btn=>btn.addEventListener('click',()=>abrirProduto(a.find(x=>x.id===btn.dataset.editProduct))));
  $('#product-list').querySelectorAll('[data-product-formula]').forEach(btn=>btn.addEventListener('click',async()=>{
    const valor=btn.dataset.formulaValue==='true',ean=btn.dataset.productFormula;
    if(!await confirmDialog('Fórmulas Especiais',`${valor?'Ativar':'Desativar'} Fórmula Especial para o EAN ${ean}?`))return;
    try{await request('/produtos/formula-especial',{method:'POST',body:{ean,formula_especial:valor}});toast('Fórmula Especial atualizada.');await search();}catch(err){toast(err.message,true);}
  }));
 };
 render(d.produtos||[]);
 const search=async()=>{try{const q=$('#product-search').value.trim(),r=await request('/produtos?q='+encodeURIComponent(q)+'&limite=100');render(r.produtos||[]);}catch(e){toast(e.message,true);}};
 $('#product-go').onclick=search;$('#product-search').onkeydown=e=>{if(e.key==='Enter')search();};
 if(!isAdmin())return;
 $('#product-select-page').onchange=e=>{for(const p of apresentados){if(e.target.checked)selecionados.add(p.ean);else selecionados.delete(p.ean);}render(apresentados);};
 $('#product-unselect').onclick=()=>{selecionados.clear();render(apresentados);};
 async function aplicarLote(ativo){
   const eans=[...selecionados];
   if(!eans.length)return toast('Selecione os produtos primeiro.',true);
   if(eans.length>500)return toast('Selecione até 500 EANs em uma operação.',true);
   if(!await confirmDialog('Fórmulas Especiais em lote',`${ativo?'Marcar':'Desmarcar'} ${eans.length} produto(s)? A regra vale para todos os mapas desses EANs.`))return;
   const btn=$('#product-formula-'+(ativo?'on':'off'));btn.disabled=true;
   try{
     const resultado=await request('/produtos/formulas-lote',{method:'POST',body:{eans,formula_especial:ativo}});
     selecionados.clear();toast(`${resultado.selecionados} produto(s) processado(s); ${resultado.alterados} alterado(s).`);
     await search();
   }catch(err){toast('Nenhum produto foi atualizado: '+err.message,true);atualizarSelecao();}
 }
 $('#product-formula-on').onclick=()=>void aplicarLote(true);
 $('#product-formula-off').onclick=()=>void aplicarLote(false);
 const dialog=$('#product-dialog'),form=$('#product-modal-form');
 async function carregarSecoes(secaoAtual=''){
  const dados=await request('/produtos/secoes');
  const select=form.elements.secao;
  const opcoes=[...new Set([...(dados.secoes||[]),secaoAtual].filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  select.innerHTML='<option value="">Selecione uma seção</option>'+opcoes.map(x=>`<option value="${H(x)}">${H(x)}</option>`).join('');
  select.value=secaoAtual||'';
 }
 async function abrirProduto(produto=null){
   form.reset();form.dataset.editId=produto?.id||'';
   $('#product-modal-error').hidden=true;
   const titulo=dialog.querySelector('h3');if(titulo)titulo.textContent=produto?'Editar produto EAN':'Adicionar produto EAN';
   try{await carregarSecoes(produto?.secao||'');}catch(e){toast('Não foi possível consultar todas as seções: '+e.message,true);form.elements.secao.innerHTML='<option value="">Selecione uma seção</option>';}
   for(const key of ['ean','codigo_interno','descricao','grupo'])if(form.elements[key])form.elements[key].value=produto?.[key]||'';
   if(form.elements.formula_especial)form.elements.formula_especial.checked=produto?.formula_especial===true;
   $('#product-modal-cancel').onclick=()=>dialog.close();
   form.onsubmit=async e=>{e.preventDefault();const body=Object.fromEntries(new FormData(form)),btn=form.querySelector('[type="submit"]');body.formula_especial=form.elements.formula_especial.checked;btn.disabled=true;
     try{
       if(!form.dataset.editId){
         const encontrado=await request('/produtos?q='+encodeURIComponent(body.ean)+'&limite=3');
         const jaExiste=(encontrado.produtos||[]).find(x=>x.ean===body.ean);
         if(jaExiste){dialog.close();toast('EAN já cadastrado. Abrindo a edição.');await abrirProduto(jaExiste);return;}
       }
       await request('/produtos',{method:form.dataset.editId?'PATCH':'POST',body:{...body,...(form.dataset.editId?{id:form.dataset.editId}:{})}});
       dialog.close();toast('Produto salvo no catálogo.');await search();
     }catch(err){$('#product-modal-error').textContent=err.message;$('#product-modal-error').hidden=false;}
     finally{btn.disabled=false;}
   };
   dialog.showModal();
 }
 $('#add-product').onclick=()=>abrirProduto();
}
  return produtos(...args);
}
