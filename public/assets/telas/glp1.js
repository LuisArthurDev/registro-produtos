/* V170 — Contagem GLP-1 (categoria Rotina).
 * Lista de produtos cadastrada pelo administrador. Todo dia: digitar a contagem física, comparar com o saldo do sistema
 * (planilha importada em Atualizar Estoque) e Salvar. */
export function telaGlp1(ctx) {
 const { $, H, confirmDialog, dataBR, dtBR, header, pill, request, state, toast } = ctx;
 let dados = null, digitado = {}, antigo = null;
 // V178: tudo o que é digitado fica neste aparelho até salvar (por loja, pessoa e dia), mesmo atualizando ou fechando a tela.
 const CHAVE = `rv-glp1-${state.user?.loja || state.loja || ''}-${state.user?.id || ''}`;
 const guardar = () => { try { if (antigo || Object.keys(digitado).length) localStorage.setItem(CHAVE, JSON.stringify({ data:dados.hoje, valores:digitado, antigo })); else localStorage.removeItem(CHAVE); } catch { /* sem armazenamento: vale só nesta tela */ } };
 function recuperar(){
  let r = null;
  try { r = JSON.parse(localStorage.getItem(CHAVE) || 'null'); } catch { /* rascunho ilegível */ }
  if (!r?.valores || typeof r.valores !== 'object') return;
  const tem = Object.keys(r.valores).length > 0;
  if (r.data === dados.hoje) { digitado = r.valores; antigo = r.antigo || null; }
  else antigo = tem ? { data:r.data, valores:r.valores } : r.antigo || null;      // de outro dia: pergunta antes de usar
 }
 const fmt = v => v === null || v === undefined ? '—' : Number(v).toLocaleString('pt-BR', { maximumFractionDigits:3 });

 let primeira = true;
 async function carregar(data){
  const pedido = data || dados?.data;
  dados = await request('/romaneios/glp1' + (pedido && pedido !== dados?.hoje ? `?data=${encodeURIComponent(pedido)}` : ''));
  if (primeira) { primeira = false; recuperar(); }
  desenhar();
 }

 function desenhar(){
  const hoje = dados.data === dados.hoje;
  const salvas = new Map(dados.contagens.map(c => [c.produto_id, c]));
  const maisRecente = dados.itens.map(i => i.sistemico_em).filter(Boolean).sort().pop();
  $('#content').innerHTML = header('Contagem GLP-1', 'Contagem física diária comparada com o saldo do sistema (Procfit).',
   `<input type="date" id="glp1-data" value="${H(dados.data)}" max="${H(dados.hoje)}" title="Ver outro dia">`) +
  `<section class="card card-pad">
    <div class="filter-row" style="align-items:center;gap:10px;flex-wrap:wrap">
     ${hoje ? '' : pill('Dia ' + dataBR(dados.data), 'blue')}
     <span class="footer-hint" style="flex:1 1 100%;grid-column:1/-1">${hoje ? `Saldo do sistema de ${maisRecente ? dtBR(maisRecente) : '—'}. Para atualizar, importe a planilha em <strong>Atualizar Estoque</strong> e toque em <strong>Atualizar com o estoque</strong>.` : textoEstoque()}</span>
     ${hoje ? dados.itens.length ? '<button type="button" class="btn-outline" id="glp1-atualizar" data-icon-keep-label>Atualizar com o estoque</button>' : '' : dados.estoque?.pendentes ? '<button type="button" class="primary" id="glp1-atualizar" data-icon-keep-label>Atualizar com o estoque do dia</button>' : ''}
    </div>
    ${hoje && dados.estoque?.pendentes ? `<p class="notice warn" role="status">A contagem salva hoje ainda usa um saldo anterior ao último upload (${dtBR(dados.estoque.em)}) em ${dados.estoque.pendentes} item(ns). Toque em <strong>Atualizar com o estoque</strong>.</p>` : ''}
    ${hoje && antigo ? `<div class="notice warn" role="status">Há uma contagem digitada em ${dataBR(antigo.data)} e não salva neste aparelho.
     <button type="button" class="btn-outline" data-icon-keep-label id="glp1-antigo-usar">Usar na contagem de hoje</button> <button type="button" class="btn-outline danger" data-icon-keep-label id="glp1-antigo-descartar">Descartar</button></div>` : ''}
    <div id="glp1-tabela"></div>
    ${hoje && dados.itens.length ? `<div class="form-actions" style="flex-wrap:wrap"><span class="footer-hint" id="glp1-resumo" style="flex:1 1 100%"></span><button type="button" class="btn-outline" id="glp1-descartar" data-icon-keep-label hidden>Descartar digitação</button><button type="button" class="btn-outline" id="glp1-forms" data-icon-keep-label>Preencher o Forms</button><button type="button" class="primary" id="glp1-salvar">Salvar contagem de hoje</button></div>` : ''}
   </section>
   ${hoje && dados.itens.length ? `<dialog id="glp1-forms-dialog" class="dialog dialog-wide"><div class="dialog-inner">
     <h3>Preencher o Forms automaticamente</h3>
     <ol class="footer-hint" style="margin:0 0 10px;padding-left:18px">
      <li>Abra o formulário do Forms (na primeira página) e o Console do navegador (tecla F12 → aba "Console").</li>
      <li>Cole o texto abaixo e aperte Enter.</li>
      <li>Ele preenche sozinho e <strong>para antes de enviar</strong>: confira e clique em Enviar.</li>
     </ol>
     <textarea id="glp1-forms-texto" readonly rows="6" style="width:100%;font-family:monospace;font-size:12px" aria-label="Texto para colar no Console do Forms"></textarea>
     <div class="form-actions"><button type="button" class="btn-outline" id="glp1-forms-fechar">Fechar</button><button type="button" class="primary" id="glp1-forms-copiar" data-icon-keep-label>Copiar</button></div>
    </div></dialog>` : ''}
   ${dados.pode_editar ? `<section class="card card-pad" style="margin-top:18px"><h2>Itens da contagem</h2>
    <p class="footer-hint">${dados.itens.length} produto(s) na contagem. Use "Organizar ordem" para deixá-los na sequência da sua contagem.</p>
    <div class="form-actions">${dados.itens.length > 1 ? '<button type="button" class="btn-outline" id="glp1-abrir-ordem" data-icon-keep-label>Organizar ordem</button>' : ''}<button type="button" class="btn-outline" id="glp1-abrir-incluir">Incluir produtos</button></div></section>
    <dialog id="glp1-ordem-dialog" class="dialog dialog-wide"><div class="dialog-inner">
     <h3>Organizar a ordem da contagem</h3>
     <p class="footer-hint">Arraste pelo ⠿ ou use as setas ▲ ▼. A ordem vale para todos que contam nesta loja.</p>
     <ul id="glp1-ordem-lista" class="ordem-lista"></ul>
     <div class="form-actions"><button type="button" class="btn-outline" id="glp1-ordem-cancelar">Cancelar</button><button type="button" class="primary" id="glp1-ordem-salvar">Salvar ordem</button></div>
    </div></dialog>
    <dialog id="glp1-incluir-dialog" class="dialog dialog-wide"><div class="dialog-inner">
     <h3>Incluir produtos na contagem</h3>
     <p class="footer-hint">Procure por nome, ou cole vários códigos/EANs separados por vírgula ou espaço (ex.: 71039, 71040, 92780). Eles aparecem abaixo para incluir um a um ou todos de uma vez.</p>
     <div class="filter-row"><input id="glp1-busca" class="wide" placeholder="Ex.: 71039, 71040, 92780 ou OZEMPIC"><button type="button" class="btn-outline" id="glp1-buscar">Procurar</button></div>
     <div id="glp1-achados"></div>
     <div class="form-actions"><button type="button" class="btn-outline" id="glp1-incluir-fechar">Fechar</button></div>
    </div></dialog>` : ''}
   <section class="card card-pad" style="margin-top:18px"><h2>Dias contados</h2><div id="glp1-dias"></div></section>`;

  const linhas = dados.itens.map(i => {
   const s = salvas.get(i.produto_id);
   const sist = hoje ? i.sistemico : s?.sistemico ?? null;
   const fis = hoje ? (digitado[i.produto_id] ?? (s ? String(s.fisico) : '')) : s?.fisico;
   return `<tr data-produto="${H(i.produto_id)}"><td>${H(i.codigo_interno)}</td><td>${H(i.descricao)}<div class="footer-hint">${H(i.ean)}</div></td>
    <td class="num" data-sist="${sist ?? ''}">${fmt(sist)}</td>
    <td>${hoje ? `<input type="number" inputmode="decimal" min="0" step="1" class="glp1-fisico" value="${H(fis ?? '')}" style="width:90px" aria-label="Físico de ${H(i.descricao)}">` : fmt(fis)}</td>
    <td class="glp1-dif"></td>
    <td>${s ? `<span class="footer-hint">${dtBR(s.salvo_em)}${s.usuario ? ' · ' + H(s.usuario) : ''}</span>` : ''}</td>
    ${dados.pode_editar && hoje ? `<td><button type="button" class="action-link danger-text glp1-remover" data-id="${H(i.id)}">Tirar</button></td>` : ''}</tr>`;
  });
  $('#glp1-tabela').innerHTML = dados.itens.length
   ? `<div class="table-wrap"><table><thead><tr><th>Código</th><th>Produto</th><th>Sistema</th><th>Físico</th><th>Diferença</th><th>Salvo</th>${dados.pode_editar && hoje ? '<th></th>' : ''}</tr></thead><tbody>${linhas.join('')}</tbody></table></div>`
   : `<p class="footer-hint">${dados.pode_editar ? 'Nenhum item cadastrado. Toque em "Incluir produtos" abaixo.' : 'O administrador da loja ainda não cadastrou os itens da contagem.'}</p>`;
  diferencas();

  $('#glp1-dias').innerHTML = dados.dias.length ? `<div class="table-wrap"><table><thead><tr><th>Dia</th><th>Itens</th><th>Com diferença</th><th></th></tr></thead><tbody>${
   dados.dias.map(d => `<tr><td>${dataBR(d.data)}</td><td>${d.itens}</td><td>${d.divergentes ? pill(String(d.divergentes), 'red') : pill('0', 'green')}</td><td><button type="button" class="action-link glp1-ver" data-data="${H(d.data)}">Ver</button></td></tr>`).join('')
  }</tbody></table></div>` : '<p class="footer-hint">Nenhuma contagem salva ainda.</p>';

  $('#glp1-data').onchange = e => carregar(e.target.value).catch(err => toast(err.message, true));
  document.querySelectorAll('.glp1-ver').forEach(b => b.onclick = () => carregar(b.dataset.data).catch(err => toast(err.message, true)));
  document.querySelectorAll('.glp1-fisico').forEach(inp => inp.oninput = () => { digitado[inp.closest('tr').dataset.produto] = inp.value; guardar(); diferencas(); });
  document.querySelectorAll('.glp1-fisico').forEach((inp, n, todos) => inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); (todos[n + 1] || $('#glp1-salvar'))?.focus(); } });
  if ($('#glp1-salvar')) $('#glp1-salvar').onclick = salvar;
  if ($('#glp1-forms')) $('#glp1-forms').onclick = preencherForms;
  if ($('#glp1-atualizar')) $('#glp1-atualizar').onclick = atualizarEstoque;
  if ($('#glp1-descartar')) $('#glp1-descartar').onclick = async () => {
   if (!await confirmDialog('Descartar digitação', 'Apagar o que foi digitado e ainda não foi salvo? A contagem já salva não muda.')) return;
   digitado = {}; guardar(); desenhar();
  };
  if ($('#glp1-antigo-usar')) {
   $('#glp1-antigo-usar').onclick = () => { digitado = { ...antigo.valores, ...digitado }; antigo = null; guardar(); desenhar(); };
   $('#glp1-antigo-descartar').onclick = () => { antigo = null; guardar(); desenhar(); };
  }
  document.querySelectorAll('.glp1-remover').forEach(b => b.onclick = async () => {
   if (!await confirmDialog('Tirar da contagem', 'Tirar este produto da Contagem GLP-1? As contagens já salvas continuam no histórico.')) return;
   try { await request('/romaneios/glp1/itens/remover', { method:'POST', body:{ id:b.dataset.id } }); toast('Produto retirado da contagem.'); dados.itens = dados.itens.filter(i => String(i.id) !== b.dataset.id); desenhar(); } catch (err) { toast(err.message, true); }
  });
  if ($('#glp1-abrir-ordem')) {
   const dlg = $('#glp1-ordem-dialog');
   let ordem = [], arrast = null;
   const pinta = () => {
    $('#glp1-ordem-lista').innerHTML = ordem.map((pid, n) => {
     const it = dados.itens.find(i => i.produto_id === pid) || {};
     return `<li class="ordem-item" draggable="true" data-id="${H(pid)}"><span class="ordem-handle" aria-hidden="true">⠿</span><span class="ordem-texto"><strong>${H(it.codigo_interno || '')}</strong> ${H(it.descricao || it.ean || '')}</span><span class="ordem-botoes"><button type="button" class="btn-outline ordem-subir" data-no-action-icon data-n="${n}" aria-label="Subir" title="Subir" ${n === 0 ? 'disabled' : ''}>▲</button><button type="button" class="btn-outline ordem-descer" data-no-action-icon data-n="${n}" aria-label="Descer" title="Descer" ${n === ordem.length - 1 ? 'disabled' : ''}>▼</button></span></li>`;
    }).join('');
    const mover = (de, para) => { if (para < 0 || para >= ordem.length) return; const [x] = ordem.splice(de, 1); ordem.splice(para, 0, x); pinta(); };
    $('#glp1-ordem-lista').querySelectorAll('.ordem-subir').forEach(b => b.onclick = () => mover(+b.dataset.n, +b.dataset.n - 1));
    $('#glp1-ordem-lista').querySelectorAll('.ordem-descer').forEach(b => b.onclick = () => mover(+b.dataset.n, +b.dataset.n + 1));
    $('#glp1-ordem-lista').querySelectorAll('.ordem-item').forEach(li => {
     li.ondragstart = () => { arrast = li.dataset.id; li.classList.add('arrastando'); };
     li.ondragend = () => li.classList.remove('arrastando');
     li.ondragover = e => e.preventDefault();
     li.ondrop = e => { e.preventDefault(); const alvo = li.dataset.id; if (!arrast || arrast === alvo) return; const de = ordem.indexOf(arrast), para = ordem.indexOf(alvo); if (de < 0 || para < 0) return; ordem.splice(de, 1); ordem.splice(para, 0, arrast); pinta(); };
    });
   };
   $('#glp1-abrir-ordem').onclick = () => { ordem = dados.itens.map(i => i.produto_id); pinta(); dlg.showModal(); };
   $('#glp1-ordem-cancelar').onclick = () => dlg.close();
   $('#glp1-ordem-salvar').onclick = async () => {
    const b = $('#glp1-ordem-salvar'); b.disabled = true;
    try {
     await request('/romaneios/glp1/itens/ordem', { method:'POST', body:{ produto_ids:ordem } });
     const pos = new Map(ordem.map((id, n) => [id, n]));
     dados.itens.sort((x, y) => (pos.get(x.produto_id) ?? Infinity) - (pos.get(y.produto_id) ?? Infinity));
     dlg.close(); toast('Ordem salva.'); desenhar();
    } catch (err) { toast(err.message, true); b.disabled = false; }
   };
  }
  if ($('#glp1-abrir-incluir')) {
   const dlg = $('#glp1-incluir-dialog');
   let mudou = false;
   const incluir = async ids => {
    try {
     await request('/romaneios/glp1/itens', { method:'POST', body:ids.length > 1 ? { produto_ids:ids } : { produto_id:ids[0] } });
     ids.forEach(id => { if (!dados.itens.some(i => i.produto_id === id)) dados.itens.push({ produto_id:id }); });
     mudou = true;
     toast(ids.length > 1 ? `${ids.length} produtos incluídos.` : 'Produto incluído na contagem.');
     buscar();
    } catch (err) { toast(err.message, true); }
   };
   const buscar = async () => {
    const q = $('#glp1-busca').value.trim();
    if (!q) return;
    try {
     const r = await request('/romaneios/glp1/buscar?q=' + encodeURIComponent(q));
     const ja = new Set(dados.itens.map(i => i.produto_id));
     const novos = r.produtos.filter(p => !ja.has(p.id));
     $('#glp1-achados').innerHTML = (r.faltando?.length ? `<p class="footer-hint">Não achei no catálogo: ${r.faltando.map(H).join(', ')}.</p>` : '') +
      (r.produtos.length ? `<div class="table-wrap"><table><thead><tr><th>Código</th><th>EAN</th><th>Produto</th><th></th></tr></thead><tbody>${
       r.produtos.map(p => `<tr><td>${H(p.codigo_interno || '')}</td><td>${H(p.ean)}</td><td>${H(p.descricao)}</td><td>${ja.has(p.id) ? pill('Na lista', 'green') : `<button type="button" class="action-link glp1-incluir" data-id="${H(p.id)}">Incluir</button>`}</td></tr>`).join('')
      }</tbody></table></div>${novos.length ? `<div class="form-actions"><button type="button" class="primary" id="glp1-incluir-todos">Incluir todos (${novos.length})</button></div>` : ''}`
       : '<p class="footer-hint">Nada encontrado.</p>');
     document.querySelectorAll('.glp1-incluir').forEach(b => b.onclick = () => incluir([b.dataset.id]));
     if ($('#glp1-incluir-todos')) $('#glp1-incluir-todos').onclick = () => incluir(novos.map(p => p.id));
    } catch (err) { toast(err.message, true); }
   };
   $('#glp1-abrir-incluir').onclick = () => { mudou = false; $('#glp1-achados').innerHTML = ''; $('#glp1-busca').value = ''; dlg.showModal(); $('#glp1-busca').focus(); };
   $('#glp1-incluir-fechar').onclick = () => dlg.close();
   dlg.addEventListener('close', () => { if (mudou) carregar().catch(err => toast(err.message, true)); });
   $('#glp1-buscar').onclick = buscar;
   $('#glp1-busca').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); buscar(); } };
  }
 }

 function textoEstoque(){
  const e = dados.estoque;
  if (!dados.contagens.length) return 'Nenhuma contagem salva neste dia.';
  if (!e?.em) return 'Não há estoque importado neste dia para os itens contados.';
  const faltou = e.sem_estoque ? ` ${e.sem_estoque} item(ns) não vieram na planilha desse dia.` : '';
  return (e.pendentes ? `Estoque do dia importado em ${dtBR(e.em)}: ${e.pendentes} item(ns) da contagem usam um saldo anterior.` : `A contagem usa o estoque importado em ${dtBR(e.em)}.`) + faltou;
 }

 async function atualizarEstoque(){
  const b = $('#glp1-atualizar'); b.disabled = true;
  try {
   const r = dados.contagens.length ? await request('/romaneios/glp1/atualizar-estoque', { method:'POST', body:{ data:dados.data } }) : null;
   await carregar();
   const em = r ? r.estoque_em : dados.itens.map(i => i.sistemico_em).filter(Boolean).sort().pop();
   toast(!em ? 'Nenhum estoque importado neste dia para os itens da contagem.'
    : r?.atualizados ? `Contagem atualizada: ${r.atualizados} item(ns) com o estoque de ${dtBR(em)}.` : `O saldo mostrado é o do último upload: ${dtBR(em)}.`, !em);
  } catch (err) { toast(err.message, true); b.disabled = false; }
 }

 function diferencas(){
  let preenchidos = 0, divergentes = 0;
  document.querySelectorAll('#glp1-tabela tbody tr').forEach(tr => {
   const sistTxt = tr.querySelector('[data-sist]').dataset.sist;
   const inp = tr.querySelector('.glp1-fisico');
   const fisTxt = inp ? inp.value : (tr.children[3].textContent.trim() === '—' ? '' : tr.children[3].textContent.replace(/\./g, '').replace(',', '.'));
   const cel = tr.querySelector('.glp1-dif');
   if (fisTxt === '' || sistTxt === '') { cel.innerHTML = sistTxt === '' && fisTxt !== '' ? pill('Sem saldo no sistema', 'amber') : ''; if (fisTxt !== '') preenchidos++; return; }
   preenchidos++;
   const d = Math.round((Number(fisTxt) - Number(sistTxt)) * 1000) / 1000;
   if (d !== 0) divergentes++;
   cel.innerHTML = d === 0 ? pill('Confere', 'green') : pill((d > 0 ? '+' : '') + fmt(d), d > 0 ? 'amber' : 'red');
  });
  const r = $('#glp1-resumo');
  if (r) r.textContent = `${preenchidos} de ${dados.itens.length} contados · ${divergentes} com diferença${Object.keys(digitado).length ? ' · digitação guardada neste aparelho, falta salvar' : ''}`;
  if ($('#glp1-descartar')) $('#glp1-descartar').hidden = !Object.keys(digitado).length;
 }

 async function salvar(){
  const itens = [...document.querySelectorAll('#glp1-tabela tbody tr')].map(tr => ({ produto_id:tr.dataset.produto, fisico:tr.querySelector('.glp1-fisico').value.trim() })).filter(x => x.fisico !== '');
  if (!itens.length) return toast('Digite a contagem física de pelo menos um item.', true);
  const faltam = dados.itens.length - itens.length;
  if (faltam && !await confirmDialog('Salvar contagem', `${faltam} item(ns) ficaram sem contagem. Salvar só os ${itens.length} preenchidos?`)) return;
  const b = $('#glp1-salvar'); b.disabled = true;
  try {
   const r = await request('/romaneios/glp1/contagem', { method:'POST', body:{ itens } });
   digitado = {}; guardar();
   toast(`Contagem salva: ${r.salvos} item(ns), ${r.divergentes} com diferença.`);
   await carregar();
   const resp = respostasDaContagem(); if (Object.keys(resp).length) publicarParaExtensao(resp, identDaContagem());
  } catch (err) { toast(err.message, true); b.disabled = false; }
 }

 // V183 — Monta as respostas desta contagem (por código interno) para o preenchedor do Forms.
 function respostasDaContagem(){
  return Object.fromEntries([...document.querySelectorAll('#glp1-tabela tbody tr')].map(tr => {
   const codigo = tr.children[0].textContent.trim();
   const sist = tr.querySelector('[data-sist]')?.dataset.sist ?? '';
   const fis = (tr.querySelector('.glp1-fisico')?.value || '').trim();
   if (!codigo || fis === '') return null;
   const procfit = sist === '' ? 0 : Number(sist), fisico = Number(fis);
   return [codigo, { divergencia: fisico !== procfit, fisico, procfit }];
  }).filter(Boolean));
 }
 // V198 — Guarda a contagem mais recente para a extensão de navegador (preenchimento do Forms sem F12).
 function identDaContagem(){ return { nome: state.user?.nome || '', loja: String(state.user?.loja || state.loja || '') }; }
 function publicarParaExtensao(resp, ident){
  try { localStorage.setItem('rv_glp1_forms', JSON.stringify({ respostas: resp, ident, em: new Date().toISOString() })); } catch { /* sem localStorage */ }
 }
 async function preencherForms(){
  const resp = respostasDaContagem();
  const n = Object.keys(resp).length;
  if (!n) return toast('Digite as contagens antes de gerar o preenchimento.', true);
  const ident = identDaContagem();
  publicarParaExtensao(resp, ident);
  let filler = '';
  try { filler = await fetch('/assets/forms-glp1-console.js').then(r => r.ok ? r.text() : ''); } catch { /* offline/sem rede */ }
  const cola = `window.RESPOSTAS_GLP1 = ${JSON.stringify(resp)};\nwindow.IDENT_GLP1 = ${JSON.stringify(ident)};\n`
   + (filler || '/* Não consegui carregar o preenchedor. Recarregue a página e tente de novo. */');
  const dlg = $('#glp1-forms-dialog'), ta = $('#glp1-forms-texto');
  ta.value = cola;
  dlg.showModal();
  const copiar = async () => {
   try { await navigator.clipboard.writeText(cola); toast(`Copiado: ${n} produto(s). Cole no Console do Forms.`); }
   catch { ta.focus(); ta.select(); try { document.execCommand('copy'); toast('Copiado. Cole no Console do Forms.'); } catch { toast('Selecione o texto e copie manualmente.', true); } }
  };
  $('#glp1-forms-copiar').onclick = copiar;
  $('#glp1-forms-fechar').onclick = () => dlg.close();
  copiar();
 }

 return carregar();
}
