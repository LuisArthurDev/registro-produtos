/* Dados da gôndola da Queima (V175): preço e validade digitados à mão, no Painel e na Visualização.
 * Item com os dois preenchidos é item do cestão (coluna "cestao", calculada pelo banco). */

export const noCestao = r => Boolean(r?.validade_gondola) && r?.preco_gondola !== null && r?.preco_gondola !== undefined;
const real = v => Number(v).toLocaleString('pt-BR', { style:'currency', currency:'BRL' });
const data = v => { const p = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return p ? `${p[3]}/${p[2]}/${p[1]}` : '—'; };
const H = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));

/** "12,90", "12.90", "R$ 1.234,56" → número; inválido → null. */
export function lerPreco(texto){
 let s = String(texto ?? '').replace(/R\$|\s/g, '');
 if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
 return /^\d{1,10}(\.\d{1,2})?$/.test(s) ? Number(s) : null;
}
const CAMPOS = `<div class="form-grid"><label>Validade da Gôndola<input type="date" name="validade_gondola" required data-nao-restaurar></label>
 <label>Preço da Gôndola (R$)<input name="preco_gondola" inputmode="decimal" autocomplete="off" placeholder="12,90" maxlength="16" required data-nao-restaurar></label></div>`;
function janela(id, html){
 document.getElementById(id)?.remove();
 const d = document.createElement('dialog'); d.id = id; d.className = 'dialog'; d.setAttribute('aria-labelledby', id + '-titulo'); d.innerHTML = html;
 document.body.append(d); d.addEventListener('close', () => d.remove(), { once:true });
 // Trocar de tela com a janela aberta não pode deixá-la por cima da outra tela.
 const sair = () => d.close(); addEventListener('hashchange', sair); d.addEventListener('close', () => removeEventListener('hashchange', sair), { once:true });
 return d;
}
function lerCampos(form, toast){
 const validade_gondola = form.elements.validade_gondola.value, preco_gondola = lerPreco(form.elements.preco_gondola.value);
 if (!/^\d{4}-\d{2}-\d{2}$/.test(validade_gondola)){ toast('Informe a validade da gôndola.', true); return null; }
 if (preco_gondola === null){ toast('Preço da gôndola inválido. Exemplo: 12,90.', true); return null; }
 return { validade_gondola, preco_gondola };
}
function preencher(form, r){
 form.elements.validade_gondola.value = String(r?.validade_gondola || '').slice(0, 10);
 form.elements.preco_gondola.value = r?.preco_gondola === null || r?.preco_gondola === undefined ? '' : Number(r.preco_gondola).toFixed(2).replace('.', ',');
}

/** Preço e validade da gôndola de UM registro. salvar(dados) grava; devolve true se gravou. */
export function abrirGondola({ registro, salvar, toast }){
 const tem = Boolean(registro.validade_gondola) || (registro.preco_gondola !== null && registro.preco_gondola !== undefined);
 const d = janela('gondola-dialog', `<form class="dialog-inner"><h2 id="gondola-dialog-titulo">Preço e validade da gôndola</h2>
  <p><strong>${H(registro.descricao || registro.ean || 'Produto')}</strong><br><span class="footer-hint">Lote ${H(registro.lote || 'não informado')} · Validade do produto ${data(registro.validade)}</span></p>
  ${CAMPOS}<p class="footer-hint">Com preço e validade, o produto entra no cestão automaticamente.</p>
  <div class="dialog-actions"><button type="button" class="btn-outline" data-fechar>Cancelar</button>${tem ? '<button type="button" class="btn-outline danger-text" data-limpar>Tirar do cestão</button>' : ''}<button type="submit" class="primary">Salvar</button></div></form>`);
 const form = d.querySelector('form'); preencher(form, registro);
 return new Promise(resolve => {
  let gravou = false;
  const enviar = async dados => { const bt = [...form.querySelectorAll('button')]; bt.forEach(b => { b.disabled = true; });
   try { await salvar(dados); gravou = true; d.close(); } catch (e) { toast(e.message, true); } finally { bt.forEach(b => { b.disabled = false; }); } };
  form.onsubmit = e => { e.preventDefault(); const dados = lerCampos(form, toast); if (dados) void enviar(dados); };
  d.querySelector('[data-fechar]').onclick = () => d.close();
  const limpar = d.querySelector('[data-limpar]'); if (limpar) limpar.onclick = () => void enviar({ limpar:true });
  d.addEventListener('close', () => resolve(gravou), { once:true });
  d.showModal(); form.elements.validade_gondola.focus();
 });
}

/** Janela "Item do Cestão" do Painel: lê o produto, pede validade e preço da gôndola, grava e fica pronta para o próximo.
 * buscar(codigo) → { descricao, itens }; salvar(id, dados); devolve quantos itens gravou ao fechar. */
export function abrirItemCestao({ buscar, salvar, abrirScannerEAN, toast }){
 const d = janela('cestao-dialog', `<div class="dialog-inner"><h2 id="cestao-dialog-titulo">Item do Cestão</h2>
  <form data-busca class="cestao-busca"><label>Código do produto<input name="codigo" inputmode="numeric" autocomplete="off" maxlength="20" placeholder="Bipe ou digite o EAN ou código interno" required data-nao-restaurar></label>
   <button type="submit" class="btn-outline">Buscar</button><button type="button" class="primary" data-camera>Ler com a câmera</button></form>
  <div data-achado aria-live="polite"><p class="footer-hint">Leia o produto para informar a validade e o preço da gôndola.</p></div>
  <form data-gravar hidden>${CAMPOS}<div class="dialog-actions"><button type="submit" class="primary">Salvar no cestão</button></div></form>
  <div data-feitos class="cestao-feitos" hidden><h3>Salvos agora</h3><ul></ul></div>
  <div class="dialog-actions"><button type="button" class="btn-outline" data-fechar>Fechar</button></div></div>`);
 const $ = s => d.querySelector(s), busca = $('[data-busca]'), codigo = busca.elements.codigo, achado = $('[data-achado]'), form = $('[data-gravar]');
 let itens = [], nome = '', total = 0, vez = 0, gravando = false;
 const escolhido = () => itens.length === 1 ? itens[0] : itens.find(i => i.id === achado.querySelector('input:checked')?.value);
 const linha = i => `Validade do produto ${data(i.validade)} · Lote ${H(i.lote || 'não informado')} · ${i.quantidade_pendente ? 'quantidade a conferir' : `${H(i.quantidade)} un.`} · ${i.estado === 'aprovado' ? 'Aprovado' : 'Pendente'}${noCestao(i) ? ` · <strong>já no cestão: ${data(i.validade_gondola)}, ${real(i.preco_gondola)}</strong>` : ''}`;
 const procurar = async () => {
  const cod = codigo.value.trim(); if (!cod || gravando) return;
  const v = ++vez; itens = []; form.hidden = true; achado.innerHTML = '<p class="footer-hint">Procurando…</p>';
  try {
   const r = await buscar(cod); if (v !== vez || !d.open) return;
   itens = r.itens || []; nome = r.descricao || cod;
   if (!itens.length){ achado.innerHTML = `<p class="notice warn" role="alert"><strong>${H(nome)}</strong><br>${r.descricao ? 'Este produto não está na Queima desta loja. Cadastre-o na Queima e leia de novo.' : 'Código não encontrado no catálogo nem na Queima desta loja.'}</p>`; codigo.select(); return; }
   achado.innerHTML = `<p><strong>${H(nome)}</strong></p>` + (itens.length === 1 ? `<p class="footer-hint">${linha(itens[0])}</p>`
    : `<fieldset class="cestao-lotes"><legend>${itens.length} lançamentos na Queima. Qual é o do cestão?</legend>${itens.map(i => `<label><input type="radio" name="cestao-item" value="${H(i.id)}"> <span>${linha(i)}</span></label>`).join('')}</fieldset>`);
   form.reset(); form.hidden = false;
   if (itens.length === 1){ preencher(form, itens[0]); form.elements.validade_gondola.focus(); } else achado.querySelector('input').focus();
  } catch (e) { if (v === vez && d.open) achado.innerHTML = `<p class="notice warn" role="alert">${H(e.message)}</p>`; }
 };
 achado.addEventListener('change', () => { const i = escolhido(); if (i) preencher(form, i); });
 busca.onsubmit = e => { e.preventDefault(); void procurar(); };
 $('[data-camera]').onclick = () => { try { abrirScannerEAN({ input:codigo, onDetected:ean => { codigo.value = ean; void procurar(); } }); } catch (e) { toast(e.message, true); } };
 form.onsubmit = async e => {
  e.preventDefault(); if (gravando) return;
  const i = escolhido(); if (!i) return toast('Escolha o lançamento da Queima.', true);
  const dados = lerCampos(form, toast); if (!dados) return;
  gravando = true; const bt = form.querySelector('[type=submit]'); bt.disabled = true;
  try {
   await salvar(i.id, dados); total++;
   const li = document.createElement('li'); li.textContent = `${nome} · ${data(dados.validade_gondola)} · ${real(dados.preco_gondola)}`; $('[data-feitos]').hidden = false; $('[data-feitos] ul').prepend(li);
   itens = []; form.reset(); form.hidden = true; busca.reset(); achado.innerHTML = '<p class="footer-hint">Salvo. Leia o próximo produto.</p>'; codigo.focus();
  } catch (err) { toast(err.message, true); } finally { gravando = false; bt.disabled = false; }
 };
 $('[data-fechar]').onclick = () => d.close();
 return new Promise(resolve => { d.addEventListener('close', () => resolve(total), { once:true }); d.showModal(); codigo.focus(); });
}
