/* V139 — Conferência de Transferência (recebimento na loja, Procfit "Conferencia de Transferência na Loja").
 * Informe o romaneio (e, se quiser, a aba especial); o programa do PC acha o Recebimento no Follow Up, abre a conferência
 * e espelha os itens. Cada código bipado (EAN ou etiqueta L) é lançado direto no Procfit (1 bipe = 1 unidade).
 * No fim o PC lê o Divergências Romaneio e grava (Ctrl+G); com divergência, o site pede para abrir a ocorrência.
 * A tela se atualiza sozinha a cada 3 s. */
const ETIQUETA_L = /^L\d{10}$/i;
export const codigoInterno = v => { const s = String(v ?? '').trim().replace(/\.0+$/, ''); return /^\d{1,20}$/.test(s) ? s.replace(/^0+(?=\d)/, '') : ''; };
export const ABA_NOME = { Estoque:'Estoque', Termolabil:'Termolábil', Psicotropicos:'Psicotrópicos', Antibioticos:'Antibióticos' };
const SIT = { localizar:['Procurando no Procfit…','amber'], escolher:['Escolha o Recebimento','amber'], aberta:['Recebendo códigos','green'],
 finalizando:['Finalizando (Ctrl+G)…','amber'], ocorrencia:['Abrir ocorrência','red'], concluida:['Concluída','green'], erro:['Parado: conferir no PC','red'],
 cancelada:['Cancelada',''], importar:['Já conferido: escolha o mapa','blue'] };
const ITEM = { pendente:['Enviando…','amber'], lancado:['No Procfit','green'], erro:['Erro','red'], cancelado:['Retirado',''] };

/** Conferido no site por código interno (lançados + enviando) contra a lista do romaneio. */
export function contagemTransf(esperado, itens){
 const bip = new Map();
 for (const i of itens || []) if (['lancado','pendente'].includes(i.situacao) && i.codigo_interno){
  const k = codigoInterno(i.codigo_interno); bip.set(k, (bip.get(k) || 0) + 1); }
 // V141: o mesmo produto em mais de uma linha aparece uma vez só, com a quantidade somada.
 const m = new Map();
 for (const e of Array.isArray(esperado) ? esperado : []){ const k = codigoInterno(e.produto) || e.produto, ja = m.get(k);
  if (ja) ja.qtde = Number(ja.qtde || 0) + Number(e.qtde || 0);
  else m.set(k, { ...e, produto:k, qtde:Number(e.qtde || 0), bipado:bip.get(k) || 0 }); }
 return [...m.values()];
}

export function telaTransferencia(ctx){
 const { $, H, abrirScannerEAN, scannerLivre = () => true, confirmDialog, dtBR, header, pill, request, state, table, toast } = ctx;
 if (window.__transfTimer) clearInterval(window.__transfTimer);
 // V149: a câmera reabre sozinha depois de cada leitura (obrigatório). Fechada pelo botão, só volta tocando em Câmera.
 let dados = null, cameraViva = false, ocupado = false, vistas = new Set(JSON.parse(sessionStorage.getItem('transf-ocorrencias-vistas') || '[]'));
 const aba = n => n ? ABA_NOME[n] || n : 'Nenhuma aba';
 $('#content').innerHTML = header('Conferência de Transferência','Recebimento na loja: bipe os códigos; o programa do PC lança direto no Procfit (Conferencia de Transferência na Loja).','<span id="tr-agente"></span>')+
 `<div id="tr-root" class="rom-root">
  <section class="card card-pad rom-card rom-login-card" id="tr-login" hidden></section>
  <section class="card card-pad rom-card" id="tr-ocorrencias" hidden></section>
  <section class="card card-pad rom-card" id="tr-finalizando" hidden></section>
  <section class="card card-pad rom-card" id="tr-minimizadas" hidden></section>
  <div id="tr-aviso-rede" class="notice warn" hidden></div>
  <section class="card card-pad rom-card" id="tr-ativa"></section>
  <section class="card card-pad rom-card">
   <div class="rom-head"><div><h2>Histórico</h2><p class="footer-hint">Conferências concluídas e canceladas.</p></div>
    <div class="rom-head-actions"><button id="tr-limpar" class="btn-outline" type="button">Limpar concluídas</button></div></div>
   <div id="tr-historico"></div><div id="tr-detalhe"></div></section>
  <dialog id="tr-dialog" class="modal"><form method="dialog" class="card card-pad"><h2 id="tr-dialog-titulo"></h2><div id="tr-dialog-corpo"></div>
   <div class="rom-head-actions"><button class="primary" value="ok">Entendi</button></div></form></dialog>
  <dialog id="tr-importar" class="modal"><form method="dialog" class="card card-pad"><h2 id="tr-importar-titulo"></h2><div id="tr-importar-corpo"></div>
   <label>Importar os produtos no mapa<select id="tr-importar-aba"><option value="">Nenhum (só salvar no site)</option>
    ${Object.keys(ABA_NOME).map(a => `<option value="${H(a)}">${H(ABA_NOME[a])}</option>`).join('')}</select></label>
   <div class="rom-head-actions"><button class="btn-outline" value="depois">Depois</button><button class="primary" value="importar">Confirmar</button></div></form></dialog>
  <dialog id="tr-etq" class="modal"><form method="dialog" class="card card-pad form-grid" autocomplete="off"><h2>Etiqueta de Lote e Validade</h2>
   <p class="footer-hint" id="tr-etq-texto"></p>
   <label id="tr-etq-ean-box">EAN do produto<input id="tr-etq-ean" inputmode="numeric" maxlength="14" placeholder="Bipe ou digite o EAN"></label>
   <label>Lote<input id="tr-etq-lote" maxlength="30" placeholder="Lote do produto" autocapitalize="characters"></label>
   <label>Validade (mês/ano)<input id="tr-etq-val" inputmode="numeric" maxlength="7" placeholder="MM/AAAA"></label>
   <p class="danger-text" id="tr-etq-erro" hidden></p>
   <div class="rom-head-actions"><button class="btn-outline" value="cancelar" formnovalidate>Cancelar</button><button class="primary" value="ok" id="tr-etq-ok">Fazer etiqueta</button></div></form></dialog>
  <dialog id="tr-imp" class="modal"><form method="dialog" class="card card-pad"><h2>Confirmar impressão da etiqueta</h2><div id="tr-imp-corpo"></div>
   <div class="rom-head-actions"><button class="btn-outline danger" value="cancelar">Não imprimir</button><button class="primary" value="ok">Imprimir</button></div></form></dialog></div>`;

 const tabelaDiverg = lista => table(['Produto','Descrição','No romaneio','Conferido','Divergência'],
  (lista || []).map(x => `<tr><td>${H(x.produto)}</td><td>${H(x.descricao || '')}</td><td>${H(x.qtde)}</td><td>${H(x.conf)}</td>
   <td>${pill(Number(x.div) > 0 ? `+${x.div} (a mais)` : `${x.div} (falta)`, Number(x.div) > 0 ? 'amber' : 'red')}</td></tr>`));
 const resultadoAba = r => !r ? '' : `<div class="notice ${r.recusados?.length || r.erro ? 'warn' : ''}"><strong>Aba ${H(aba(r.aba))}:</strong>
  ${r.lancados?.length || 0} lançamento(s)${r.recusados?.length ? `, ${r.recusados.length} não entraram` : ''}.${r.erro ? ' ' + H(r.erro) : ''}
  ${r.recusados?.length ? `<ul>${r.recusados.slice(0, 30).map(x => `<li>${H(x.ean || '?')} lote ${H(x.lote || '—')} val. ${H(x.validade || '—')}: ${H(x.motivo)}</li>`).join('')}</ul>` : ''}</div>`;

 function modalOcorrencia(c){
  $('#tr-dialog-titulo').textContent = `Romaneio ${c.romaneio}: divergência — abra uma ocorrência`;
  $('#tr-dialog-corpo').innerHTML = `<p>A conferência foi gravada no Procfit (Ctrl+G) com ${c.divergencias?.length || 0} produto(s) com diferença.
   ${c.aba_especial ? 'Os itens já foram lançados no mapa. ' : ''}Abra a ocorrência e depois digite o <strong>número da ocorrência</strong> no quadro vermelho e toque em <strong>Salvar nº da ocorrência</strong>.
   Se der para corrigir à mão no Procfit, corrija e toque em <strong>Puxar divergência do Procfit</strong>: se zerar, não precisa de ocorrência.</p>${tabelaDiverg(c.divergencias)}`;
  const d = $('#tr-dialog'); if (!d.open) d.showModal();
 }

 // Itens já conferidos no Procfit (F1-Coleta lida pelo PC) de um romaneio que já tinha conferência.
 const tabelaLidos = lidos => table(['Produto','Validade','Lote','Qtde'], (lidos || []).map(x =>
  `<tr><td>${H(x.produto)}</td><td>${H(x.validade || '—')}</td><td>${H(x.lote || '—')}</td><td>${H(x.quantidade)}</td></tr>`));
 const importVistos = new Set();
 function modalImportar(c, forcar){
  if (!forcar && importVistos.has(c.id)) return;
  importVistos.add(c.id);
  const d = $('#tr-importar'); if (d.open) return;
  const lidos = c.aba_lidos || [], unid = lidos.reduce((s, x) => s + Number(x.quantidade || 0), 0);
  $('#tr-importar-titulo').textContent = `Romaneio ${c.romaneio} já conferido no Procfit`;
  $('#tr-importar-corpo').innerHTML = `<p>A conferência <strong>${H(c.procfit_conferencia || '—')}</strong> já existia. O programa do PC leu
   ${lidos.length} linha(s) conferida(s) (${unid} unidade(s)). Escolha o mapa para importar os produtos com lote e validade, ou <strong>Nenhum</strong> para só salvar no site.</p>
   ${tabelaLidos(lidos)}`;
  $('#tr-importar-aba').value = c.aba_especial || '';
  d.onclose = () => { if (d.returnValue !== 'importar') return;
   const aba = $('#tr-importar-aba').value || null;
   acao('/romaneios/transf/importar', { id:c.id, aba }, aba ? `Importando no mapa ${ABA_NOME[aba]}…` : 'Itens salvos no site (nenhum mapa).'); };
  d.showModal();
 }

 // V165: etiqueta de Lote e Validade. Romaneio que já teve etiqueta L: o EAN bipado depois pede lote e validade
 // (MM/AAAA). Cancelar = o item não é enviado. O botão "Imprimir Etiqueta LV" abre o mesmo modal pedindo também o EAN.
 const EAN_RE = /^\d{8,14}$/;
 const temEtiquetaL = c => (c?.itens || []).some(i => ETIQUETA_L.test(i.codigo || '') && i.situacao !== 'cancelado');
 const mascaraValidade = v => { const d = String(v || '').replace(/\D/g, '').slice(0, 6); return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d; };
 function validadeOk(v){
  const m = String(v).match(/^(0[1-9]|1[0-2])\/(\d{4})$/); if (!m) return 'Digite a validade como MM/AAAA (mês e ano).';
  const hoje = new Date(), ym = Number(m[2]) * 12 + Number(m[1]);
  if (ym < hoje.getFullYear() * 12 + hoje.getMonth() + 1) return 'Validade vencida: confira o mês e o ano.';
  return '';
 }
 function modalEtiqueta(ean){
  return new Promise(ok => {
   const d = $('#tr-etq'); if (d.open) return ok(null);
   const pedeEan = !ean, campoEan = $('#tr-etq-ean'), lote = $('#tr-etq-lote'), val = $('#tr-etq-val'), erro = $('#tr-etq-erro');
   $('#tr-etq-ean-box').hidden = !pedeEan; campoEan.value = ean || ''; lote.value = ''; val.value = ''; erro.hidden = true;
   $('#tr-etq-texto').textContent = pedeEan ? 'O programa do PC faz a etiqueta no Procfit, pede para você confirmar a impressão e lança a etiqueta L na conferência.'
    : `EAN ${ean}: este romaneio usa etiqueta L. Digite o lote e a validade; o programa do PC faz a etiqueta, pede para você confirmar a impressão e lança a etiqueta L. Cancelar = este item não é enviado.`;
   val.oninput = () => { val.value = mascaraValidade(val.value); };
   lote.oninput = () => { lote.value = lote.value.toUpperCase(); };
   // ENTER do leitor/teclado num campo: vai para o próximo (não fecha o modal sem querer).
   const prox = (de, para) => { de.onkeydown = e => { if (e.key === 'Enter'){ e.preventDefault(); para ? para.focus() : $('#tr-etq-ok').click(); } }; };
   prox(campoEan, lote); prox(lote, val); prox(val, null);
   $('#tr-etq-ok').onclick = e => {
    const E = campoEan.value.trim(), L = lote.value.trim().toUpperCase(), V = val.value.trim();
    const msg = !EAN_RE.test(E) ? 'Digite o EAN (8 a 14 números).' : !/^[A-Z0-9][A-Z0-9./ -]{0,29}$/.test(L) ? 'Digite o lote (letras, números, ponto, barra ou traço).' : validadeOk(V);
    if (msg){ e.preventDefault(); erro.textContent = msg; erro.hidden = false; return; }
   };
   d.onclose = () => {
    if (d.returnValue !== 'ok'){ toast(ean ? `${ean}: envio cancelado (sem etiqueta).` : 'Etiqueta cancelada.'); return ok(null); }
    ok({ codigo:campoEan.value.trim(), lote:lote.value.trim().toUpperCase(), validade:val.value.trim() });
   };
   d.returnValue = ''; d.showModal(); (pedeEan ? campoEan : lote).focus();
  });
 }
 // O PC abriu a janela Imprimir (impressora BALCAO) e espera a confirmação aqui.
 const impVistas = new Set();
 function modalImpressao(c){
  const it = (c?.itens || []).find(i => i.impressao === 'aguardando' && i.situacao === 'pendente');
  const d = $('#tr-imp'); if (!it || d.open || impVistas.has(it.id)) return;
  impVistas.add(it.id);
  $('#tr-imp-corpo').innerHTML = `<p>Etiqueta <strong>${H(it.etiqueta_num || '')}</strong> · EAN <strong>${H(it.codigo)}</strong>${it.descricao ? ` · ${H(it.descricao)}` : ''}<br>
   Lote <strong>${H(it.lote || '')}</strong> · validade <strong>${H(it.validade || '')}</strong><br>Impressora: <strong>${H(it.impressora || 'BALCAO')}</strong></p>
   <p class="footer-hint">Ao confirmar, o PC imprime e lança a etiqueta L na conferência. "Não imprimir" deixa a etiqueta gravada no Procfit e o item não é lançado.</p>`;
  d.onclose = async () => {
   try { await request('/romaneios/transf/impressao', { method:'POST', body:{ id:it.id, confirmar:d.returnValue === 'ok' } });
    toast(d.returnValue === 'ok' ? 'Impressão confirmada: o PC está imprimindo.' : 'Impressão cancelada.'); }
   catch (err) { toast(err.message, true); impVistas.delete(it.id); }
   void carregar();
  };
  d.returnValue = ''; d.showModal();
 }

 function desenharAgente(){
  const a = dados?.agente || {};
  const status = !a.configurado ? pill('Programa do PC: sem chave (aba Romaneios)','') :
   a.online ? pill('Programa do PC: online','green') : pill(`Programa do PC: offline${a.ultimo_contato ? ' · visto ' + dtBR(a.ultimo_contato) : ''}`,'red');
  // Fila offline (a mesma da aba Romaneios): o PC fica livre; tudo o que for feito aqui espera até "Enviar fila".
  const fila = !a.configurado ? '' : a.fila_pausada
   ? ` ${pill('Fila offline: PC livre','amber')} <button type="button" class="primary rom-fila-btn" data-tr-fila="enviar">Enviar fila</button>`
   : ` <button type="button" class="btn-outline rom-fila-btn" data-tr-fila="pausar">Pausar Conector</button>`;
  $('#tr-agente').innerHTML = status + fila;
 }
 // O programa do PC abriu o Procfit e está na tela de login: pede usuário e senha aqui também (como na aba Romaneios;
 // mesmo pedido, mesmas rotas — a senha vai só para o programa do PC e não fica guardada).
 let chaveLogin = '';
 function desenharLogin(){
  const box = $('#tr-login'), l = dados?.agente?.login;
  const chave = l ? `${l.pedido_em}|${l.mensagem || ''}|${l.enviado}` : '';
  if (chave === chaveLogin) return;                                  // não redesenha (apagaria a senha sendo digitada)
  chaveLogin = chave; box.hidden = !l;
  if (!l){ box.innerHTML = ''; return; }
  box.innerHTML = `<div class="rom-head"><div><h2>🔒 O Procfit pediu login</h2>
    <p class="footer-hint">O programa do PC abriu o Procfit e está na tela de login. Informe o usuário e a senha do Procfit: a senha vai só para o programa do PC e é apagada logo depois de usada.</p></div></div>
   ${l.mensagem ? `<div class="notice warn">${H(l.mensagem)}</div>` : ''}
   ${l.enviado ? '<p class="footer-hint"><strong>Enviado. O programa do PC está fazendo o login…</strong></p>' : ''}
   <form id="tr-login-form" class="rom-form" autocomplete="off">
    <label class="rom-field">Usuário do Procfit<input name="usuario" maxlength="60" required value="${H(l.usuario || '')}" autocomplete="off"></label>
    <label class="rom-field">Senha do Procfit<input name="senha" type="password" maxlength="100" required autocomplete="new-password"></label>
    <button class="primary rom-submit" type="submit">Entrar no Procfit</button>
    <button class="btn-outline" type="button" id="tr-login-cancelar">Cancelar</button></form>`;
  const f = $('#tr-login-form');
  if (!l.usuario) f.elements.usuario.focus(); else f.elements.senha.focus();
  f.onsubmit = async e => {
   e.preventDefault(); if (!f.reportValidity()) return;
   const btn = f.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = 'Enviando…';
   try { await request('/romaneios/login',{method:'POST',body:{usuario:f.elements.usuario.value.trim(), senha:f.elements.senha.value}});
    f.elements.senha.value = ''; toast('Login enviado ao programa do PC.'); }
   catch (err) { toast(err.message,true); }
   finally { btn.disabled = false; btn.textContent = 'Entrar no Procfit'; }
   chaveLogin = ''; await carregar();
  };
  $('#tr-login-cancelar').onclick = async () => {
   if (!await confirmDialog('Cancelar login','O programa do PC vai parar e avisar que o Procfit ficou sem login. Continuar?')) return;
   try { await request('/romaneios/login/cancelar',{method:'POST',body:{}}); } catch (err) { toast(err.message,true); }
   chaveLogin = ''; await carregar();
  };
 }

 $('#tr-agente').addEventListener('click', async e => {
  const b = e.target.closest('[data-tr-fila]'); if (!b) return;
  const pausar = b.dataset.trFila === 'pausar';
  if (!await confirmDialog(pausar ? 'Pausar o Conector (fila offline)' : 'Enviar fila ao Conector', pausar
   ? 'O programa do PC termina o passo que está fazendo e deixa o computador livre. Pode continuar: começar a conferência e bipar os códigos. Tudo fica guardado no site e vai ao Procfit quando você tocar em Enviar fila. Continuar?'
   : 'O programa do PC volta a trabalhar e faz, em ordem, tudo o que ficou na fila (abre a conferência e lança os códigos bipados). O PC fica bloqueado enquanto isso. Continuar?')) return;
  try { await request('/romaneios/fila',{method:'POST',body:{pausar}}); toast(pausar ? 'Conector pausado: o site guarda a fila.' : 'Fila enviada ao Conector.'); }
  catch (err) { toast(err.message, true); }
  carregar();
 });

 function desenharOcorrencias(){
  const lista = dados?.ocorrencias || [], box = $('#tr-ocorrencias');
  // V145: a tela se atualiza sozinha; guarda o nº que está sendo digitado (e o cursor) antes de redesenhar.
  const digitado = {}; box.querySelectorAll('[data-tr-oc-numero]').forEach(i => { digitado[i.dataset.trOcNumero] = i.value; });
  const focado = document.activeElement?.dataset?.trOcNumero;
  box.hidden = !lista.length;
  // V148: "Puxar divergência do Procfit": depois de corrigir à mão, o PC lê de novo; zerou → conclui sem ocorrência.
  const lendo = c => c.reler_pedido_em && Date.now() - new Date(c.reler_pedido_em).getTime() < 30 * 60000;
  box.innerHTML = lista.map(c => `<div class="notice danger"><div class="rom-head"><div><h2>Abrir ocorrência — romaneio ${H(c.romaneio)}</h2>
   <p class="footer-hint">Recebimento ${H(c.recebimento || '—')} · conferência Procfit ${H(c.procfit_conferencia || '—')} · gravada ${dtBR(c.finalizado_em)}${c.relido_em ? ` · divergência lida de novo ${dtBR(c.relido_em)}` : ''}</p></div>
   <div class="rom-head-actions"><button type="button" class="primary" data-tr-editar="${H(c.id)}" ${lendo(c) || !c.procfit_conferencia ? 'disabled' : ''}
    title="Esqueceu de bipar algo? O PC abre esta conferência no Procfit (Registro + lápis): bipe o que faltou e Finalize de novo.">Editar conferência</button>
    <button type="button" class="btn-outline" data-tr-reler="${H(c.id)}" ${lendo(c) || !c.procfit_conferencia ? 'disabled' : ''}
    title="Corrigiu no Procfit? O PC lê o Divergências Romaneio de novo. Se zerar, conclui sem ocorrência.">${lendo(c) ? 'PC lendo a divergência…' : 'Puxar divergência do Procfit'}</button>
    <input type="text" inputmode="numeric" maxlength="40" placeholder="Nº da ocorrência" aria-label="Número da ocorrência"
    data-tr-oc-numero="${H(c.id)}" style="max-width:170px"><button type="button" class="primary" data-tr-ocorrencia="${H(c.id)}">Salvar nº da ocorrência</button></div></div>
   ${c.mensagem ? `<div class="notice warn">${H(c.mensagem)}</div>` : ''}
   ${tabelaDiverg(c.divergencias)}${resultadoAba(c.aba_resultado)}</div>`).join('');
  box.querySelectorAll('[data-tr-oc-numero]').forEach(i => { if (digitado[i.dataset.trOcNumero]) i.value = digitado[i.dataset.trOcNumero];
   if (i.dataset.trOcNumero === focado){ i.focus(); i.setSelectionRange(i.value.length, i.value.length); } });
  // Modal uma vez por conferência (por aba do navegador).
  const nova = lista.find(c => !vistas.has(c.id));
  if (nova){ vistas.add(nova.id); sessionStorage.setItem('transf-ocorrencias-vistas', JSON.stringify([...vistas])); modalOcorrencia(nova); }
 }

 // V148: depois de Finalizar já se começa outro romaneio; os que estão finalizando ficam aqui até o PC gravar.
 function desenharFinalizando(){
  const lista = dados?.finalizando || [], box = $('#tr-finalizando');
  box.hidden = !lista.length;
  box.innerHTML = !lista.length ? '' : `<h2>Finalizando em segundo plano</h2>
   <p class="footer-hint">O programa do PC grava um de cada vez (o mais antigo primeiro) e depois abre o próximo romaneio.${dados?.agente?.fila_pausada ? ' <strong>Fila offline:</strong> tudo espera até você tocar em Enviar fila.' : ''}</p>
   ${lista.map(c => { const [txt, cor] = SIT[c.situacao] || [c.situacao, ''];
    return `<div class="notice ${c.situacao === 'erro' ? 'danger' : ''}"><div class="rom-head"><div><h3>Romaneio ${H(c.romaneio)} ${pill(txt, cor)}</h3>
     <p class="footer-hint">Conferência Procfit ${H(c.procfit_conferencia || '—')} · finalização pedida ${dtBR(c.finalizar_pedido_em)}</p></div>
     <div class="rom-head-actions">${c.situacao === 'erro' ? `<button type="button" class="primary" data-tr-retomar-id="${H(c.id)}">Retomar</button>` : ''}
      <button type="button" class="btn-outline danger" data-tr-cancelar-id="${H(c.id)}">Cancelar</button></div></div>
     ${c.mensagem ? `<p>${H(c.mensagem)}</p>` : ''}
     ${c.situacao === 'escolher' ? table(['Recebimento','NF','Status','Data receb.',''], (c.recebimentos || []).map(r => `<tr><td>${H(r.recebimento)}</td><td>${H(r.nf)}</td>
      <td>${H(r.status)}</td><td>${H(r.data)}</td><td><button type="button" class="primary" data-tr-escolher-id="${H(c.id)}" data-receb="${H(r.recebimento)}">Conferir este</button></td></tr>`)) : ''}
     ${c.situacao === 'importar' ? `<button type="button" class="primary" data-tr-importar-id="${H(c.id)}">Escolher mapa</button>` : ''}</div>`; }).join('')}`;
 const imp = lista.find(c => c.situacao === 'importar');
 if (imp && scannerLivre()) modalImportar(imp);                     // abre sozinho uma vez (não por cima da câmera)
 }

 // V166: conferências simultâneas (opção A). Cada pessoa vê a sua; as outras (e a que ela minimizou) ficam aqui.
 // O PC lança no Procfit uma de cada vez, na ordem: as outras recebem bipes, que esperam no site.
 const CHAVE_SEL = 'transf-selecionada';
 const selecionada = () => sessionStorage.getItem(CHAVE_SEL) || '';
 const selecionar = v => { if (v) sessionStorage.setItem(CHAVE_SEL, v); else sessionStorage.removeItem(CHAVE_SEL); };
 const textoVez = v => !v ? '' : v === 1 ? 'É a vez dela no programa do PC.' : `Na fila do programa do PC: ${v}ª. Pode bipar: os códigos esperam no site até chegar a vez.`;
 function desenharMinimizadas(){
  const l = dados?.minimizadas || [], box = $('#tr-minimizadas');
  box.hidden = !l.length;
  box.innerHTML = !l.length ? '' : `<h2>Conferências minimizadas · ${l.length}</h2>
   <p class="footer-hint">Conferências em andamento de outras pessoas (ou que você minimizou). O programa do PC lança uma de cada vez, na ordem.</p>
   ${table(['Romaneio','Quem','Situação','Fila do PC',''], l.map(c => { const [txt, cor] = SIT[c.situacao] || [c.situacao, ''];
    return `<tr><td>${H(c.romaneio)}</td><td>${H(c.minha ? 'Você' : c.criado_por_nome || '—')}</td><td>${pill(txt, cor)}</td><td>${c.vez ? `${H(c.vez)}ª` : '—'}</td>
     <td><button type="button" class="primary" data-tr-abrir-id="${H(c.id)}">Abrir</button></td></tr>`; }))}`;
 }

 function desenharAtiva(){
  const c = dados?.ativa, box = $('#tr-ativa');
  if (!c){
   if (box.dataset.modo === 'nova') return;                         // não apaga o que está sendo digitado
   box.dataset.modo = 'nova';
   box.innerHTML = `<h2>Nova conferência de transferência</h2>
    <form id="tr-nova" class="form-grid">
     <label>Romaneio<input name="romaneio" inputmode="numeric" pattern="\\d{1,20}" required autocomplete="off" placeholder="Ex.: 23047269"></label>
     <label>Os produtos entram em alguma aba especial?<select name="aba_especial">
      <option value="">Nenhuma aba (só conferir no Procfit)</option>
      ${(dados?.abas || Object.keys(ABA_NOME)).map(a => `<option value="${H(a)}">${H(aba(a))}</option>`).join('')}</select></label>
     <button class="primary" type="submit">Começar</button></form>
    <p class="footer-hint">O programa do PC procura o Recebimento no Follow Up dos Romaneios (destino da loja, do dia 1º do mês passado até hoje),
     abre a conferência no Procfit e mostra aqui os itens do romaneio. Com aba especial, no fim ele lê o Lote e a Validade da F1-Coleta e lança na aba.</p>`;
   $('#tr-nova').onsubmit = async e => { e.preventDefault(); const f = e.currentTarget, b = f.querySelector('[type=submit]'); b.disabled = true;
    try { await request('/romaneios/transf',{method:'POST',body:{romaneio:f.elements.romaneio.value.trim(), aba_especial:f.elements.aba_especial.value || null}});
     selecionar('');                                                   // V166: mostra a que acabou de criar
     toast('Conferência criada. O programa do PC vai procurar o Recebimento e abrir no Procfit.'); box.dataset.modo = ''; }
    catch (err) { toast(err.message,true); b.disabled = false; return; }
    await carregar(); };
   return;
  }
  const foco = document.activeElement?.id === 'tr-codigo', valor = $('#tr-codigo')?.value || '';
  box.dataset.modo = 'ativa';
  const [txt, cor] = SIT[c.situacao] || [c.situacao, ''];
  const itens = c.itens || [];
  const recebe = ['localizar','escolher','aberta','erro'].includes(c.situacao) && !c.finalizar_pedido_em;
  const lista = contagemTransf(c.esperado, itens);
  const total = lista.reduce((s, x) => s + Number(x.qtde || 0), 0), feitos = lista.reduce((s, x) => s + Math.min(x.bipado, Number(x.qtde || 0)), 0);
  // V164: etiqueta L conta no produto quando o PC lê na F1-Coleta de qual produto ela é; só as ainda sem produto ficam à parte.
  const etiquetas = itens.filter(i => ETIQUETA_L.test(i.codigo) && !i.codigo_interno && ['lancado','pendente'].includes(i.situacao)).length;
  const livre = dados?.agente?.bloqueio_desligado === true;          // V144: "Conferir no PC" ligado
  box.innerHTML = `<div class="rom-head"><div><h2>Romaneio ${H(c.romaneio)} ${pill(txt, cor)}</h2>
    ${c.editar_em ? `<div class="notice warn"><strong>Editando a conferência ${H(c.procfit_conferencia || '')} (tinha ocorrência).</strong> Bipe o que faltou e toque em Finalizar. Cancelar volta para a ocorrência, como estava gravada.</div>` : ''}
    ${c.vez ? `<p class="footer-hint"><strong>${H(textoVez(c.vez))}</strong>${c.criado_por_nome ? ` · começada por ${H(c.criado_por_nome)}` : ''}</p>` : ''}
    <p class="footer-hint">Recebimento ${H(c.recebimento || '—')}${(c.recebimentos || []).length > 1 ? ` (atual; no Follow Up: ${(c.recebimentos || []).map(r => H(r.recebimento)).join(', ')})` : ''} · conferência Procfit ${H(c.procfit_conferencia || '—')} · aba especial: <strong>${H(aba(c.aba_especial))}</strong> · criada ${dtBR(c.criado_em)}</p></div>
   <div class="rom-head-actions">
    ${['aberta','localizar'].includes(c.situacao) ? '<button id="tr-finalizar" class="primary" type="button">Finalizar</button>' : ''}
    ${c.situacao === 'erro' ? '<button id="tr-retomar" class="primary" type="button">Retomar</button>' : ''}
    ${dados?.agente?.configurado ? (livre
     ? '<button id="tr-bloqueio" class="primary" type="button" data-icon-keep-label title="O PC está livre. Toque para o programa voltar a bloquear e trazer para o site o que foi lançado direto no Procfit.">Bloquear o PC de novo</button>'
     : '<button id="tr-bloqueio" class="btn-outline" type="button" data-icon-keep-label title="Desliga o bloqueio de teclado e mouse do PC para lançar itens direto no Procfit.">Conferir no PC</button>') : ''}
    <button id="tr-minimizar" class="btn-outline" type="button" title="Guarda esta conferência na lista de minimizadas para começar ou abrir outra (os bipes continuam guardados).">Minimizar</button>
    <button id="tr-cancelar" class="btn-outline danger" type="button">Cancelar</button></div></div>
   ${c.mensagem ? `<div class="notice ${c.situacao === 'erro' ? 'danger' : ''}">${H(c.mensagem)}</div>` : ''}
   ${c.situacao === 'escolher' ? `<div class="notice warn"><p>Escolha o Recebimento deste romaneio:</p>${table(['Recebimento','NF','Status','Data receb.',''],
    (c.recebimentos || []).map(r => `<tr><td>${H(r.recebimento)}</td><td>${H(r.nf)}</td><td>${H(r.status)}</td><td>${H(r.data)}</td>
     <td><button type="button" class="primary" data-tr-escolher="${H(r.recebimento)}">Conferir este</button></td></tr>`))}</div>` : ''}
   ${c.situacao === 'importar' ? `<div class="notice"><div class="rom-head"><div><h3>Itens já conferidos no Procfit · ${(c.aba_lidos || []).length} linha(s)</h3></div>
     <div class="rom-head-actions"><button type="button" class="primary" data-tr-importar="1">Escolher mapa</button></div></div>${tabelaLidos(c.aba_lidos)}</div>` : ''}
   ${livre && dados?.agente?.configurado ? '<div class="notice warn"><strong>Conferir no PC ligado:</strong> o PC está livre para lançar direto na F1-Coleta do Procfit. Ao terminar, toque em <strong>Bloquear o PC de novo</strong>: o programa lê o Divergências Romaneio e o que foi lançado no PC aparece aqui nas bipagens. Depois é só Finalizar pelo celular.</div>' : ''}
   ${dados?.agente?.fila_pausada && ['localizar','aberta','finalizando'].includes(c.situacao) ? '<p class="footer-hint"><strong>Fila offline:</strong> o Conector está pausado. Pode bipar: os códigos ficam guardados e vão ao Procfit quando você tocar em <strong>Enviar fila</strong>.</p>' : ''}
   ${recebe ? `<form id="tr-item" class="form-grid rom-item-form" autocomplete="off">
     <label>Código (EAN, cód. interno ou etiqueta L)<input id="tr-codigo" name="codigo" required inputmode="text" autocomplete="off" placeholder="Bipe ou digite"></label>
     <button id="tr-scan" class="btn-outline" type="button">Câmera</button>
     <button class="primary" type="submit">Enviar</button>
     <button id="tr-etq-btn" class="btn-outline" type="button">Imprimir Etiqueta LV</button>
     <span class="footer-hint">Também dá para bipar no leitor do PC: o programa mostra a janelinha de bipes. A câmera reabre sozinha depois de cada leitura; para parar, feche a câmera.</span></form>
    <p id="tr-produto" class="footer-hint"></p>` : ''}
   ${lista.length ? `<h3>Itens do romaneio · ${feitos}/${total} unidade(s) bipada(s)${etiquetas ? ` · ${etiquetas} etiqueta(s) L esperando o Procfit dizer o produto` : ''}</h3>
    ${table(['Produto','Descrição','Bipado / No romaneio'], lista.map(x => { const q = Number(x.qtde || 0), k = x.bipado === q ? 'green' : x.bipado > q ? 'amber' : x.bipado ? '' : 'red';
     return `<tr><td>${H(x.produto)}</td><td>${H(x.descricao || '')}</td><td>${pill(`${x.bipado} / ${q}`, k)}</td></tr>`; }))}`
    : (c.situacao === 'localizar' ? '<p class="footer-hint">Os itens do romaneio aparecem aqui quando o PC abrir a conferência no Procfit. Já pode bipar: os códigos ficam na fila.</p>' : '')}
   <div id="tr-guardados" hidden></div>
   <h3>Bipagens · ${itens.filter(i => i.situacao !== 'cancelado').length}</h3>
   ${table(['#','Código','Produto','Situação','Ações'], itens.slice().reverse().map(i => { const [t, k] = ITEM[i.situacao] || [i.situacao, ''];
    return `<tr><td>${H(i.seq)}</td><td>${H(i.codigo)}</td><td>${H(i.descricao || (i.codigo_interno ? `Cód. ${i.codigo_interno}` : ETIQUETA_L.test(i.codigo) ? 'Etiqueta (Procfit identifica)' : 'Sem cadastro no site'))}${ETIQUETA_L.test(i.codigo) && i.codigo_interno && i.descricao ? ` <small>(cód. ${H(i.codigo_interno)})</small>` : ''}</td>
     <td>${pill(t, k)}${i.lote ? ` ${pill(i.impressao === 'aguardando' ? 'Confirmar impressão' : i.etiqueta ? `Etiqueta ${i.etiqueta}` : 'Etiqueta LV', i.impressao === 'aguardando' ? 'amber' : 'blue')}<br><small>Lote ${H(i.lote)} · val. ${H(i.validade || '')}</small>` : ''}${i.mensagem ? `<br><small>${H(i.mensagem)}</small>` : ''}</td>
     <td class="row-actions">${i.situacao === 'erro' ? `<button type="button" class="action-link" data-tr-reenviar="${H(i.id)}">Reenviar</button>` : ''}
      ${['pendente','erro'].includes(i.situacao) ? `<button type="button" class="action-link danger-text" data-tr-retirar="${H(i.id)}">Retirar</button>` : ''}</td></tr>`; }))}`;
  desenharGuardados();
  const cod = $('#tr-codigo');
  if (cod){ cod.value = valor; if (foco) cod.focus(); ligarItem(c); }
  if (c.situacao === 'importar') modalImportar(c);                    // abre sozinho uma vez
  modalImpressao(c);                                                   // V165: o PC espera confirmar a impressão
 }

 // Descrição do EAN (cadastro do site) e aviso se não é do romaneio.
 const consultas = new Map();
 const descrever = ean => {
  if (!consultas.has(ean)) consultas.set(ean, (async () => {
   const r = await request(`/romaneios/produto?ean=${encodeURIComponent(ean)}`);
   if (!r?.cadastrado) return { texto:'', aviso:false };
   const esp = dados?.ativa?.esperado, na = Array.isArray(esp) && esp.length ? esp.some(x => codigoInterno(x.produto) === codigoInterno(r.codigo_interno)) : null;
   return { texto:`${r.descricao || 'Sem descrição'}${r.codigo_interno ? ` (cód. ${r.codigo_interno})` : ''}${na === false ? ' — NÃO É DESTE ROMANEIO' : ''}`, aviso:na === false };
  })().catch(err => { consultas.delete(ean); throw err; }));
  return consultas.get(ean);
 };

 /** Abre a câmera; false = a câmera anterior ainda está sendo desligada. */
 function abrirCamera(){
  const cod = $('#tr-codigo'); if (!cod) return false;
  // onClose: 'usuario' (botão, ESC, troca de tela) desliga a reabertura; 'leitura' mantém.
  // V150: depois da leitura reabre logo que a câmera desliga, sem esperar o envio ao site.
  // V168: câmera contínua — fica aberta e cada leitura vai para a fila de envio na hora (não fecha e reabre).
  try { return abrirScannerEAN({ input:cod, descrever, etiquetas:true, continuo:true, onClose:motivo => { if (motivo === 'leitura') reabrirCamera(); else cameraViva = false; },
   onDetected:ean => {   // V140: lê também a etiqueta L
   const atual = $('#tr-codigo'); if (atual) atual.value = ean;      // o campo pode ter sido redesenhado
   if (ETIQUETA_L.test(ean)){ const p = $('#tr-produto'); if (p){ p.textContent = `${ean} · etiqueta (o Procfit identifica o produto)`; p.classList.remove('danger-text'); } }
   else descrever(ean).then(info => { const p = $('#tr-produto'); if (p){ p.textContent = `${ean} · ${info.texto || 'sem cadastro no site'}`; p.classList.toggle('danger-text', !!info.aviso); } }).catch(() => {});
   $('#tr-item')?.requestSubmit(); } }); }
  catch (e) { cameraViva = false; toast(e.message, true); return false; }
 }
 // V149: depois de cada leitura da câmera, reabre assim que a câmera anterior estiver desligada de verdade
 // (antes reabria cedo demais: o leitor recusava em silêncio e a câmera não voltava) e nenhuma outra janela aberta.
 let reabrindo = null;
 function reabrirCamera(){
  if (!cameraViva || reabrindo) return;
  const inicio = Date.now();
  reabrindo = setInterval(() => {
   const parar = () => { clearInterval(reabrindo); reabrindo = null; };
   if (!cameraViva || !$('#tr-codigo') || state.route !== 'conf-transferencia' || Date.now() - inicio > 120000) return parar();
   if (!scannerLivre() || document.querySelector('dialog[open]')) return;   // câmera desligando ou outra janela aberta
   if (abrirCamera()) parar();
  }, 200);
 }

 // V152: bipe que não chegou ao site fica guardado NESTE celular (por conferência) e aparece na tela.
 // Falha de rede / servidor: reenvia sozinho. Recusado pelo site (código inválido...) ou sem resposta (pode ter
 // entrado): espera a pessoa tocar em Reenviar ou Descartar (para não contar em dobro).
 const chaveGuard = id => `transf-guardados-${id}`;
 const lerGuard = id => { try { return JSON.parse(localStorage.getItem(chaveGuard(id)) || '[]'); } catch { return []; } };
 const gravarGuard = (id, l) => { try { if (l.length) localStorage.setItem(chaveGuard(id), JSON.stringify(l)); else localStorage.removeItem(chaveGuard(id)); } catch {} };
 const deRede = err => err?.name !== 'AbortError' && (!err?.code || err.code >= 500 || err.code === 429 || (err.code === 409 && /Muitos códigos/.test(err.message || '')));
 function guardarFalha(confId, codigo, err, lv = null){
  const auto = deRede(err);
  const motivo = err?.name === 'AbortError' ? 'O site não respondeu: pode ter entrado. Confira nas Bipagens antes de reenviar.' : String(err?.message || err);
  gravarGuard(confId, [...lerGuard(confId), { uid:`${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, codigo, motivo, auto, em:new Date().toISOString(),
   ...(lv?.lote ? { lote:lv.lote, validade:lv.validade } : {}) }]);
  try { navigator.vibrate?.([250, 120, 250]); } catch {}
  toast(`${codigo} NÃO entrou: ${motivo}${auto ? ' Guardado no celular: reenvio sozinho.' : ''}`, true);
  desenharGuardados();
 }
 function desenharGuardados(){
  const box = $('#tr-guardados'), c = dados?.ativa; if (!box) return;
  const l = c ? lerGuard(c.id) : [];
  box.hidden = !l.length;
  box.innerHTML = !l.length ? '' : `<div class="notice danger"><h3>Não chegaram ao site · ${l.length} (guardados neste celular)</h3>
   ${table(['Código','Motivo',''], l.map(x => `<tr><td>${H(x.codigo)}</td><td>${H(x.motivo)}${x.auto ? '<br><small>Reenviando sozinho…</small>' : ''}</td>
    <td class="row-actions"><button type="button" class="action-link" data-tr-guard-reenviar="${H(x.uid)}">Reenviar</button>
     <button type="button" class="action-link danger-text" data-tr-guard-descartar="${H(x.uid)}">Descartar</button></td></tr>`))}</div>`;
 }
 let reenviando = false;
 async function reenviarGuardados(uidForcado){
  const c = dados?.ativa; if (!c || reenviando) return;
  const l = lerGuard(c.id), x = uidForcado ? l.find(i => i.uid === uidForcado) : l.find(i => i.auto);
  if (!x) return;
  reenviando = true;
  try {
   await request('/romaneios/transf/itens',{method:'POST',body:{conferencia_id:c.id, codigo:x.codigo, ...(x.lote ? { lote:x.lote, validade:x.validade } : {})}});
   gravarGuard(c.id, lerGuard(c.id).filter(i => i.uid !== x.uid));
   toast(`${x.codigo} reenviado ao Procfit.`);
   if (!uidForcado) setTimeout(() => void reenviarGuardados(), 100);   // os outros guardados, em seguida
  } catch (err) {
   gravarGuard(c.id, lerGuard(c.id).map(i => i.uid === x.uid ? { ...i, motivo:err?.name === 'AbortError' ? 'O site não respondeu: pode ter entrado. Confira nas Bipagens antes de reenviar.' : String(err?.message || err), auto:deRede(err) } : i));
   if (uidForcado) toast(`${x.codigo} ainda não entrou: ${err.message}`, true);
  } finally { reenviando = false; desenharGuardados(); }
 }

 function ligarItem(c){
  const f = $('#tr-item'); if (!f) return;
  $('#tr-scan').onclick = () => { consultas.clear(); cameraViva = true; if (!abrirCamera()) reabrirCamera(); };
  // V164: leitor no campo de digitação. Antes o botão ficava desligado durante o envio: o ENTER do bipe seguinte
  // era ignorado (o navegador não envia formulário com o botão desligado) e o código ficava no campo, e a tela
  // redesenhada a cada 3 s devolvia ao campo o código que estava sendo enviado (bipe duplicado no ENTER seguinte).
  // Agora o código sai do campo na hora do ENTER e entra numa fila enviada um por vez, na ordem.
  f.onsubmit = async e => { e.preventDefault();
   const campo = f.elements.codigo, codigo = campo.value.trim().toUpperCase();
   campo.value = '';
   if (!codigo) return;
   // V165: romaneio com etiqueta L + EAN = etiqueta de Lote e Validade (modal); cancelado = não envia.
   if (EAN_RE.test(codigo) && temEtiquetaL(dados?.ativa)){
    const lv = await modalEtiqueta(codigo);
    if (lv) { filaBipes.push({ confId:c.id, codigo, lote:lv.lote, validade:lv.validade }); void enviarFilaBipes(); }
    if (!cameraViva) $('#tr-codigo')?.focus();
    return;
   }
   filaBipes.push({ confId:c.id, codigo }); void enviarFilaBipes();
   if (!cameraViva) campo.focus();
  };
  const be = $('#tr-etq-btn');
  if (be) be.onclick = async () => {
   const lv = await modalEtiqueta('');
   if (lv) { filaBipes.push({ confId:c.id, codigo:lv.codigo, lote:lv.lote, validade:lv.validade }); void enviarFilaBipes(); }
  };
 }
 const filaBipes = []; let enviandoBipes = false;
 async function enviarFilaBipes(){
  if (enviandoBipes) return; enviandoBipes = true;
  try {
   while (filaBipes.length){
    const x = filaBipes.shift();
    try {
     const r = await request('/romaneios/transf/itens',{method:'POST',body:{conferencia_id:x.confId, codigo:x.codigo, ...(x.lote ? { lote:x.lote, validade:x.validade } : {})}});
     toast(r.com_etiqueta ? `${x.codigo}: etiqueta pedida ao PC (lote ${x.lote}, validade ${x.validade}). Confirme a impressão quando aparecer.` : r.na_lista === false ? `${x.codigo}: enviado ao Procfit — atenção: este produto NÃO está na lista do romaneio.` : r.etiqueta ? 'Etiqueta enviada ao Procfit.' : 'Código enviado ao Procfit.', r.na_lista === false);
    } catch (err) { guardarFalha(x.confId, x.codigo, err, x); }
   }
  } finally { enviandoBipes = false; }
  await carregar();
  if (!cameraViva && document.activeElement?.tagName !== 'INPUT') $('#tr-codigo')?.focus();   // com câmera: sem teclado
 }

 function desenharHistorico(){
  const h = dados?.historico || [];
  $('#tr-historico').innerHTML = table(['Romaneio','Situação','Recebimento','Aba','Divergências','Quando',''], h.map(c => { const [t, k] = SIT[c.situacao] || [c.situacao, ''];
   return `<tr><td>${H(c.romaneio)}</td><td>${pill(t, k)}</td><td>${H(c.recebimento || '—')}</td><td>${H(aba(c.aba_especial))}</td>
    <td>${(c.divergencias || []).length}</td><td>${dtBR(c.finalizado_em || c.atualizado_em)}</td>
    <td><button type="button" class="action-link" data-tr-ver="${H(c.id)}">Ver</button></td></tr>`; }));
 }

 let desenhadoUmaVez = false, semMudanca = false;
 async function carregar({ automatico = false } = {}){
  if (ocupado) return; ocupado = true;
  const aviso = $('#tr-aviso-rede');
  try { const sel = selecionada(); const novo = await request(`/romaneios/transf${sel ? `?conferencia_id=${encodeURIComponent(sel)}` : ''}`);
   semMudanca = automatico && desenhadoUmaVez && novo?.__semMudanca === true; dados = novo; }
  catch (e) {
   // V152: sem internet por um instante não apaga a conferência da tela (antes o campo sumia, os bipes da câmera
   // se perdiam e ela não reabria). Só avisa; a tela continua e tenta de novo em 3 s.
   if (dados && aviso){ aviso.hidden = false; aviso.textContent = `Sem contato com o site agora (${e.message}). Os bipes que não entrarem ficam guardados neste celular e são reenviados sozinhos.`; }
   else { const b = $('#tr-ativa'); if (b){ b.innerHTML = `<div class="notice danger">${H(e.message)}</div>`; b.dataset.modo = ''; } }
   return;
  }
  finally { ocupado = false; }
  if (aviso) aviso.hidden = true;
  if (!document.querySelector('#tr-root')) return;                   // saiu da tela durante a consulta
  // V167: atualização automática sem mudança (304): não redesenha; só tenta reenviar os bipes guardados.
  if (semMudanca){ void reenviarGuardados(); return; }
  desenhadoUmaVez = true;
  desenharAgente(); desenharLogin(); desenharOcorrencias(); desenharFinalizando(); desenharMinimizadas();
  if (scannerLivre()) desenharAtiva();                                // V150: com a câmera aberta não recria o campo do código
  desenharHistorico();
  void reenviarGuardados();
 }
 const acao = async (rota, body, ok) => { try { await request(rota,{method:'POST',body}); if (ok) toast(ok); } catch (e) { toast(e.message, true); } await carregar(); };

 $('#tr-root').addEventListener('click', async e => {
  const c = dados?.ativa, t = e.target;
  const oc = t.closest('[data-tr-ocorrencia]');
  if (oc){
   const campo = $(`[data-tr-oc-numero="${oc.dataset.trOcorrencia}"]`), numero = (campo?.value || '').trim();
   if (!numero){ toast('Digite o número da ocorrência.', true); campo?.focus(); return; }
   if (!await confirmDialog('Ocorrência aberta',`Salvar a ocorrência nº ${numero} para este romaneio?`)) return;
   return acao('/romaneios/transf/ocorrencia',{id:oc.dataset.trOcorrencia, numero},`Ocorrência nº ${numero} registrada.`); }
  // V166: minimizar a conferência aberta (mostra Nova conferência) ou abrir uma minimizada.
  if (t.closest('#tr-minimizar') && c){ selecionar('nenhuma'); $('#tr-ativa').dataset.modo = ''; toast(`Romaneio ${c.romaneio} minimizado: os bipes continuam guardados.`); return carregar(); }
  const ab = t.closest('[data-tr-abrir-id]');
  if (ab){ selecionar(ab.dataset.trAbrirId); $('#tr-ativa').dataset.modo = ''; return carregar(); }
  const gr = t.closest('[data-tr-guard-reenviar]');
  if (gr) return reenviarGuardados(gr.dataset.trGuardReenviar);
  const gd = t.closest('[data-tr-guard-descartar]');
  if (gd && c){
   if (!await confirmDialog('Descartar código','Tirar este código da lista do celular? Ele não vai para o Procfit.')) return;
   gravarGuard(c.id, lerGuard(c.id).filter(i => i.uid !== gd.dataset.trGuardDescartar)); return desenharGuardados(); }
  const eid = t.closest('[data-tr-escolher-id]');
  if (eid) return acao('/romaneios/transf/escolher',{id:eid.dataset.trEscolherId, recebimento:eid.dataset.receb},'Recebimento escolhido: o programa do PC vai abrir e finalizar.');
  const iid = t.closest('[data-tr-importar-id]');
  if (iid){ const x = (dados?.finalizando || []).find(f => f.id === iid.dataset.trImportarId); if (x) return modalImportar(x, true); }
  const rid = t.closest('[data-tr-retomar-id]');
  if (rid) return acao('/romaneios/transf/retomar',{id:rid.dataset.trRetomarId},'Finalização retomada.');
  const cid = t.closest('[data-tr-cancelar-id]');
  if (cid){
   if (!await confirmDialog('Cancelar conferência','Esta conferência já pediu a finalização. Se ainda não foi gravada, o programa do PC aperta o X no Procfit (nada é gravado). Continuar?')) return;
   return acao('/romaneios/transf/cancelar',{id:cid.dataset.trCancelarId},'Conferência cancelada.'); }
  // V166: editar a conferência com ocorrência (esqueceu de bipar): volta a receber códigos e grava de novo.
  const ed = t.closest('[data-tr-editar]');
  if (ed && !ed.disabled){
   const x = (dados?.ocorrencias || []).find(o => o.id === ed.dataset.trEditar);
   if (!await confirmDialog('Editar conferência', `O programa do PC abre a conferência ${x?.procfit_conferencia || ''} do romaneio ${x?.romaneio || ''} no Procfit pelo Registro e aperta o lápis. `
    + 'Bipe o que faltou e toque em Finalizar: ele lança, lê o Divergências Romaneio e grava (Ctrl+G) de novo. Se cancelar a edição, a conferência fica como estava gravada. Continuar?')) return;
   ed.disabled = true;
   try { await request('/romaneios/transf/editar',{method:'POST',body:{id:ed.dataset.trEditar}}); selecionar(ed.dataset.trEditar); $('#tr-ativa').dataset.modo = '';
    toast('Edição pedida: quando o PC abrir no Procfit, bipe o que faltou.'); }
   catch (err) { toast(err.message, true); }
   return carregar(); }
  const rl = t.closest('[data-tr-reler]');
  if (rl && !rl.disabled){
   if (!await confirmDialog('Puxar divergência do Procfit','O programa do PC abre esta conferência pelo Registro e lê o Divergências Romaneio de novo (não muda nada no Procfit). '
    + 'Se não houver mais divergência, a conferência é concluída sem ocorrência; se ainda houver, a lista é atualizada. O PC fica bloqueado enquanto isso. Continuar?')) return;
   rl.disabled = true;
   return acao('/romaneios/transf/reler',{id:rl.dataset.trReler},'Pedido enviado: o programa do PC vai ler a divergência de novo.'); }
  if (t.closest('[data-tr-importar]') && c) return modalImportar(c, true);
  const esc = t.closest('[data-tr-escolher]');
  if (esc && c) return acao('/romaneios/transf/escolher',{id:c.id, recebimento:esc.dataset.trEscolher},'Recebimento escolhido: o programa do PC vai abrir no Procfit.');
  const ree = t.closest('[data-tr-reenviar]'); if (ree) return acao('/romaneios/transf/reenviar',{id:ree.dataset.trReenviar},'Código reenviado ao Procfit.');
  const ret = t.closest('[data-tr-retirar]');
  if (ret){ try { await request('/romaneios/transf/itens',{method:'DELETE',body:{id:ret.dataset.trRetirar}}); toast('Código retirado.'); } catch (err) { toast(err.message, true); } return carregar(); }
  if (t.closest('#tr-finalizar') && c && lerGuard(c.id).length){       // V152: não finaliza com bipe fora do site
   toast(`Há ${lerGuard(c.id).length} código(s) guardados neste celular que ainda não chegaram ao site. Reenvie ou descarte antes de finalizar.`, true);
   return desenharGuardados(); }
  if (t.closest('#tr-finalizar') && c && c.situacao === 'localizar'){   // V151: ainda na fila (offline ou PC ocupado)
   if (!await confirmDialog('Finalizar na fila','Este romaneio ainda não foi aberto no Procfit. Ele fica na fila marcado para finalizar: '
    + 'quando o programa do PC chegar nele, abre a conferência, lança os códigos bipados, lê o Divergências Romaneio e grava (Ctrl+G).'
    + ' Já dá para começar outro romaneio. Continuar?')) return;
   return acao('/romaneios/transf/finalizar',{id:c.id},'Finalização na fila. Já pode começar o próximo romaneio.'); }
  if (t.closest('#tr-finalizar') && c){
   if (!await confirmDialog('Finalizar conferência','O programa do PC lança os códigos que faltam, abre o Divergências Romaneio, volta e grava com Ctrl+G.'
    + (c.aba_especial ? ` Depois lê Lote e Validade da F1-Coleta e lança na aba ${aba(c.aba_especial)}.` : '') + ' Se houver divergência, o site pede para abrir a ocorrência. Continuar?')) return;
   return acao('/romaneios/transf/finalizar',{id:c.id},'Finalização pedida ao programa do PC. Já pode começar o próximo romaneio.'); }
  // V144: "Conferir no PC" / "Bloquear o PC de novo" (o mesmo botão e a mesma rota da aba Romaneios).
  const bq = t.closest('#tr-bloqueio');
  if (bq && !bq.disabled){
   const desligar = dados?.agente?.bloqueio_desligado !== true;
   if (!await confirmDialog(desligar ? 'Conferir no PC' : 'Bloquear o PC de novo', desligar
    ? 'O programa do PC para de bloquear o teclado e o mouse: dá para lançar os itens direto na F1-Coleta do Procfit. Cuidado: mexer no Procfit enquanto o programa lança um código pode atrapalhar. Continuar?'
    : 'O programa do PC volta a bloquear o teclado e o mouse, lê o Divergências Romaneio e traz para o site o que foi lançado direto no Procfit. Quem estiver usando o computador deve parar agora. Continuar?')) return;
   bq.disabled = true;
   return acao('/romaneios/bloqueio', { bloquear:!desligar }, desligar ? 'Bloqueio desligado: o PC fica livre.' : 'Bloqueio ligado: o programa vai trazer o que foi lançado no PC.');
  }
  if (t.closest('#tr-retomar') && c) return acao('/romaneios/transf/retomar',{id:c.id},'Conferência retomada.');
  if (t.closest('#tr-cancelar') && c){
   if (c.editar_em){                                                 // V166: cancelar a edição volta para a ocorrência
    if (!await confirmDialog('Cancelar edição', 'A conferência volta para a ocorrência como estava gravada. Se já estiver aberta no Procfit, o programa do PC aperta o X (o que foi lançado nesta edição não é gravado). Continuar?')) return;
    return acao('/romaneios/transf/cancelar',{id:c.id},'Edição cancelada: a conferência voltou para a ocorrência.'); }
   if (!await confirmDialog('Cancelar conferência', c.procfit_conferencia ? 'A conferência já está aberta no Procfit: o programa do PC vai apertar o X e confirmar (nada é gravado). Continuar?' : 'Cancelar esta conferência?')) return;
   return acao('/romaneios/transf/cancelar',{id:c.id},'Conferência cancelada.'); }
  const ver = t.closest('[data-tr-ver]');
  if (ver){ const h = (dados?.historico || []).find(x => x.id === ver.dataset.trVer); if (!h) return;
   $('#tr-detalhe').innerHTML = `<div class="notice"><h3>Romaneio ${H(h.romaneio)}</h3>${h.mensagem ? `<p>${H(h.mensagem)}</p>` : ''}
    ${(h.divergencias || []).length ? tabelaDiverg(h.divergencias) : '<p>Sem divergência.</p>'}${h.ocorrencia_em ? `<p>Ocorrência ${h.ocorrencia_numero ? `nº <strong>${H(h.ocorrencia_numero)}</strong> ` : ''}aberta em ${dtBR(h.ocorrencia_em)}.</p>` : ''}${resultadoAba(h.aba_resultado)}
    ${(h.aba_lidos || []).length ? `<h4>Itens conferidos no Procfit</h4>${tabelaLidos(h.aba_lidos)}` : ''}</div>`; }
 });
 $('#tr-limpar').onclick = async () => { if (!await confirmDialog('Limpar histórico','Tirar da lista as conferências concluídas e canceladas?')) return; acao('/romaneios/transf/limpar',{},'Histórico limpo.'); };

 carregar();
 window.__transfTimer = setInterval(() => {
  if (!document.querySelector('#tr-root') || state.route !== 'conf-transferencia'){ clearInterval(window.__transfTimer); return; }
  if (!document.hidden && !document.querySelector('dialog[open]')) carregar({ automatico:true });
  else if (!document.hidden) void reenviarGuardados();              // V152: reenvia mesmo com a câmera aberta
 }, 3000);
}
