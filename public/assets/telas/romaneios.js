/* Retiradas (V172): importar romaneios com os produtos, bipar (código, lote e validade), finalizar e baixar o TXT.
 * Tudo acontece no site: não há programa no PC. A tela se atualiza sozinha para várias pessoas conferirem juntas. */
import { gerarTxtRomaneio } from '../romaneio-txt.js';

/** Código interno comparável (igual ao servidor): "00078724" e "78724.0" viram "78724". */
export const codigoInterno = v => { const s = String(v ?? '').trim().replace(/\.0+$/, ''); return /^\d{1,20}$/.test(s) ? s.replace(/^0+(?=\d)/, '') : ''; };
const SITUACAO = { finalizada:['Finalizado','green'], divergencia:['Com diferença','amber'], pendente:['Pendente','amber'] };
const ATUALIZAR_MS = 5000;

/** Lista do romaneio × itens bipados: uma linha por produto, com o que está fora da lista no fim. */
export function compararLista(importado, itens){
 const m = new Map();
 for (const x of importado || []){
  const k = codigoInterno(x.codigo_interno), ja = m.get(k);
  if (ja) ja.quantidade += Number(x.quantidade || 0);
  else m.set(k, { codigo:k, descricao:x.descricao || '', validade:x.validade || null, eans:x.eans || [], quantidade:Number(x.quantidade || 0), bipado:0 });
 }
 for (const i of itens || []){
  const k = codigoInterno(i.codigo_interno) || `ean:${i.codigo}`;
  if (!m.has(k)) m.set(k, { codigo:codigoInterno(i.codigo_interno), descricao:i.descricao || '', validade:null, eans:[i.codigo], quantidade:0, bipado:0, fora:true });
  m.get(k).bipado += Number(i.quantidade || 0);
 }
 return [...m.values()];
}

export function telaRomaneios(ctx) {
 const { $, H, abrirScannerEAN, baixarArquivoBinario, confirmDialog, dataBR, dtBR, header, lerArquivoRomaneios, mascararValidade, pill, request, state, table, toast, validadeParaISO } = ctx;
 clearInterval(window.__romaneiosTimer);
 let dados = null, ocupado = false, desenhada = false, chaveForm = null, assinaturaPend = '', assinaturaFeitos = '', mostrarConferidos = false, antesDeFinalizar = null;
 let selId = sessionStorage.getItem('rom-selecionada') || null;
 const paginas = { pend:{ p:0, n:15 }, feitos:{ p:0, n:15 } };

 $('#content').innerHTML = header('Retiradas','Importe os romaneios, bipe os produtos e baixe o TXT.')+
 `<div id="rom-root" class="rom-root">
 <section class="card card-pad rom-card" id="rom-ativa" hidden></section>
 <section class="card card-pad rom-card">
  <div class="rom-head"><div><h2>Importar romaneios</h2>
    <p id="rom-pend-total" class="footer-hint"></p>
    <p class="footer-hint">Planilha .xls ou .ods com os produtos: Código, Descrição, Quantidade e Romaneio (Validade é opcional).</p></div>
   <div class="rom-head-actions"><button id="rom-importar-arquivo" class="primary" type="button">Importar planilha</button>
    <input id="rom-arquivo" type="file" accept=".xls,.ods" hidden>
    <button id="rom-limpar-pendentes" class="btn-outline danger" type="button" data-icon-keep-label>Limpar pendentes</button></div></div>
  <div id="rom-import-previa"></div><div id="rom-pendentes"></div></section>
 <section class="card card-pad rom-card" id="rom-feitos-card" hidden>
  <div class="rom-head"><div><h2>Finalizados</h2><p id="rom-total" class="footer-hint"></p></div>
   <div class="rom-head-actions"><button id="rom-limpar" class="btn-outline danger" type="button" data-icon-keep-label>Limpar finalizados</button></div></div>
  <div id="rom-lista"></div></section></div>`;

 // ------------------------------------------------ fila de envio (V168): a pessoa já bipa o próximo sem esperar o site.
 // Fica guardada no aparelho: sem rede, reenvia sozinha; recusado pelo site ou sem resposta (pode ter entrado),
 // espera Reenviar ou Descartar, para não contar em dobro.
 const chaveFila = id => `rom-fila-${id}`;
 const filaDe = id => { try { const v = JSON.parse(localStorage.getItem(chaveFila(id)) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
 const salvarFila = (id, l) => { try { if (l.length) localStorage.setItem(chaveFila(id), JSON.stringify(l)); else localStorage.removeItem(chaveFila(id)); } catch { /* sem storage */ } };
 const deRede = err => err?.name !== 'AbortError' && (!err?.code || err.code >= 500 || err.code === 429);
 const SEM_RESPOSTA = 'O site não respondeu: pode ter entrado. Confira nos itens bipados antes de reenviar.';
 const envios = new Map();
 function enfileirar(id, item){
  salvarFila(id, [...filaDe(id), { uid:`${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, ...item }]);
  desenharEnvio(); void enviarFila(id);
 }
 function enviarFila(id, uidForcado = null){
  if (envios.has(id)) return envios.get(id);
  const p = enviarFilaAgora(id, uidForcado).finally(() => envios.delete(id));
  envios.set(id, p); return p;
 }
 async function enviarFilaAgora(id, uidForcado){
  // Um envio que estava no ar quando a página fechou: não se sabe se entrou.
  salvarFila(id, filaDe(id).map(i => i.tentando ? { ...i, tentando:false, motivo:SEM_RESPOSTA, auto:false } : i));
  let enviados = 0;
  try {
   for (;;){
    const x = uidForcado ? filaDe(id).find(i => i.uid === uidForcado) : filaDe(id).find(i => !i.motivo || i.auto);
    if (!x) break;
    salvarFila(id, filaDe(id).map(i => i.uid === x.uid ? { ...i, tentando:true } : i));
    try {
     const r = await request('/romaneios/itens',{method:'POST',body:{conferencia_id:id, codigo:x.codigo, quantidade:x.quantidade, lote:x.lote || null, validade:x.validade || null}});
     salvarFila(id, filaDe(id).filter(i => i.uid !== x.uid)); enviados++;
     if (r?.semCadastro) toast(`${x.codigo}: EAN sem cadastro no site.`);
    } catch (err) {
     const auto = deRede(err), motivo = err?.name === 'AbortError' ? SEM_RESPOSTA : String(err?.message || err);
     salvarFila(id, filaDe(id).map(i => i.uid === x.uid ? { ...i, tentando:false, motivo, auto } : i));
     if (!x.motivo || uidForcado){                               // avisa uma vez (não a cada nova tentativa)
      try { navigator.vibrate?.([250, 120, 250]); } catch { /* sem vibração */ }
      toast(`${x.codigo} NÃO entrou: ${motivo}${auto ? ' Fica guardado no aparelho e é reenviado sozinho.' : ''}`, true);
     }
     break;                                                       // mantém a ordem: o próximo só depois deste
    }
    if (uidForcado) break;
   }
  } finally { desenharEnvio(); }
  if (enviados) void carregar();
 }
 function desenharEnvio(){
  const box = $('#rom-envio'), c = selecionada(); if (!box || !c) return;
  const l = filaDe(c.id), problemas = l.filter(i => i.motivo && !i.auto), esperando = l.length - problemas.length;
  box.hidden = !l.length;
  box.innerHTML = (esperando ? `<p class="footer-hint">Enviando ao site: ${esperando} produto(s)…${l.some(i => i.auto) ? ' Sem conexão agora: reenvia sozinho.' : ''}</p>` : '') +
   (problemas.length ? `<div class="notice danger"><strong>Não entraram · ${problemas.length}</strong>
    ${table(['Código','Qtd','Lote','Motivo',''], problemas.map(x => `<tr><td>${H(x.codigo)}</td><td>${H(x.quantidade)}</td><td>${H(x.lote || '—')}</td><td>${H(x.motivo)}</td>
     <td class="row-actions"><button type="button" class="action-link" data-rom-envio-reenviar="${H(x.uid)}">Reenviar</button>
      <button type="button" class="action-link danger-text" data-rom-envio-descartar="${H(x.uid)}">Descartar</button></td></tr>`))}</div>` : '');
 }

 // ------------------------------------------------ conferência aberta
 /** A escolhida; senão, a mais nova desta pessoa. As dos outros aparecem só nos botões de cima. */
 function selecionada(){
  const l = dados?.andamento || [];
  if (!l.some(c => c.id === selId)) selId = l.filter(c => c.minha).at(-1)?.id || null;
  if (selId) sessionStorage.setItem('rom-selecionada', selId); else sessionStorage.removeItem('rom-selecionada');
  return l.find(c => c.id === selId) || null;
 }
 const formItem = `<form id="rom-item" class="rom-form rom-form-item" autocomplete="off">
  <label class="rom-field rom-qtd">Qtd<input name="qtd" type="number" inputmode="numeric" min="1" max="9999" step="1" value="1" title="Quantas unidades cada bipe soma (volta para 1 depois do bipe)"></label>
  <label class="rom-field rom-codigo">EAN ou código interno<span class="input-with-button"><input name="codigo" inputmode="numeric" maxlength="20" placeholder="Bipe aqui"><button type="button" class="btn-outline" id="rom-scan" title="Ler pela câmera" aria-label="Ler pela câmera">📷</button></span></label>
  <label class="rom-field rom-lote">Lote<input name="lote" maxlength="100" autocomplete="off"></label>
  <label class="rom-field rom-validade">Validade<input name="validade" inputmode="numeric" maxlength="10" autocomplete="off" placeholder="MM/AAAA ou DD/MM/AAAA"></label>
  <button class="primary rom-submit" type="submit" id="rom-lancar" disabled>Lançar produto</button>
  <div id="rom-montagem" class="rom-full" hidden></div>
  <div id="rom-envio" class="rom-full" hidden></div></form>`;

 function desenharAtiva(){
  const c = selecionada(), todas = dados?.andamento || [], box = $('#rom-ativa');
  box.hidden = !todas.length;
  const chave = c ? c.id : todas.length ? 'escolher' : '';
  if (chave !== chaveForm){                                       // não recria o formulário a cada atualização (apagaria o digitado)
   chaveForm = chave; antesDeFinalizar = null;
   box.innerHTML = `<div id="rom-trocar"></div>` + (c ? `<div id="rom-cab"></div>${formItem}<div id="rom-importado"></div><div id="rom-itens"></div>
    <div class="rom-acoes"><button id="rom-finalizar" class="primary" type="button" data-icon-keep-label>Finalizar romaneio</button>
    <button id="rom-cancelar" class="btn-outline danger" type="button" data-icon-keep-label>Cancelar conferência</button></div>
    <div id="rom-msg" class="notice warn" role="alert" hidden></div>` : '');
   if (c) ligarFormulario();
  }
  $('#rom-trocar').innerHTML = todas.length > 1 || (todas.length && !c) ? `<p class="footer-hint">Romaneios em conferência</p><div class="page-subnav rom-tabs rom-trocar">${todas.map(x =>
   `<button type="button" class="btn-outline" data-rom-sel-conf="${H(x.id)}" aria-pressed="${x.id === c?.id}">${H(x.romaneio)}${x.minha ? '' : x.criado_por_nome ? ` · ${H(x.criado_por_nome)}` : ''}</button>`).join('')}</div>` : '';
  if (!c) return;
  const unidades = c.itens.reduce((s, i) => s + Number(i.quantidade || 0), 0);
  $('#rom-cab').innerHTML = `<h2><span>Romaneio <strong>${H(c.romaneio)}</strong></span> ${pill('Em conferência','green')}</h2>`;
  $('#rom-importado').innerHTML = c.importado?.length ? tabelaImportado(c.importado, c.itens, true) : '';
  $('#rom-itens').innerHTML = `<h3>Itens bipados · ${unidades} unidade(s)</h3>` + tabelaItens(c.itens, true);
  desenharEnvio();
 }

 function tabelaItens(itens, editavel = false){
  if (!itens.length) return '<p class="footer-hint">Nenhum item bipado ainda.</p>';
  return table(['EAN/Produto','Descrição','Lote','Validade','Qtd', ...(editavel ? ['Ações'] : [])], itens.slice().reverse().map(i =>
   `<tr><td>${H(i.codigo)}</td><td>${H(i.descricao || 'Sem cadastro no site')}</td><td>${H(i.lote || '—')}</td><td>${dataBR(i.validade)}</td><td>${H(i.quantidade)}</td>${
    editavel ? `<td class="row-actions"><button type="button" class="action-link danger-text" data-rom-retirar="${H(i.id)}">Excluir</button></td>` : ''}</tr>`));
 }
 function tabelaImportado(importado, itens, ocultavel = false){
  const linhas = compararLista(importado, itens), temValidade = importado.some(x => x.validade);
  const total = linhas.reduce((s, x) => s + x.quantidade, 0), feito = linhas.reduce((s, x) => s + Math.min(x.bipado, x.quantidade), 0);
  const certos = linhas.filter(x => x.bipado === x.quantidade).length;
  const visiveis = ocultavel && !mostrarConferidos ? linhas.filter(x => x.bipado !== x.quantidade) : linhas;
  const botao = ocultavel && certos ? ` <button type="button" class="btn-outline rom-conferidos" data-rom-conferidos data-icon-keep-label>${mostrarConferidos ? 'Ocultar conferidos' : `Mostrar conferidos (${certos})`}</button>` : '';
  return `<h3>Produtos do romaneio · ${feito} de ${total} unidade(s) conferida(s)${botao}</h3>` +
   (!visiveis.length ? '<div class="notice">Todos os produtos da lista já foram bipados. ✔</div>' :
   table(['Cód. interno','EAN','Descrição', ...(temValidade ? ['Validade'] : []), 'Conferido'], visiveis.map(x => {
    const cor = x.bipado === x.quantidade ? 'green' : x.bipado > x.quantidade ? 'amber' : 'red';
    const nota = x.fora ? pill('Fora da lista','amber') : x.bipado > x.quantidade ? pill(`Sobra ${x.bipado - x.quantidade}`,'amber') : '';
    return `<tr><td>${H(x.codigo || '—')}</td><td>${x.eans.length ? x.eans.map(e => `<span class="rom-ean">${H(e)}</span>`).join('<br>') : '<small class="footer-hint">Não cadastrado no site</small>'}</td>
     <td>${H(x.descricao || '—')}</td>${temValidade ? `<td>${dataBR(x.validade)}</td>` : ''}<td><span class="rom-cont rom-cont-${cor}">${H(x.bipado)}/${H(x.quantidade)}</span> ${nota}</td></tr>`; })));
 }

 function ligarFormulario(){
  const f = $('#rom-item'), { codigo, qtd, lote, validade } = f.elements;
  const atual = { codigo:'', n:0, info:null };                   // V141: bipes do mesmo produto ainda não lançados
  const enter = (campo, ir) => campo.addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); ir(); } });
  const qtdBipe = () => { const q = Math.round(Number(qtd.value)); return Number.isFinite(q) && q >= 1 ? Math.min(q, 9999) : 1; };
  function desenhar(){
   $('#rom-lancar').disabled = !atual.n;
   const box = $('#rom-montagem'); box.hidden = !atual.n;
   box.innerHTML = !atual.n ? '' : `<div class="notice${atual.info?.aviso ? ' warn' : ''}"><strong>${H(atual.codigo)}</strong> · ${H(atual.info?.texto || 'consultando…')} · <strong>${atual.n} unidade(s)</strong>
     <button type="button" class="action-link danger-text" data-rom-limpar-bipes>Limpar</button>
     <br><small class="footer-hint">Bipe de novo para somar. Informe o lote e a validade e lance. Bipar outro produto lança este sozinho.</small></div>`;
  }
  function limpar(){ atual.codigo = ''; atual.n = 0; atual.info = null; lote.value = ''; validade.value = ''; desenhar(); }
  /** Manda o produto montado para a fila de envio. false = validade digitada errada (nada foi lançado). */
  function lancar(){
   const c = selecionada(); if (!atual.n || !c) return true;
   let iso = null;
   if (validade.value.trim()){ try { iso = validadeParaISO(validade.value); } catch (err) { toast(err.message, true); validade.focus(); return false; } }
   const l = lote.value.trim();
   if (/["\t]/.test(l)){ toast('O lote não pode ter aspas.', true); lote.focus(); return false; }
   enfileirar(c.id, { codigo:atual.codigo, quantidade:atual.n, lote:l, validade:iso });
   toast(`Lançado: ${atual.codigo} · ${atual.n} un.${l ? ` · lote ${l}` : ''}`);
   limpar(); return true;
  }
  antesDeFinalizar = lancar;
  async function descrever(cod){
   const r = await request(`/romaneios/produto?codigo=${encodeURIComponent(cod)}&conferencia_id=${encodeURIComponent(selecionada()?.id || '')}`);
   return { texto:`${r.descricao || 'Sem cadastro no site'}${r.na_lista === false ? ' — não está na lista deste romaneio' : ''}`, aviso:r.na_lista === false || !r.cadastrado, validade:r.validade };
  }
  function bipar(raw){
   const cod = String(raw || '').trim(); codigo.value = '';
   if (!cod) return false;
   if (!/^\d{1,14}$/.test(cod)){ toast('Código inválido: bipe o EAN ou digite o código interno.', true); return false; }
   if (atual.n && cod !== atual.codigo && !lancar()) return false;
   const q = qtdBipe(); qtd.value = '1';
   if (!atual.n){
    atual.codigo = cod; atual.info = null;
    descrever(cod).then(info => { if (atual.codigo !== cod) return;
     atual.info = info; if (info.validade && !validade.value) validade.value = dataBR(info.validade); desenhar(); })   // sugere a validade da planilha
     .catch(err => { if (atual.codigo === cod){ atual.info = { texto:err.message, aviso:true }; desenhar(); } });
   }
   atual.n += q; desenhar(); return true;
  }
  enter(qtd, () => codigo.focus()); qtd.addEventListener('focus', () => qtd.select());
  enter(codigo, () => bipar(codigo.value));
  enter(lote, () => validade.focus());
  enter(validade, () => { if (lancar()) codigo.focus(); });
  validade.addEventListener('input', () => { validade.value = mascararValidade(validade.value); });
  $('#rom-scan').onclick = () => { try { abrirScannerEAN({ input:codigo, onDetected:ean => { if (bipar(ean)) setTimeout(() => lote.focus(), 150); } }); } catch (e) { toast(e.message, true); } };
  f.addEventListener('click', async e => {
   if (e.target.closest('[data-rom-limpar-bipes]')){ limpar(); codigo.focus(); return; }
   const c = selecionada(), re = e.target.closest('[data-rom-envio-reenviar]'), de = e.target.closest('[data-rom-envio-descartar]');
   if (re){ re.disabled = true; await enviarFila(c.id, re.dataset.romEnvioReenviar); }
   if (de && await confirmDialog('Descartar bipe','Este produto não entra no romaneio. Se ele já aparece nos itens bipados, descarte; senão, reenvie. Descartar?')){
    salvarFila(c.id, filaDe(c.id).filter(i => i.uid !== de.dataset.romEnvioDescartar)); desenharEnvio(); }
  });
  f.onsubmit = e => { e.preventDefault();
   if (codigo.value.trim() && !bipar(codigo.value)) return;       // digitou e tocou em Lançar sem Enter
   if (!atual.n) return toast('Bipe o produto antes de lançar.', true);
   if (lancar() && !window.matchMedia?.('(pointer: coarse)').matches) codigo.focus();   // no celular não abre o teclado
  };
 }

 const avisar = msg => { const el = $('#rom-msg'); if (el){ el.textContent = msg; el.hidden = !msg; } };
 async function finalizar(c, botao){
  if (antesDeFinalizar && !antesDeFinalizar()) return;
  botao.disabled = true; avisar('');
  try {
   await enviarFila(c.id); await enviarFila(c.id);               // o 2º pega o que entrou durante o 1º
   if (filaDe(c.id).length) throw new Error('Há produto que ainda não chegou ao site. Reenvie ou descarte antes de finalizar.');
   const { itens, conferencia } = await request(`/romaneios/itens?conferencia_id=${encodeURIComponent(c.id)}`);
   const difs = conferencia.importado?.length ? compararLista(conferencia.importado, itens).filter(x => x.bipado !== x.quantidade).length : 0;
   const txt = gerarTxtRomaneio(c.romaneio, itens);
   const avisos = [difs && `${difs} produto(s) com quantidade diferente da lista`, txt.semLote && `${txt.semLote} linha(s) sem lote`, txt.semValidade && `${txt.semValidade} linha(s) sem validade`].filter(Boolean);
   if (!await confirmDialog('Finalizar romaneio', `Finalizar o romaneio ${c.romaneio} e baixar o TXT?${avisos.length ? ` Atenção: ${avisos.join('; ')}.` : ''}`)) return;
   const r = await request('/romaneios/finalizar',{method:'POST',body:{conferencia_id:c.id}});
   selId = null; chaveForm = null;
   baixarTxt(c.romaneio, r.itens);
   // V185: a finalização abate o mapa de validade (EAN + lote + validade).
   if (r.mapa?.erro) toast(`TXT gerado, mas a baixa no mapa falhou: ${r.mapa.erro}`, true);
   else if (r.mapa && (r.mapa.unidades || r.mapa.retirados)) toast(`Mapa atualizado: ${r.mapa.unidades} unidade(s) abatida(s), ${r.mapa.retirados} linha(s) retirada(s).`);
  } catch (err) { avisar(err.message); toast(err.message, true); }
  finally { botao.disabled = false; }
  await carregar();
 }
 function baixarTxt(romaneio, itens){
  const txt = gerarTxtRomaneio(romaneio, itens);
  if (!txt.bytes) return toast(`O romaneio ${romaneio} não tem itens para o TXT.`, true);
  baixarArquivoBinario(txt.bytes, txt.nome);
  toast(`TXT do romaneio ${romaneio}: ${txt.total} linha(s).${txt.fora.length ? ` ${txt.fora.length} item(ns) ficaram de fora (sem código ou com caractere não aceito no lote).` : ''}`, !!txt.fora.length);
 }

 $('#rom-ativa').addEventListener('click', async e => {
  const c = selecionada(), sel = e.target.closest('[data-rom-sel-conf]'), ret = e.target.closest('[data-rom-retirar]');
  if (sel){
   if (sel.dataset.romSelConf === c?.id || (antesDeFinalizar && !antesDeFinalizar())) return;   // lança o que estava sendo bipado
   selId = sel.dataset.romSelConf; return desenharAtiva();
  }
  if (e.target.closest('[data-rom-conferidos]')){ mostrarConferidos = !mostrarConferidos; return desenharAtiva(); }
  if (ret){
   ret.disabled = true;
   try { await request('/romaneios/itens',{method:'DELETE',body:{id:ret.dataset.romRetirar}}); toast('Item excluído.'); } catch (err) { toast(err.message, true); }
   return carregar();
  }
  const fim = e.target.closest('#rom-finalizar'), can = e.target.closest('#rom-cancelar');
  if (fim && c && !fim.disabled) return finalizar(c, fim);
  if (can && c && await confirmDialog('Cancelar conferência', `Cancelar a conferência do romaneio ${c.romaneio}? Os itens bipados são descartados e ele volta para os pendentes.`)){
   try { await request('/romaneios/cancelar',{method:'POST',body:{conferencia_id:c.id}}); salvarFila(c.id, []); selId = null; toast('Conferência cancelada: o romaneio voltou para os pendentes.'); }
   catch (err) { toast(err.message, true); }
   await carregar();
  }
 });

 // ------------------------------------------------ listas (paginação própria: não volta à página 1 na atualização)
 function paginar(lista, chave){
  const pg = paginas[chave], total = Math.max(1, Math.ceil(lista.length / pg.n));
  pg.p = Math.max(0, Math.min(pg.p, total - 1));
  const pager = lista.length <= 15 ? '' : `<div class="pager pager-auto rom-pager" data-rom-pag="${chave}">
   <label>Itens por página <select data-rom-pag-n aria-label="Itens por página">${[15,25,50].map(v => `<option${v === pg.n ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
   <button type="button" class="btn-outline" data-rom-pag-ir="-1"${pg.p === 0 ? ' disabled' : ''}>Anterior</button>
   <span class="page-info">Página ${pg.p + 1} de ${total} · ${lista.length} registro(s)</span>
   <button type="button" class="btn-outline" data-rom-pag-ir="1"${pg.p >= total - 1 ? ' disabled' : ''}>Próxima</button></div>`;
  return { itens:lista.slice(pg.p * pg.n, (pg.p + 1) * pg.n), pager };
 }
 $('#rom-root').addEventListener('click', e => {
  const b = e.target.closest('[data-rom-pag-ir]'); if (!b || b.disabled) return;
  paginas[b.closest('[data-rom-pag]').dataset.romPag].p += Number(b.dataset.romPagIr); desenharPendentes(); desenharFeitos();
 });
 $('#rom-root').addEventListener('change', e => {
  const s = e.target.closest('[data-rom-pag-n]'); if (!s) return;
  paginas[s.closest('[data-rom-pag]').dataset.romPag] = { p:0, n:Number(s.value) }; desenharPendentes(); desenharFeitos();
 });
 function desenharPendentes(){
  const pend = dados?.pendentes || [], assinatura = JSON.stringify([pend, paginas.pend]);
  if (assinatura === assinaturaPend) return;
  assinaturaPend = assinatura;
  $('#rom-limpar-pendentes').hidden = !pend.length;
  $('#rom-pend-total').textContent = `${pend.length} romaneio(s) pendente(s) · ${pend.reduce((s, p) => s + p.importado_unidades, 0)} unidade(s)`;
  const { itens, pager } = paginar(pend, 'pend');
  $('#rom-pendentes').innerHTML = !pend.length ? '<div class="rom-vazio">Nenhum romaneio pendente. Toque em <strong>Importar planilha</strong> para trazer a lista.</div>' :
   table(['Romaneio','Produtos','Unidades','Importado em','Ações'], itens.map(p => `<tr class="${p.com_validade ? 'rom-tem-val' : ''}">
    <td><strong>${H(p.romaneio)}</strong>${p.com_validade ? `<br><span class="pill amber rom-val">Validade ${dataBR(p.validade_mais_proxima)}</span>` : ''}</td>
    <td>${p.importado_itens || '<small class="danger-text">Sem produtos: importe a planilha com os produtos</small>'}</td><td>${p.importado_itens ? H(p.importado_unidades) : '—'}</td>
    <td>${dtBR(p.importado_em)}</td>
    <td class="row-actions">${p.importado_itens ? `<button type="button" class="primary" data-rom-abrir="${H(p.id)}">Conferir</button>
     <button type="button" class="action-link" data-rom-ver="${H(p.id)}">Ver itens</button>` : ''}
     <button type="button" class="action-link danger-text" data-rom-pend-cancelar="${H(p.id)}" data-romaneio="${H(p.romaneio)}">Excluir</button></td></tr>`)) + pager;
 }
 function desenharFeitos(){
  const l = dados?.feitos || [], assinatura = JSON.stringify([l, paginas.feitos]);
  if (assinatura === assinaturaFeitos) return;
  assinaturaFeitos = assinatura;
  $('#rom-feitos-card').hidden = !l.length;
  $('#rom-total').textContent = `${l.length} romaneio(s) · ${l.filter(c => c.situacao === 'divergencia').length} com diferença`;
  const { itens, pager } = paginar(l, 'feitos');
  $('#rom-lista').innerHTML = table(['Romaneio','Unidades','Finalizado em','Situação','Ações'], itens.map(c => { const [t, k] = SITUACAO[c.situacao];
   return `<tr><td><strong>${H(c.romaneio)}</strong></td><td>${H(c.unidades)}${c.importado_unidades ? ` de ${H(c.importado_unidades)}` : ''}</td><td>${dtBR(c.finalizado_em)}</td><td>${pill(t, k)}</td>
    <td class="row-actions"><button type="button" class="primary" data-rom-txt="${H(c.id)}">Baixar TXT</button>
     <button type="button" class="action-link" data-rom-ver="${H(c.id)}">Ver itens</button>
     <button type="button" class="action-link" data-rom-reabrir="${H(c.id)}" data-romaneio="${H(c.romaneio)}">Reabrir</button></td></tr>`; })) + pager;
 }

 async function verItens(id){
  let d = document.querySelector('#rom-itens-dialog');
  if (!d){
   d = document.createElement('dialog'); d.id = 'rom-itens-dialog'; d.className = 'dialog dialog-wide rom-modal'; d.setAttribute('aria-labelledby', 'rom-modal-titulo');
   d.innerHTML = `<div class="modal-head"><strong id="rom-modal-titulo"></strong><div class="modal-actions">
    <button type="button" class="icon-button" data-no-action-icon data-rom-modal-fechar aria-label="Fechar" title="Fechar"><span aria-hidden="true">×</span></button></div></div><div class="rom-modal-corpo"></div>`;
   document.body.append(d);
   d.querySelector('[data-rom-modal-fechar]').onclick = () => d.close();
   d.addEventListener('click', e => { if (e.target === d) d.close(); });
  }
  const titulo = d.querySelector('#rom-modal-titulo'), corpo = d.querySelector('.rom-modal-corpo');
  titulo.textContent = 'Itens do romaneio'; corpo.innerHTML = '<p class="footer-hint">Carregando itens…</p>'; d.dataset.id = id;
  if (!d.open) d.showModal();
  try {
   const { conferencia:c, itens } = await request(`/romaneios/itens?conferencia_id=${encodeURIComponent(id)}`);
   if (d.dataset.id !== id) return;
   titulo.innerHTML = `Itens do romaneio ${H(c.romaneio)} ${pill(...(SITUACAO[c.situacao] || [c.situacao, '']))}`;
   corpo.innerHTML = (c.importado?.length ? tabelaImportado(c.importado, itens) : '') + (c.situacao === 'pendente' ? '' : '<h3>Itens bipados</h3>' + tabelaItens(itens));
  } catch (err) { corpo.innerHTML = `<div class="notice warn">${H(err.message)}</div>`; }
 }
 $('#rom-pendentes').addEventListener('click', async e => {
  const ver = e.target.closest('[data-rom-ver]'), abrir = e.target.closest('[data-rom-abrir]'), can = e.target.closest('[data-rom-pend-cancelar]');
  if (ver) return verItens(ver.dataset.romVer);
  if (abrir && !abrir.disabled){
   if (antesDeFinalizar && !antesDeFinalizar()) return;
   abrir.disabled = true;
   try { const r = await request('/romaneios/abrir',{method:'POST',body:{conferencia_id:abrir.dataset.romAbrir}}); selId = r.conferencia.id; }
   catch (err) { toast(err.message, true); abrir.disabled = false; return; }
   await carregar(); $('#rom-ativa').scrollIntoView({ block:'start' });
   if (!window.matchMedia?.('(pointer: coarse)').matches) document.querySelector('#rom-item [name=codigo]')?.focus();
  }
  if (can && await confirmDialog('Excluir pendente', `Tirar o romaneio ${can.dataset.romaneio} dos pendentes?`)){
   try { await request('/romaneios/cancelar',{method:'POST',body:{conferencia_id:can.dataset.romPendCancelar}}); toast('Romaneio excluído dos pendentes.'); } catch (err) { toast(err.message, true); }
   await carregar();
  }
 });
 $('#rom-lista').addEventListener('click', async e => {
  const ver = e.target.closest('[data-rom-ver]'), txt = e.target.closest('[data-rom-txt]'), re = e.target.closest('[data-rom-reabrir]');
  if (ver) return verItens(ver.dataset.romVer);
  if (txt && !txt.disabled){
   txt.disabled = true;
   try { const r = await request(`/romaneios/itens?conferencia_id=${encodeURIComponent(txt.dataset.romTxt)}`); baixarTxt(r.conferencia.romaneio, r.itens); }
   catch (err) { toast(err.message, true); } finally { txt.disabled = false; }
  }
  if (re && await confirmDialog('Reabrir romaneio', `O romaneio ${re.dataset.romaneio} volta para a conferência com os itens já bipados. Continuar?`)){
   if (antesDeFinalizar && !antesDeFinalizar()) return;
   try { const r = await request('/romaneios/reabrir',{method:'POST',body:{conferencia_id:re.dataset.romReabrir}}); selId = r.conferencia.id; } catch (err) { toast(err.message, true); return; }
   await carregar(); $('#rom-ativa').scrollIntoView({ block:'start' });
  }
 });

 // ------------------------------------------------ importação
 $('#rom-importar-arquivo').onclick = () => $('#rom-arquivo').click();
 $('#rom-arquivo').onchange = async e => {
  const arquivo = e.target.files?.[0], box = $('#rom-import-previa'); e.target.value = '';
  if (!arquivo) return;
  box.innerHTML = '<p class="footer-hint">Lendo a planilha…</p>';
  let previa;
  try { previa = await lerArquivoRomaneios(arquivo); }
  catch (err) { box.innerHTML = `<div class="notice warn">Não consegui importar ${H(arquivo.name)}: ${H(err.message)}</div>`; return; }
  const unidades = previa.romaneios.reduce((s, r) => s + r.itens.reduce((a, i) => a + i.quantidade, 0), 0);
  box.innerHTML = `<div class="notice"><p><strong>${H(previa.arquivo)}</strong>: ${previa.romaneios.length} romaneio(s), ${previa.produtos} linha(s) de produto, ${unidades} unidade(s)${previa.temValidade ? '' : ' · sem coluna Validade'}.</p>
   ${previa.avisos.length ? `<details><summary>${previa.avisos.length} linha(s) com aviso</summary><ul>${previa.avisos.slice(0, 50).map(a => `<li>${H(a)}</li>`).join('')}</ul></details>` : ''}
   <div class="form-actions"><button id="rom-importar" class="primary" type="button">Importar como pendentes</button>
   <button id="rom-import-descartar" class="btn-outline" type="button">Descartar</button></div></div>`;
  $('#rom-import-descartar').onclick = () => { box.innerHTML = ''; };
  $('#rom-importar').onclick = async ev => {
   const btn = ev.currentTarget; btn.disabled = true;
   let criados = 0, atualizados = 0; const ignorados = [];
   try {
    for (let i = 0; i < previa.romaneios.length; i += 200){
     const r = await request('/romaneios/importar',{method:'POST',body:{arquivo:previa.arquivo, romaneios:previa.romaneios.slice(i, i + 200)}});
     criados += r.criados; atualizados += r.atualizados; ignorados.push(...r.ignorados);
    }
    box.innerHTML = `<div class="notice"><strong>Importado:</strong> ${criados} novo(s), ${atualizados} atualizado(s)${ignorados.length ? `, ${ignorados.length} ignorado(s)
     <ul>${ignorados.slice(0, 50).map(x => `<li>Romaneio ${H(x.romaneio)}: ${H(x.motivo)}</li>`).join('')}</ul>` : ''}</div>`;
   } catch (err) { toast(err.message, true); btn.disabled = false; }
   await carregar();
  };
 };
 $('#rom-limpar-pendentes').onclick = async () => {
  if (!await confirmDialog('Limpar pendentes','Tirar da lista todos os romaneios pendentes (importados e ainda não conferidos)?')) return;
  try { const r = await request('/romaneios/limpar',{method:'POST',body:{situacao:'pendente'}}); toast(`${r.limpos} pendente(s) retirado(s).`); } catch (e) { toast(e.message, true); }
  await carregar();
 };
 $('#rom-limpar').onclick = async () => {
  if (!await confirmDialog('Limpar finalizados','Tirar da lista todos os romaneios finalizados? Baixe antes os TXT de que precisar.')) return;
  try { const r = await request('/romaneios/limpar',{method:'POST',body:{}}); toast(`${r.limpos} romaneio(s) retirados da lista.`); } catch (e) { toast(e.message, true); }
  await carregar();
 };

 async function carregar({ automatico = false } = {}){
  if (automatico && ocupado) return;
  ocupado = true;
  try {
   const novo = await request('/romaneios');
   if (dados) for (const c of dados.andamento) if (filaDe(c.id).some(i => !i.motivo || i.auto)) void enviarFila(c.id);   // o que ficou sem rede vai sozinho
   if (automatico && desenhada && novo?.__semMudanca === true) return;   // V167: o servidor respondeu "não mudou" (304)
   if (!document.querySelector('#rom-root')) return;                     // V139: trocou de tela durante a consulta
   dados = novo; desenhada = true;
   desenharAtiva(); desenharPendentes(); desenharFeitos();
  } catch (e) { if (document.querySelector('#rom-root')) toast(e.message, true); }
  finally { ocupado = false; }
 }
 window.__romaneiosTimer = setInterval(() => {
  if (!document.querySelector('#rom-root') || state.route !== 'romaneios') return clearInterval(window.__romaneiosTimer);
  if (!document.hidden) void carregar({ automatico:true });
 }, ATUALIZAR_MS);
 return carregar();
}
