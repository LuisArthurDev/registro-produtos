/* Tela "produtos" — separada de app.js na V93, com o código da tela INALTERADO.
 * As dependências chegam do app.js por parâmetro (mesmo padrão de organizacao-secoes.js e visualizacao.js).
 * Lista gerada por análise de escopo: só constantes e funções do app.js, nunca variáveis mutáveis. */
export function telaProdutos(ctx, ...args) {
  const { $, H, confirmDialog, header, isAdmin, request, table, toast } = ctx;
async function produtos(){
 const selecionados=new Set();let apresentados=[];
 let pagina=0,termoAtual='',temMais=false;const TAM=50;   // V190: paginação no servidor
 $('#content').innerHTML=header('Produtos EAN','Catálogo com EAN, Código Interno, Descrição, Seção e Grupo do relatório ODS.',isAdmin()?'<button class="primary" id="add-product" type="button">Adicionar produto</button>':'')+
 `<section class="card card-pad"><div class="filter-row"><input id="product-search" class="wide" placeholder="EAN, código, descrição ou grupo"><button id="product-go" class="primary" type="button">Pesquisar</button><button id="product-multi-ean" class="btn-outline" type="button" title="Códigos Internos que têm mais de um EAN cadastrado">Códigos com vários EANs</button></div>
 ${isAdmin()?'<div class="panel-actions formula-bulk-controls"><label class="toolbar-checkbox"><input id="product-select-page" type="checkbox"> Selecionar resultados desta página</label><button type="button" class="btn-outline" id="product-formula-on" data-icon-keep-label disabled>Marcar Fórmulas Especiais</button><button type="button" class="btn-outline" id="product-formula-off" data-icon-keep-label disabled>Desmarcar Fórmulas Especiais</button><button type="button" class="btn-outline" id="product-unselect" disabled>Limpar seleção</button><span id="product-selected-count" role="status" aria-live="polite">0 selecionado(s)</span></div>':''}<div id="product-list"></div><div class="pager" id="product-pager" hidden><button id="product-prev" class="btn-outline" type="button">Anterior</button><span id="product-page-label"></span><button id="product-next" class="btn-outline" type="button">Próxima</button></div></section>`;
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
  // V127: um Código Interno pode ter vários EANs; mostra os outros EANs do mesmo código.
  const outrosEans=r=>{const o=(r.eans_do_codigo||[]).filter(e=>e!==r.ean);return o.length?`<button class="action-link" type="button" data-search-code="${H(r.codigo_interno)}" title="Ver todos os EANs do código ${H(r.codigo_interno)}">${o.length} outro(s): ${H(o.slice(0,3).join(', '))}${o.length>3?'…':''}</button>`:'—';};
  $('#product-list').innerHTML=table([...(isAdmin()?['Selecionar']:[]),'EAN','Cód. interno','Outros EANs do código','Descrição','Seção','Grupo','Fórmulas Especiais',...(isAdmin()?['Ações']:[])],a.map(r=>`<tr>${isAdmin()?`<td><input type="checkbox" class="row-select" data-select-product="${H(r.ean)}" ${selecionados.has(r.ean)?'checked':''} aria-label="Selecionar EAN ${H(r.ean)}"></td>`:''}<td>${H(r.ean)}</td><td>${H(r.codigo_interno||'—')}</td><td>${r.codigo_interno?outrosEans(r):'—'}</td><td>${H(r.descricao)}</td><td>${H(r.secao||'—')}</td><td>${H(r.grupo||'—')}</td><td>${r.formula_especial?'<span class="pill amber">Sim · Queima/Procfit bloqueados</span>':'Não'}</td>${isAdmin()?`<td><button class="action-link" type="button" title="Editar produto ${H(r.ean)}" aria-label="Editar produto ${H(r.ean)}" data-edit-product="${H(r.id)}">Editar</button>${r.codigo_interno?`<button class="action-link" type="button" title="Cadastrar outro EAN para o código ${H(r.codigo_interno)}" data-add-ean="${H(r.id)}">+ EAN</button>`:''}<button class="action-link" type="button" data-product-formula="${H(r.ean)}" data-formula-value="${r.formula_especial?'false':'true'}">${r.formula_especial?'Desativar Fórmula Especial':'Ativar Fórmula Especial'}</button></td>`:''}</tr>`));
  atualizarSelecao();
  $('#product-list').querySelectorAll('[data-select-product]').forEach(cb=>cb.addEventListener('change',()=>{
    if(cb.checked)selecionados.add(cb.dataset.selectProduct);else selecionados.delete(cb.dataset.selectProduct);
    atualizarSelecao();
  }));
  $('#product-list').querySelectorAll('[data-edit-product]').forEach(btn=>btn.addEventListener('click',()=>abrirProduto(a.find(x=>x.id===btn.dataset.editProduct))));
  $('#product-list').querySelectorAll('[data-add-ean]').forEach(btn=>btn.addEventListener('click',()=>{const base=a.find(x=>x.id===btn.dataset.addEan);if(base)abrirProduto(null,base);}));
  $('#product-list').querySelectorAll('[data-search-code]').forEach(btn=>btn.addEventListener('click',()=>{$('#product-search').value=btn.dataset.searchCode;search();}));
  $('#product-list').querySelectorAll('[data-product-formula]').forEach(btn=>btn.addEventListener('click',async()=>{
    const valor=btn.dataset.formulaValue==='true',ean=btn.dataset.productFormula;
    if(!await confirmDialog('Fórmulas Especiais',`${valor?'Ativar':'Desativar'} Fórmula Especial para o EAN ${ean}?`))return;
    try{await request('/produtos/formula-especial',{method:'POST',body:{ean,formula_especial:valor}});toast('Fórmula Especial atualizada.');for(const p of a)if(p.ean===ean)p.formula_especial=valor;render(a);}catch(err){toast(err.message,true);}
  }));
 };
 const atualizarPager=()=>{const pg=$('#product-pager');if(!pg)return;pg.hidden=false;$('#product-prev').disabled=pagina===0;$('#product-next').disabled=!temMais;$('#product-page-label').textContent=`Página ${pagina+1}`;};
 const carregar=async()=>{try{const r=await request('/produtos?q='+encodeURIComponent(termoAtual)+'&limite='+TAM+'&pagina='+pagina);temMais=!!r.temMais;render(r.produtos||[]);atualizarPager();}catch(e){toast(e.message,true);}};
 const search=()=>{termoAtual=$('#product-search').value.trim();pagina=0;return carregar();};
 await carregar();
 $('#product-prev')?.addEventListener('click',()=>{if(pagina>0){pagina--;void carregar();window.scrollTo(0,0);}});
 $('#product-next')?.addEventListener('click',()=>{if(temMais){pagina++;void carregar();window.scrollTo(0,0);}});
 // V127: lista os Códigos Internos com mais de um EAN no catálogo (SQL 056).
 $('#product-multi-ean').onclick=async()=>{
  const btn=$('#product-multi-ean');btn.disabled=true;
  try{
   const r=await request('/produtos/varios-eans',{timeout:60000,retries:0}),lista=r.codigos||[];
   apresentados=[];
   const pg=$('#product-pager');if(pg)pg.hidden=true;
   $('#product-list').innerHTML=`<p class="notice">${lista.length} Código(s) Interno(s) com mais de um EAN${lista.length>=5000?' (mostrando os 5000 primeiros)':''}. Todos os EANs do mesmo código são tratados como o mesmo produto na Queima, no TXT e na conferência de saldo.</p>`+
    table(['Cód. interno','Qtd. EANs','EANs','Descrição','Ações'],lista.map(x=>`<tr><td>${H(x.codigo)}</td><td>${H(x.total)}</td><td>${H(x.eans.join(', '))}</td><td>${H(x.descricoes.join(' / ')||'—')}</td><td><button class="action-link" type="button" data-search-code="${H(x.codigo)}">Ver EANs</button></td></tr>`));
   $('#product-list').querySelectorAll('[data-search-code]').forEach(b=>b.addEventListener('click',()=>{$('#product-search').value=b.dataset.searchCode;search();}));
  }catch(err){toast(err.message,true);}
  finally{btn.disabled=false;}
 };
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
     for(const p of apresentados)if(selecionados.has(p.ean))p.formula_especial=ativo;
     selecionados.clear();toast(`${resultado.selecionados} produto(s) processado(s); ${resultado.alterados} alterado(s).`);
     render(apresentados);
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
 // V127: aviso de EANs já cadastrados para o mesmo Código Interno (o código pode ter vários EANs).
 let aviso=$('#product-modal-eans');
 if(!aviso){aviso=document.createElement('p');aviso.id='product-modal-eans';aviso.className='muted';aviso.hidden=true;$('#product-modal-error').before(aviso);}
 let consultaCodigo=0;
 async function mostrarEansDoCodigo(){
   const codigo=String(form.elements.codigo_interno?.value||'').trim(),eanAtual=String(form.elements.ean?.value||'').trim(),n=++consultaCodigo;
   if(!/^\d{1,40}$/.test(codigo)){aviso.hidden=true;return;}
   try{
     const r=await request('/produtos?q='+encodeURIComponent(codigo)+'&limite=50');if(n!==consultaCodigo)return;
     const sz=v=>String(v||'').replace(/^0+(?=\d)/,'');
     const eans=[...new Set((r.produtos||[]).filter(p=>sz(p.codigo_interno)===sz(codigo)).flatMap(p=>p.eans_do_codigo||[p.ean]))].filter(e=>e!==eanAtual);
     aviso.textContent=eans.length?`Este Código Interno já tem ${eans.length} EAN(s): ${eans.join(', ')}. O EAN deste cadastro fica como mais um EAN do mesmo produto.`:'';
     aviso.hidden=!eans.length;
   }catch{aviso.hidden=true;}
 }
 async function abrirProduto(produto=null,base=null){
   form.reset();form.dataset.editId=produto?.id||'';
   $('#product-modal-error').hidden=true;aviso.hidden=true;
   const titulo=dialog.querySelector('h3');if(titulo)titulo.textContent=produto?'Editar produto EAN':base?`Adicionar outro EAN ao código ${base.codigo_interno}`:'Adicionar produto EAN';
   const origem=produto||base;
   try{await carregarSecoes(origem?.secao||'');}catch(e){toast('Não foi possível consultar todas as seções: '+e.message,true);form.elements.secao.innerHTML='<option value="">Selecione uma seção</option>';}
   for(const key of ['ean','codigo_interno','descricao','grupo'])if(form.elements[key])form.elements[key].value=key==='ean'&&!produto?'':origem?.[key]||'';
   if(form.elements.formula_especial)form.elements.formula_especial.checked=origem?.formula_especial===true;
   if(form.elements.codigo_interno)form.elements.codigo_interno.onchange=()=>void mostrarEansDoCodigo();
   if(origem?.codigo_interno)void mostrarEansDoCodigo();
   $('#product-modal-cancel').onclick=()=>dialog.close();
   form.onsubmit=async e=>{e.preventDefault();const body=Object.fromEntries(new FormData(form)),btn=form.querySelector('[type="submit"]');body.formula_especial=form.elements.formula_especial.checked;btn.disabled=true;
     try{
       if(!form.dataset.editId){
         const encontrado=await request('/produtos?q='+encodeURIComponent(body.ean)+'&limite=3');
         const jaExiste=(encontrado.produtos||[]).find(x=>x.ean===body.ean);
         if(jaExiste){dialog.close();toast('EAN já cadastrado. Abrindo a edição.');await abrirProduto(jaExiste);return;}
       }
       const salvo=await request('/produtos',{method:form.dataset.editId?'PATCH':'POST',body:{...body,...(form.dataset.editId?{id:form.dataset.editId}:{})}});
       dialog.close();toast('Produto salvo no catálogo.');
       // V177: edição que não mexe nos códigos muda só a linha. Código novo muda os "outros EANs": aí refaz a busca.
       const linha=apresentados.find(x=>x.id===form.dataset.editId),novo=salvo.produto;
       if(linha&&novo&&linha.ean===novo.ean&&(linha.codigo_interno||'')===(novo.codigo_interno||'')){Object.assign(linha,novo);render(apresentados);}else await search();
     }catch(err){$('#product-modal-error').textContent=err.message;$('#product-modal-error').hidden=false;}
     finally{btn.disabled=false;}
   };
   dialog.showModal();
 }
 $('#add-product').onclick=()=>abrirProduto();
}
  return produtos(...args);
}
