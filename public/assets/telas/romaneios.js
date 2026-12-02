/* V100 — Conferência de Romaneio ao vivo (Painel Conferente).
 * O celular registra romaneio, volumes e itens; o programa ponte no PC lança no Procfit
 * ("Conferencia de Rom. Transf (Checkout)"), finaliza com Ctrl+G e o romaneio volta com o selo
 * "Finalizado" ou "Diverg.". A tela se atualiza sozinha a cada 3 s enquanto estiver aberta. */
export const ETIQUETA_F1 = /^L\d{10}$/i;
export const modoDoCodigo = codigo => ETIQUETA_F1.test(String(codigo||'').trim()) ? 'F1' : 'F2';
const SITUACAO = {
 abrindo:['Abrindo no Procfit…','amber'], aberta:['Recebendo itens','green'], finalizando:['Finalizando (Ctrl+G)…','amber'],
 erro:['Parado: conferir no PC','red'], finalizada:['Finalizado','green'], divergencia:['Diverg.','red'], cancelada:['Cancelado','']
};
const ITEM = { pendente:['Enviando…','amber'], lancado:['No Procfit','green'], erro:['Erro','red'], cancelado:['Retirado',''] };

export function telaRomaneios(ctx, ...args) {
 const { $, H, abrirScannerEAN, confirmDialog, dtBR, header, pill, request, state, table, toast } = ctx;
 async function romaneios(){
  if (window.__romaneiosTimer) clearInterval(window.__romaneiosTimer);
  let dados = null, aba = 'finalizada', chaveForm = '', ocupado = false;
  $('#content').innerHTML = header('Conferência de Romaneio','Bipe os itens; o programa do PC lança no Procfit (Rom. Transf. Checkout) e finaliza com Ctrl+G.','<span id="rom-agente"></span>')+
  `<div id="rom-root"><section class="card card-pad" id="rom-ativa"></section>
  <section class="card card-pad"><div class="page-subnav" role="tablist">
   <button class="btn-outline" type="button" data-rom-aba="finalizada" aria-pressed="true">Finalizados</button>
   <button class="btn-outline" type="button" data-rom-aba="divergencia" aria-pressed="false">Com divergência</button>
   <button class="btn-outline" type="button" data-rom-aba="cancelada" aria-pressed="false">Cancelados</button>
   <button class="btn-outline" type="button" data-rom-aba="todos" aria-pressed="false">Todos</button></div>
   <div class="filter-row"><span id="rom-total" class="footer-hint"></span>
    <button id="rom-limpar-cancelados" class="btn-outline" type="button">Limpar cancelados</button>
    <button id="rom-limpar" class="btn-outline danger" type="button">Limpar romaneios feitos</button></div>
   <div id="rom-lista"></div><div id="rom-detalhe"></div></section>
  <details class="card card-pad secondary-card"><summary><strong>Programa do PC</strong> — chave de acesso</summary>
   <p class="footer-hint">O programa ponte roda no computador do Procfit e usa uma chave própria (não usa seu PIN). Gerar uma chave nova desliga a anterior.</p>
   <button id="rom-chave" class="btn-outline" type="button">Gerar chave do programa</button>
   <pre id="rom-chave-out" class="pending-raw" hidden></pre></details></div>`;

  const desenharAgente = () => {
   const a = dados?.agente || {};
   $('#rom-agente').innerHTML = !a.configurado ? pill('Programa do PC: sem chave','') :
    a.online ? pill('Programa do PC: online','green') : pill(`Programa do PC: offline${a.ultimo_contato?' · visto '+dtBR(a.ultimo_contato):''}`,'red');
  };
  const formNova = () => `<h2>Nova conferência</h2><form id="rom-nova" class="form-grid">
   <label>Romaneio<input name="romaneio" inputmode="numeric" pattern="[0-9]{1,20}" maxlength="20" required autocomplete="off"></label>
   <label>Volumes<input name="volumes" type="number" min="1" max="9999" step="1" required></label>
   <div class="form-actions"><button class="primary" type="submit">Iniciar conferência</button></div></form>`;
  const formItem = () => `<form id="rom-item" class="form-grid" autocomplete="off">
   <label>Quantidade<input name="quantidade" type="number" min="1" max="999999" step="1" value="1" required></label>
   <label class="rom-codigo">Código (EAN ou etiqueta L…)<span class="input-with-button"><input name="codigo" inputmode="text" maxlength="20" required placeholder="Bipe aqui"><button type="button" class="btn-outline" id="rom-scan" title="Ler pela câmera">📷</button></span></label>
   <label data-rom-f2>Lote<input name="lote" maxlength="100"></label>
   <p id="rom-produto" class="footer-hint full"></p>
   <div class="form-actions"><button class="primary" type="submit">Adicionar item</button></div></form>`;

  function desenharAtiva(){
   const c = dados?.ativa, box = $('#rom-ativa');
   const chave = c ? `${c.id}:${['abrindo','aberta'].includes(c.situacao)?'form':'sem'}` : 'nova';
   if (chave !== chaveForm){
    chaveForm = chave;
    box.innerHTML = !c ? formNova() : `<div id="rom-cab"></div>${['abrindo','aberta'].includes(c.situacao)?formItem():''}
     <div id="rom-esperado"></div><div id="rom-itens"></div>
     <div class="form-actions"><button id="rom-finalizar" class="primary" type="button">Finalizar no Procfit (Ctrl+G)</button>
     <button id="rom-retomar" class="btn-outline" type="button" hidden>Retomar</button>
     <button id="rom-cancelar" class="btn-outline danger" type="button">Cancelar conferência</button></div>`;
    ligarFormularios();
   }
   if (!c) return;
   const [txt, cor] = SITUACAO[c.situacao] || [c.situacao,''];
   $('#rom-cab').innerHTML = `<h2>Romaneio ${H(c.romaneio)} · ${H(c.volumes)} volume(s) ${pill(txt,cor)}</h2>
    <p class="footer-hint">${c.procfit_conferencia?`Conferência no Procfit: <strong>${H(c.procfit_conferencia)}</strong>`:'Aguardando o programa do PC dar Ctrl+I e preencher o romaneio.'}
    ${dados.agente?.online?'':' <strong>O programa do PC está offline: os itens ficam na fila até ele voltar.</strong>'}</p>
    ${c.situacao==='erro'?`<div class="notice warn"><strong>O programa parou.</strong> ${H(c.mensagem||'')} Resolva no Procfit e toque em Retomar.</div>`:''}`;
   const esperado = Array.isArray(c.esperado) ? c.esperado : [];
   const unidades = (dados.ativa.itens||[]).filter(i=>i.situacao!=='cancelado').reduce((s,i)=>s+Number(i.quantidade||0),0);
   $('#rom-esperado').innerHTML = esperado.length ? `<h3>Romaneio no Procfit ${c.esperado_em?`<small class="footer-hint">(lido ${dtBR(c.esperado_em)})</small>`:''}</h3>`+
    table(['Produto','Descrição','Conferido','Esperado'],esperado.map(e=>`<tr><td>${H(e.produto)}</td><td>${H(e.descricao)}</td><td>${H(e.conf)}</td><td>${H(e.qtde)} ${Number(e.conf)===Number(e.qtde)?pill('OK','green'):pill(Number(e.conf)>Number(e.qtde)?'Sobra':'Falta',Number(e.conf)>Number(e.qtde)?'amber':'red')}</td></tr>`)) : '';
   const itens = c.itens || [];
   $('#rom-itens').innerHTML = `<h3>Itens bipados · ${unidades} unidade(s)</h3>`+table(['#','Código','Produto','Qtd','Lote','Situação','Ações'],
    itens.slice().reverse().map(i=>{const [t,k]=ITEM[i.situacao]||[i.situacao,''];return `<tr><td>${H(i.seq)}</td><td>${H(i.codigo)} <small>${H(i.modo)}</small></td><td>${H(i.descricao||(i.modo==='F1'?'Etiqueta (Procfit preenche)':'Sem cadastro no site'))}</td><td>${H(i.quantidade)}</td><td>${H(i.lote||'—')}</td><td>${pill(t,k)}${i.mensagem&&i.situacao==='erro'?`<br><small>${H(i.mensagem)}</small>`:''}</td><td class="row-actions">${i.situacao==='pendente'?`<button type="button" class="action-link danger-text" data-rom-retirar="${H(i.id)}">Retirar</button>`:''}${i.situacao==='erro'?`<button type="button" class="action-link" data-rom-reenviar="${H(i.id)}">Reenviar</button>`:''}</td></tr>`;}));
   $('#rom-finalizar').hidden = c.situacao !== 'aberta';
   $('#rom-retomar').hidden = c.situacao !== 'erro';
  }

  function desenharLista(){
   const todas = dados?.conferencias || [];
   const lista = aba==='todos' ? todas : todas.filter(c=>c.situacao===aba);
   $('#rom-total').textContent = `${lista.length} romaneio(s) · ${todas.filter(c=>c.situacao==='divergencia').length} com divergência`;
   $('#rom-lista').innerHTML = table(['Romaneio','Volumes','Conferência Procfit','Unidades','Início','Fim','Situação','Itens'],lista.map(c=>{const [t,k]=SITUACAO[c.situacao]||[c.situacao,''];
    return `<tr><td>${H(c.romaneio)}</td><td>${H(c.volumes)}</td><td>${H(c.procfit_conferencia||'—')}</td><td>${H(c.unidades)}</td><td>${dtBR(c.criado_em)}</td><td>${c.finalizado_em?dtBR(c.finalizado_em):'—'}</td><td>${pill(t,k)}</td><td class="row-actions"><button type="button" class="action-link" data-rom-ver="${H(c.id)}">${detalheId===c.id?'Fechar':'Ver itens'}</button></td></tr>`;}));
  }

  // V105: itens de um romaneio da lista (fica aberto embaixo da tabela; a lista se atualiza sem fechar).
  let detalheId = null;
  async function verItens(id){
   const box = $('#rom-detalhe');
   if (detalheId === id){ detalheId = null; box.innerHTML = ''; desenharLista(); return; }
   detalheId = id; desenharLista(); box.innerHTML = '<p class="footer-hint">Carregando itens…</p>';
   try {
    const r = await request(`/romaneios/itens?conferencia_id=${encodeURIComponent(id)}`);
    if (detalheId !== id) return;
    const c = r.conferencia, itens = r.itens || [], [t,k] = SITUACAO[c.situacao]||[c.situacao,''];
    const unidades = itens.filter(i=>i.situacao==='lancado').reduce((s,i)=>s+Number(i.quantidade||0),0);
    box.innerHTML = `<h3>Itens do romaneio ${H(c.romaneio)} ${pill(t,k)} <small class="footer-hint">${itens.length} item(ns) · ${unidades} unidade(s) lançada(s)${c.procfit_conferencia?` · conferência Procfit ${H(c.procfit_conferencia)}`:''}</small></h3>`+
     (itens.length ? table(['#','Código','Produto','Qtd','Lote','Situação','Lançado em'],itens.map(i=>{const [ti,ki]=ITEM[i.situacao]||[i.situacao,''];
      return `<tr><td>${H(i.seq)}</td><td>${H(i.codigo)} <small>${H(i.modo)}</small></td><td>${H(i.descricao||(i.modo==='F1'?'Etiqueta (Procfit preenche)':'Sem cadastro no site'))}</td><td>${H(i.quantidade)}</td><td>${H(i.lote||'—')}</td><td>${pill(ti,ki)}${i.mensagem&&i.situacao==='erro'?`<br><small>${H(i.mensagem)}</small>`:''}</td><td>${i.processado_em?dtBR(i.processado_em):'—'}</td></tr>`;}))
      : '<p class="footer-hint">Nenhum item foi bipado neste romaneio.</p>');
   } catch (e) { if (detalheId === id) box.innerHTML = `<div class="notice warn">${H(e.message)}</div>`; }
  }
  $('#rom-lista').addEventListener('click', e => { const b = e.target.closest('[data-rom-ver]'); if (b) verItens(b.dataset.romVer); });

  async function carregar(){
   if (ocupado) return;
   ocupado = true;
   try { dados = await request('/romaneios'); desenharAgente(); desenharAtiva(); desenharLista(); }
   catch (e) { toast(e.message, true); }
   finally { ocupado = false; }
  }
  const acao = async (rota, body, sucesso) => { try { await request(rota,{method:'POST',body}); if (sucesso) toast(sucesso); } catch (e) { toast(e.message,true); } await carregar(); };

  function ligarFormularios(){
   const nova = document.querySelector('#rom-nova');
   if (nova) nova.onsubmit = async e => { e.preventDefault(); const f=e.currentTarget;
    await acao('/romaneios',{romaneio:f.elements.romaneio.value.trim(),volumes:Number(f.elements.volumes.value)},'Conferência criada. O programa do PC vai abrir no Procfit.'); };
   const item = document.querySelector('#rom-item');
   if (!item) return;
   const codigo = item.elements.codigo, f2 = [...item.querySelectorAll('[data-rom-f2]')];
   const ajustar = () => { const etiqueta = modoDoCodigo(codigo.value)==='F1';
    f2.forEach(l=>{l.hidden=etiqueta;l.querySelector('input').required=!etiqueta;});
    $('#rom-produto').textContent = etiqueta ? 'Etiqueta: o Procfit preenche produto e lote (F1).' : ''; };
   codigo.addEventListener('input', ajustar);
   // Leitor de mão: o ENTER do bipe vai para o lote (EAN) ou envia direto (etiqueta).
   codigo.addEventListener('keydown', e => { if (e.key!=='Enter') return; e.preventDefault(); ajustar();
    if (modoDoCodigo(codigo.value)==='F1') item.requestSubmit(); else item.elements.lote.focus(); });
   $('#rom-scan').onclick = () => { try { abrirScannerEAN({input:codigo,onDetected:()=>{ajustar();item.elements.lote.focus();}}); } catch (e) { toast(e.message,true); } };
   item.onsubmit = async e => { e.preventDefault(); if (!item.reportValidity()) return;
    const etiqueta = modoDoCodigo(codigo.value)==='F1';
    const btn = item.querySelector('[type=submit]'); btn.disabled = true;
    try {
     const r = await request('/romaneios/itens',{method:'POST',body:{conferencia_id:dados.ativa.id,codigo:codigo.value.trim(),quantidade:Number(item.elements.quantidade.value),
      lote:etiqueta?null:item.elements.lote.value.trim()}});
     toast(r.semCadastro?'Item enviado (EAN sem cadastro no site; o Procfit confere).':'Item enviado ao Procfit.');
     item.reset(); ajustar(); item.elements.quantidade.focus(); item.elements.quantidade.select();
    } catch (err) { toast(err.message,true); }
    finally { btn.disabled = false; }
    await carregar();
   };
   ajustar();
  }

  $('#rom-ativa').addEventListener('click', async e => {
   const ret = e.target.closest('[data-rom-retirar]'), ree = e.target.closest('[data-rom-reenviar]'), c = dados?.ativa;
   if (ret){ try { await request('/romaneios/itens',{method:'DELETE',body:{id:ret.dataset.romRetirar}}); toast('Item retirado.'); } catch (err) { toast(err.message,true); } return carregar(); }
   if (ree) return acao('/romaneios/itens/reenviar',{id:ree.dataset.romReenviar},'Item reenviado ao Procfit.');
   // V104: o toque vale em qualquer parte do botão, ele mostra "Enviando…" e o erro fica escrito abaixo dos botões.
   const botao = e.target.closest('#rom-finalizar,#rom-retomar,#rom-cancelar');
   if (!c || !botao || botao.disabled) return;
   const perguntas = {
    'rom-finalizar':['Finalizar no Procfit',`O programa do PC vai ler o Diverg. e gravar (Ctrl+G) o romaneio ${c.romaneio}. Se houver divergência, ele grava do mesmo jeito e o romaneio fica com o selo "Diverg.".`],
    'rom-cancelar':['Cancelar conferência',`Cancelar o romaneio ${c.romaneio} no site? Itens ainda não lançados deixam de ser enviados. O que já está no Procfit continua lá: confira a tela no PC.`]
   };
   if (perguntas[botao.id]){
    const dlg = document.querySelector('#confirm-dialog');
    if (dlg?.open) dlg.close('cancel');            // um aviso antigo aberto impedia o novo de aparecer
    let ok = false;
    try { ok = await confirmDialog(...perguntas[botao.id]); } catch (err) { avisar(`Não consegui abrir a confirmação: ${err.message}`); return; }
    if (!ok) return;
   }
   const [rota, sucesso] = { 'rom-finalizar':['/romaneios/finalizar','Finalização pedida: o programa do PC vai ler o Diverg. e gravar.'],
    'rom-retomar':['/romaneios/retomar','Retomado.'], 'rom-cancelar':['/romaneios/cancelar','Conferência cancelada no site.'] }[botao.id];
   const texto = botao.textContent; botao.disabled = true; botao.textContent = 'Enviando…'; avisar('');
   try { await request(rota,{method:'POST',body:{conferencia_id:c.id}}); toast(sucesso); }
   catch (err) { avisar(err.message); toast(err.message,true); }
   finally { botao.disabled = false; botao.textContent = texto; }
   ocupado = false; await carregar();
  });
  function avisar(msg){
   let el = document.querySelector('#rom-msg');
   if (!el){ el = document.createElement('div'); el.id = 'rom-msg'; el.className = 'notice warn'; document.querySelector('#rom-finalizar')?.parentElement?.after(el); }
   el.textContent = msg; el.hidden = !msg;
  }
  for (const b of document.querySelectorAll('[data-rom-aba]')) b.onclick = () => { aba=b.dataset.romAba;
   document.querySelectorAll('[data-rom-aba]').forEach(x=>x.setAttribute('aria-pressed',String(x===b))); desenharLista(); };
  $('#rom-limpar').onclick = async () => {
   if (!await confirmDialog('Limpar romaneios feitos','Tirar da lista todos os romaneios finalizados, com divergência e cancelados? Os registros ficam guardados no histórico.')) return;
   try { const r = await request('/romaneios/limpar',{method:'POST',body:{}}); toast(`${r.limpos} romaneio(s) retirados da lista.`); } catch (e) { toast(e.message,true); }
   detalheId = null; $('#rom-detalhe').innerHTML = '';
   await carregar();
  };
  $('#rom-limpar-cancelados').onclick = async () => {
   if (!await confirmDialog('Limpar cancelados','Tirar da lista só os romaneios cancelados? Finalizados e com divergência continuam. Os registros ficam guardados no histórico.')) return;
   try { const r = await request('/romaneios/limpar',{method:'POST',body:{situacao:'cancelada'}}); toast(`${r.limpos} romaneio(s) cancelado(s) retirados da lista.`); } catch (e) { toast(e.message,true); }
   detalheId = null; $('#rom-detalhe').innerHTML = '';
   await carregar();
  };
  $('#rom-chave').onclick = async () => {
   if (dados?.agente?.configurado && !await confirmDialog('Gerar chave nova','A chave atual do programa do PC vai parar de funcionar. Continuar?')) return;
   try { const r = await request('/romaneios/agente/chave',{method:'POST',body:{}}); const out=$('#rom-chave-out');
    out.textContent = `${r.chave}\n\n${r.aviso}`; out.hidden = false; } catch (e) { toast(e.message,true); }
   await carregar();
  };

  await carregar();
  window.__romaneiosTimer = setInterval(() => {
   if (!document.querySelector('#rom-root') || state.route !== 'romaneios'){ clearInterval(window.__romaneiosTimer); return; }
   if (!document.hidden) carregar();
  }, 3000);
 }
 return romaneios(...args);
}
