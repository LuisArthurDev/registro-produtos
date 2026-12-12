/* Tela "lancamentos" — separada de app.js na V93, com o código da tela INALTERADO.
 * As dependências chegam do app.js por parâmetro (mesmo padrão de organizacao-secoes.js e visualizacao.js).
 * Lista gerada por análise de escopo: só constantes e funções do app.js, nunca variáveis mutáveis. */
export function telaLancamentos(ctx, ...args) {
  const { $, abrirScannerEAN, chaveMapaDestino, chaveRascunho, chaveTipoCodigo, chaveUltimos, confirmDialog, dataBR, dtBR, H, header, IS_LAUNCH_PAGE, isAdmin, isGerente, logout, mascararValidade, newId, nowBrISO, PENDING_KEY, prepararAudio, request, special, staffList, state, submitLaunch, toast, validadeParaISO } = ctx;
async function lancamentos(emModal=false){
 const saved=state.pending;
 const notice=saved?`<div class="notice warn">Existe uma solicitação ainda não confirmada neste dispositivo (EAN ${H(saved.ean)}). Use <strong>Retomar tentativa</strong> antes de criar outra.</div>`:'';
 const standaloneActions=IS_LAUNCH_PAGE?`<a class="btn-outline" href="/visualizacao.html">◫ Visualizar meu mapa</a>${(isAdmin()||isGerente())?(isGerente()?'<a class="btn-outline" href="/#conf-transferencia">← Painel</a>':'<a class="btn-outline" href="/#dashboard">← Painel</a>'):''}<button type="button" class="link-sair" id="launch-logout-standalone" data-no-action-icon>Sair da conta</button>`:'';
 const specialOptions=special.map(m=>`<option value="${H(m)}">${H(m)}</option>`).join('');
 // Os administradores podem registrar diretamente nos mapas de funcionários ativos.
 // Gerentes mantêm apenas as abas especiais, respeitando suas permissões.
 let employeeOptions='';
 if(isAdmin()){
   const funcionarios=await staffList();
   employeeOptions=funcionarios.filter(u=>u.perfil==='funcionario'&&u.ativo===true&&!u.excluido_em)
     .map(u=>`<option value="${H(u.nome)}">${H(u.nome)}</option>`).join('');
 }
 const adminControls=(isAdmin()||isGerente())?`<label class="full">Tipo de lançamento<select id="launch-kind" name="tipoRegistro"><option value="mapa">Mapa do funcionário ou especial</option>${isAdmin()?'<option value="transferencia">Transferência recebida</option>':''}</select></label><label id="launch-map-destination" class="full">Mapa de destino<select name="mapa" required>${isAdmin()?`<optgroup label="Funcionários ativos">${employeeOptions}</optgroup>`:""}<optgroup label="Abas especiais">${specialOptions}</optgroup></select></label><div id="launch-transfer-fields" class="form-grid full" hidden><label>Loja de origem<input name="loja_origem" inputmode="numeric" pattern="[0-9]{1,12}" maxlength="12" placeholder="Número da loja de origem"></label><label>Romaneio<input name="romaneio" maxlength="100" placeholder="Número do romaneio"></label><p class="footer-hint full">A loja de destino será sempre a loja da sessão (${H(state.user.loja)}).</p></div>`:
   `<div class="notice full"><strong>Mapa de destino:</strong> ${H(state.user.nome)}. O destino é definido automaticamente pelo seu login.</div>`;
 const launchMarkup=header('Novo lançamento','Registre produtos no mapa selecionado; funcionários lançam no próprio mapa, e gerentes nas abas especiais.',standaloneActions)+
 `<div class="split"><div class="card card-pad"><h2>Dados do produto</h2>${notice}
 <form id="form-launch" class="stack"><div class="form-grid">${adminControls}
 <div class="full product-identity" id="product-identity" aria-live="polite"><strong>Produto não consultado</strong><span>Leia ou digite um EAN para identificar o produto.</span></div>
 <label class="full" for="launch-code-mode">Identificar produto por<select id="launch-code-mode" name="codigo_tipo"><option value="ean">EAN (código de barras)</option><option value="interno">Código Interno</option></select></label>
 <div class="ean-field"><label for="launch-ean" id="launch-code-label">EAN (8 a 14 dígitos)</label><div class="ean-input-row"><input id="launch-ean" name="ean" required inputmode="numeric" pattern="[0-9]{8,14}" autocomplete="off" maxlength="14" placeholder="Bipe ou digite o EAN" ${IS_LAUNCH_PAGE?'':'autofocus'}><button class="btn-outline ean-camera-button" type="button" id="scan-ean" aria-label="Ler EAN pela câmera"><span aria-hidden="true">📷</span><span>Ler câmera</span></button></div></div>
 <label>Lote<input name="lote" required maxlength="100" placeholder="Lote da embalagem"></label>
 <label>Validade (DD/MM/AAAA ou MM/AA)<input id="launch-validade" name="validade_digitada" required type="text" inputmode="numeric" autocomplete="off" maxlength="10" placeholder="Ex.: 31/01/2026 ou 01/26"><small>Digite os números em sequência: 31122026 → 31/12/2026. Somente mês e ano usa o último dia do mês.</small></label>
 <label>Quantidade<input name="quantidade" required type="number" min="1" max="999999" step="1" placeholder="Informe a quantidade"></label></div>
 <div class="notice">A gravação registra o mês automaticamente e mantém o identificador da tentativa caso a conexão caia.</div>
 <div class="form-actions"><button class="btn-outline" type="button" id="lookup-product">Consultar EAN</button>${saved?'<button class="btn-outline" type="button" id="retry-launch">Retomar tentativa pendente</button>':''}<button class="primary" type="submit" id="save-launch">Registrar produto</button></div>
 </form><div id="launch-result" aria-live="polite"></div><div id="launch-recent" class="launch-recent" aria-live="polite"></div>${IS_LAUNCH_PAGE&&!isAdmin()&&!isGerente()?'<section class="ciclo-card card card-pad" id="ciclo-card" aria-live="polite"><h3>Mapa do ciclo</h3><p class="ciclo-card-periodo" id="ciclo-card-periodo">Consultando…</p><p class="ciclo-card-status" id="ciclo-card-status"></p><button type="button" class="btn-outline" id="ciclo-sinalizar" data-icon-keep-label aria-label="Sinalizar mapa finalizado" hidden>Sinalizar mapa finalizado</button></section>':''}</div>
 <div class="card card-pad"><h2>Consulta do catálogo</h2><div id="product-preview" class="notice">Digite o EAN e consulte. Você ainda pode registrar o produto se o catálogo estiver temporariamente indisponível.</div><div class="footer-hint">O nome encontrado também aparece sobre o EAN. Códigos são sempre tratados como texto, inclusive os que começam com zero.</div></div></div>`;
 if(emModal){$('#launch-body').innerHTML=launchMarkup;$('#launch-dialog').showModal();}else{$('#content').innerHTML=launchMarkup;}
 const f=$('#form-launch'),ident=$('#product-identity');
 const chaveR=chaveRascunho(state.user),chaveU=chaveUltimos(state.user);
 const recentes=()=>{try{return JSON.parse(sessionStorage.getItem(chaveU)||'[]');}catch{return [];}};
 const desenharRecentes=()=>{
   const alvo=$('#launch-recent');if(!alvo)return;
   const linhas=recentes();
   alvo.innerHTML=linhas.length?`<h3>Últimos lançamentos confirmados nesta sessão <small>(${linhas.length})</small></h3><ol>${linhas.map((r,i)=>`<li><strong>${H(r.ean)}</strong> · lote ${H(r.lote)} · ${H(r.validade)} · ${H(r.quantidade)} un. ${r.id&&i===0&&!isGerente()?'<button class="btn-outline" type="button" data-corrigir-ultimo="1">Corrigir último</button>':''}</li>`).join('')}</ol>`:'';
 };
 desenharRecentes();
 $('#launch-recent')?.addEventListener('click',async e=>{
   if(!e.target.closest('[data-corrigir-ultimo]'))return;
   const registro=recentes()[0];if(!registro?.id)return toast('Lançamento original não identificado; consulte o mapa para editar.',true);
   const dialog=document.createElement('dialog');dialog.className='dialog';dialog.innerHTML=`<form class="dialog-inner" id="corrigir-ultimo-form"><h3>Corrigir último lançamento</h3><p>EAN ${H(registro.ean)} · altera somente este lançamento, sem cadastrar outro.</p><div class="form-grid"><label>Lote<input name="lote" required maxlength="100" value="${H(registro.lote)}"></label><label>Validade<input name="validade" required type="date" value="${H(registro.validade)}"></label><label>Quantidade<input name="quantidade" required type="number" min="0" max="999999" step="1" value="${H(registro.quantidade)}"></label></div><p class="error-note" hidden role="alert"></p><div class="dialog-actions"><button class="btn-outline" type="button" data-cancelar>Cancelar</button><button class="primary" type="submit">Salvar correção</button></div></form>`;
   document.body.append(dialog);const close=()=>{dialog.close();dialog.remove();};
   dialog.querySelector('[data-cancelar]').onclick=close;
   dialog.querySelector('form').onsubmit=async ev=>{
     ev.preventDefault();const f=ev.currentTarget,btn=f.querySelector('[type=submit]'),d=Object.fromEntries(new FormData(f));
     if(d.validade<=nowBrISO()){const alerta=f.querySelector('.error-note');alerta.textContent='Validade precisa ser futura.';alerta.hidden=false;return;}
     btn.disabled=true;
     try{
       await request('/mapas',{method:'PATCH',body:{id:registro.id,lote:d.lote,validade:d.validade,quantidade:Number(d.quantidade)}});
       const lista=recentes();if(lista[0]?.id===registro.id){lista[0]={...registro,...d,quantidade:Number(d.quantidade)};sessionStorage.setItem(chaveU,JSON.stringify(lista));}
       close();desenharRecentes();toast('Último lançamento corrigido sem duplicar o produto.');
     }catch(err){const alerta=f.querySelector('.error-note');alerta.textContent=err.message;alerta.hidden=false;btn.disabled=false;}
   };
   dialog.showModal();
 });
 // V96: o funcionário SINALIZA que terminou o mapa do ciclo; quem finaliza é o conferente,
 // aceitando (ou recusando) o pedido na aba Funcionários do Painel Conferente.
 if(IS_LAUNCH_PAGE&&!isAdmin()&&!isGerente()&&$('#ciclo-card')){
   const periodo=$('#ciclo-card-periodo'),status=$('#ciclo-card-status'),botao=$('#ciclo-sinalizar');
   const atualizarCiclo=async()=>{
     botao.hidden=true;
     try{
       const r=await request('/mapa-ciclo');const eu=r.funcionarios?.[0]||{};
       periodo.textContent=`Ciclo ${dataBR(r.inicio)} a ${dataBR(r.fim)} · ${eu.lancamentos||0} registro(s) no seu mapa.`;
       let texto,classe,podeSinalizar=false;
       if(eu.finalizado_em){texto=`Mapa finalizado: o conferente aceitou em ${dtBR(eu.finalizado_em)}.`;classe='ok';}
       else if(eu.pedido_situacao==='pendente'){texto=`Você sinalizou em ${dtBR(eu.pedido_em)}. Aguardando o conferente aceitar.`;classe='aguardando';}
       else if(eu.pedido_situacao==='recusado'){texto=`O conferente pediu revisão${eu.pedido_respondido_em?' em '+dtBR(eu.pedido_respondido_em):''}. Confira o mapa e sinalize de novo.`;classe='revisao';podeSinalizar=true;}
       else{texto='Quando terminar os lançamentos do seu mapa neste ciclo, avise o conferente.';classe='';podeSinalizar=true;}
       status.textContent=texto;status.dataset.situacao=classe;
       botao.hidden=!podeSinalizar;botao.disabled=false;
     }catch(err){periodo.textContent='Mapa do ciclo indisponível: '+err.message;status.textContent='';}
   };
   botao.onclick=async()=>{
     if(!await confirmDialog('Sinalizar mapa finalizado','Confirma que terminou os lançamentos do seu mapa neste ciclo? O conferente vai conferir e aceitar.'))return;
     botao.disabled=true;
     try{await request('/mapa-ciclo/sinalizar',{method:'POST',body:{confirmar:true}});toast('Pronto! O conferente foi avisado de que seu mapa está finalizado.');await atualizarCiclo();}
     catch(err){toast(err.message,true);botao.disabled=false;}
   };
   void atualizarCiclo();
 }
 let timerRascunho=null;
 function salvarRascunho(){
   clearTimeout(timerRascunho);
   timerRascunho=setTimeout(()=>{if(!f.isConnected||state.pending)return;
     const valores={ean:f.elements.ean.value,lote:f.elements.lote.value,validade:f.elements.validade_digitada.value,quantidade:f.elements.quantidade.value,
       mapa:f.elements.mapa?.value||'',codigo_tipo:IS_LAUNCH_PAGE?'ean':f.elements.codigo_tipo.value,gravadoEm:Date.now()};
     try{sessionStorage.setItem(chaveR,JSON.stringify(valores));}catch{}
   },300);
 }
 f.addEventListener('input',salvarRascunho);
 f.addEventListener('change',salvarRascunho);
 if(!state.pending){
   try{const r=JSON.parse(sessionStorage.getItem(chaveR)||'null');
     if(r&&Date.now()-r.gravadoEm<8*60*60*1000&&[r.ean,r.lote,r.validade,r.quantidade].some(Boolean)){
       for(const campo of ['ean','lote','quantidade'])if(f.elements[campo])f.elements[campo].value=r[campo]||'';
       f.elements.validade_digitada.value=r.validade||'';
       if(r.mapa&&f.elements.mapa&&[...f.elements.mapa.options].some(x=>x.value===r.mapa))f.elements.mapa.value=r.mapa;
       if(!IS_LAUNCH_PAGE&&['ean','interno'].includes(r.codigo_tipo))f.elements.codigo_tipo.value=r.codigo_tipo;
       const info=document.createElement('div');info.className='notice warn';info.id='launch-draft-recovered';info.innerHTML='Rascunho desta sessão recuperado. Confira os campos antes de registrar. <button type="button" class="btn-outline" id="launch-draft-discard">Descartar rascunho</button>';
       f.prepend(info);
       info.querySelector('button').onclick=()=>{sessionStorage.removeItem(chaveR);for(const nome of ['ean','lote','validade_digitada','quantidade'])if(f.elements[nome])f.elements[nome].value='';info.remove();f.elements.ean.focus();};
     }
   }catch{}
 }

 if((isAdmin()||isGerente())&&f.elements.mapa){
   const key=chaveMapaDestino(state.user);
   const guardado=localStorage.getItem(key);
   if([...f.elements.mapa.options].some(o=>o.value===guardado))f.elements.mapa.value=guardado;
   f.elements.mapa.addEventListener('change',()=>{
     if(f.elements.mapa.value)localStorage.setItem(key,f.elements.mapa.value);
   });
 }
 if(IS_LAUNCH_PAGE){const exit=$('#launch-logout-standalone');if(exit)exit.onclick=()=>logout();}
 if(!IS_LAUNCH_PAGE||window.matchMedia('(min-width:768px)').matches)f.elements.ean.focus();
 const mode=f.elements.tipoRegistro;
 if(mode){mode.onchange=()=>{
   const transfer=mode.value==='transferencia';
   $('#launch-transfer-fields').hidden=!transfer;
   $('#launch-map-destination').hidden=transfer;
   f.elements.mapa.required=!transfer;
   f.elements.loja_origem.required=transfer;
   f.elements.romaneio.required=transfer;
   $('#save-launch').textContent=transfer?'Registrar transferência':'Registrar produto';
 };}
 const codigoTipo=f.elements.codigo_tipo, codigoEntrada=f.elements.ean;
 let produtoConsultado=null, codigoConsultado='',consultaId=0,consultaTimer=null;
 const invalidarConsulta=()=>{consultaId++;clearTimeout(consultaTimer);produtoConsultado=null;codigoConsultado='';};
 function atualizarTipoCodigo(){
   const interno=codigoTipo.value==='interno';
   $('#launch-code-label').textContent=interno?'Código Interno':'EAN (8 a 14 dígitos)';
   codigoEntrada.pattern=interno?'[0-9]{1,20}':'[0-9]{8,14}';
   codigoEntrada.maxLength=interno?20:14;
   codigoEntrada.placeholder=interno?'Digite o Código Interno':'Bipe ou digite o EAN';
   $('#scan-ean').hidden=interno;
   ident.innerHTML='<strong>Produto não consultado</strong><span>'+ (interno?'Consulte o Código Interno para identificar o produto.':'Consulte o EAN para confirmar a descrição.')+'</span>';
   $('#product-preview').textContent='Digite o código e consulte o catálogo.';
 }
 // A escolha do identificador persiste por usuário e loja, inclusive ao reabrir o modal.
 const chaveCodigo=chaveTipoCodigo(state.user);
 const codigoSalvo=localStorage.getItem(chaveCodigo);
 if(IS_LAUNCH_PAGE){codigoTipo.value='ean';codigoTipo.closest('label').hidden=true;}
 else if(codigoSalvo==='ean'||codigoSalvo==='interno')codigoTipo.value=codigoSalvo;
 codigoTipo.onchange=()=>{
   if(IS_LAUNCH_PAGE)codigoTipo.value='ean';
   else localStorage.setItem(chaveCodigo,codigoTipo.value);
   invalidarConsulta();codigoEntrada.value='';atualizarTipoCodigo();codigoEntrada.focus();
 };
 atualizarTipoCodigo();
 async function localizarProduto(){
   const codigo=codigoEntrada.value.trim(),interno=codigoTipo.value==='interno';
   if(!new RegExp(interno?'^[0-9]{1,20}$':'^[0-9]{8,14}$').test(codigo))throw new Error(interno?'Informe um Código Interno numérico válido.':'Informe um EAN de 8 a 14 dígitos.');
   const d=await request('/produtos?q='+encodeURIComponent(codigo)+'&limite=20');
   const produto=(d.produtos||[]).find(p=>String(interno?p.codigo_interno:p.ean||'').replace(/^0+(?=\d)/,'')===codigo.replace(/^0+(?=\d)/,''));
   if(!produto)throw new Error((interno?'Código Interno':'EAN')+' não encontrado no catálogo.');
   if(!/^\d{8,14}$/.test(String(produto.ean||'')))throw new Error('Produto sem EAN válido no catálogo. Corrija o cadastro antes de lançar.');
   return produto;
 }
 const validade=f.elements.validade_digitada;
 validade.oninput=()=>{validade.removeAttribute('aria-invalid');const pos=validade.selectionStart;const old=validade.value;validade.value=mascararValidade(old);if(document.activeElement===validade&&pos===old.length)validade.setSelectionRange(validade.value.length,validade.value.length);};
 async function consultarCatalogo(explicita=false){
   clearTimeout(consultaTimer);
   const codigo=codigoEntrada.value.trim(),tipo=codigoTipo.value;
   const valido=tipo==='interno'?/^\d{1,20}$/.test(codigo):/^\d{8,14}$/.test(codigo);
   if(!valido){if(explicita)toast('Informe um código numérico válido antes de consultar.',true);return;}
   if(produtoConsultado&&codigoConsultado===tipo+':'+codigo)return;
   const id=++consultaId;
   $('#product-preview').textContent='Consultando catálogo…';ident.textContent='Consultando produto…';
   try{
     const produto=await localizarProduto();
     if(id!==consultaId||!f.isConnected||codigoEntrada.value.trim()!==codigo||codigoTipo.value!==tipo)return;
     produtoConsultado=produto;codigoConsultado=tipo+':'+codigo;
     ident.innerHTML=`<strong>${H(produto.descricao||'Sem descrição')}</strong><span>${H(produto.secao||'Seção não informada')} · Código interno: ${H(produto.codigo_interno||'—')} · EAN: ${H(produto.ean)}</span>`;
     $('#product-preview').innerHTML=`<strong>${H(produto.descricao||'Sem descrição')}</strong><div class="detail-meta" style="margin-top:12px"><div><small>Código interno</small><strong>${H(produto.codigo_interno||'—')}</strong></div><div><small>EAN</small><strong>${H(produto.ean)}</strong></div><div><small>Seção</small><strong>${H(produto.secao||'—')}</strong></div></div>`;
   }catch(error){
     if(id!==consultaId||!f.isConnected||codigoEntrada.value.trim()!==codigo)return;
     produtoConsultado=null;codigoConsultado='';
     ident.innerHTML='<strong>Produto não identificado</strong><span>Confira o código informado.</span>';
     $('#product-preview').textContent=error.message;
     if(explicita)toast(error.message,true);
   }
 }
 codigoEntrada.oninput=()=>{
   invalidarConsulta();
   ident.innerHTML='<strong>Produto não consultado</strong><span>Identificação automática após digitar o código.</span>';
   $('#product-preview').textContent='Digite o código para consultar automaticamente.';
   const valido=codigoTipo.value==='interno'?/^\d{1,20}$/.test(codigoEntrada.value.trim()):/^\d{8,14}$/.test(codigoEntrada.value.trim());
   if(valido)consultaTimer=setTimeout(()=>{void consultarCatalogo();},350);
 };
 f.querySelector('#scan-ean').onclick=()=>{try{abrirScannerEAN({input:codigoEntrada,onDetected:()=>{if(f.isConnected)codigoEntrada.dispatchEvent(new Event('input',{bubbles:true}));}});}catch(e){toast(e.message,true);}};
 $('#lookup-product').onclick=()=>{void consultarCatalogo(true);};
 // Enter percorre o formulário na ordem operacional, sem gravar antes da quantidade.
 const sequencia=[codigoEntrada,f.elements.lote,validade,f.elements.quantidade];
 sequencia.forEach((campo,indice)=>campo.addEventListener('keydown',event=>{
   if(event.key!=='Enter'||event.isComposing)return;
   if(indice<sequencia.length-1){event.preventDefault();sequencia[indice+1].focus();sequencia[indice+1].select?.();}
 }));
 f.onsubmit=async e=>{
   e.preventDefault();prepararAudio();if(state.pending){toast('Conclua ou confira a solicitação pendente antes de criar outra.',true);return;}
   let iso;try{iso=validadeParaISO(f.elements.validade_digitada.value);}catch(err){toast(err.message,true);validade.focus();return;}
   if(iso<=nowBrISO()){toast('Não é permitido lançar produtos que vencem hoje ou já estão vencidos. Informe uma validade futura.',true);validade.focus();validade.setAttribute('aria-invalid','true');return;}
   validade.removeAttribute('aria-invalid');
   // A API grava por EAN; o Código Interno é convertido pelo catálogo antes de criar a tentativa.
   let eanResolvido=codigoEntrada.value.trim(), produtoParaConfirmacao=null;
   if(codigoTipo.value==='interno'){
     try{
       produtoParaConfirmacao=(produtoConsultado&&codigoConsultado===codigoTipo.value+':'+codigoEntrada.value.trim())?produtoConsultado:await localizarProduto();
       eanResolvido=String(produtoParaConfirmacao.ean);
     }catch(error){toast(error.message,true);codigoEntrada.focus();return;}
   }else if(produtoConsultado&&codigoConsultado===codigoTipo.value+':'+codigoEntrada.value.trim()){
     produtoParaConfirmacao=produtoConsultado;
   }
   const transfer=isAdmin()&&mode?.value==='transferencia';
   const x={requestId:newId(),ownerId:state.user.id,tipoRegistro:transfer?'transferencia':'mapa',ean:eanResolvido,lote:f.elements.lote.value.trim(),validade:iso,quantidade:Number(f.elements.quantidade.value)};
   // Informações apenas para a confirmação visual e para retomar a tentativa.
   if(produtoParaConfirmacao?.codigo_interno)x.codigoInternoConfirmacao=String(produtoParaConfirmacao.codigo_interno);
   if(transfer){x.loja_origem=f.elements.loja_origem.value.trim();x.romaneio=f.elements.romaneio.value.trim();}
   else x.mapa=(isAdmin()||isGerente())?f.elements.mapa.value:state.user.nome;
   if(!/^\d{8,14}$/.test(x.ean)||!x.lote||x.quantidade<=0||(transfer&&(!/^\d{1,12}$/.test(x.loja_origem)||!x.romaneio))){toast('Confira os campos do lançamento.',true);return;}
   state.pending=x;localStorage.setItem(PENDING_KEY,JSON.stringify(x));await submitLaunch(x,f);
 };
 if(saved)$('#retry-launch').onclick=()=>{prepararAudio();submitLaunch(saved,f);};
}
  return lancamentos(...args);
}
