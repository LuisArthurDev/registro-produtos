/* Imprimir Retirada (V172): monta à mão a folha "Retirada de Loja" (2 vias A4). São dois documentos separados:
 *  - Romaneios: romaneio, destino e volumes;
 *  - Malotes: cor, lacre e destino, todos obrigatórios e impressos (as 2 vias numa folha só, para destacar).
 * O rascunho fica só neste aparelho (localStorage, por loja e pessoa): nada vai para o servidor. */

/** Linhas da tabela numa via (preenche a folha A4 até as assinaturas). */
export const LINHAS_RETIRADA = 32;
/** Malotes que cabem em meia folha: até aqui as 2 vias saem numa A4 só, com corte no meio para destacar. */
export const LINHAS_MEIA_FOLHA = 10;
export const CORES = ['Amarelo','Azul','Branco','Cinza','Laranja','Preto','Rosa','Roxo','Verde','Vermelho'];

/* O estilo vai junto com a folha: um app.css antigo no cache do navegador não muda a impressão. */
export const ESTILO_RETIRADA = `
@media screen{#ret-print{display:none!important}}
@media print{
 @page{size:A4 portrait;margin:8mm}
 html,body.ret-imprimindo{background:#fff!important;margin:0!important;padding:0!important;min-width:0!important;width:auto!important;height:auto!important;overflow:visible!important;display:block!important}
 body.ret-imprimindo>*:not(#ret-print){display:none!important}
 body.ret-imprimindo #ret-print{display:block!important;color:#000;background:#fff;font:12px Arial,Helvetica,sans-serif}
 #ret-print .ret-via{display:flex;flex-direction:column;gap:5px;box-sizing:border-box;min-height:278mm;height:auto;overflow:visible}
 #ret-print .ret-corte+.ret-via{break-before:page}
 #ret-print .ret-meia .ret-via{min-height:0;height:134mm;gap:4px}
 #ret-print .ret-meia .ret-corte+.ret-via{break-before:auto}
 #ret-print .ret-corte{height:0}
 #ret-print .ret-meia .ret-corte{border-top:1px dashed #000;height:0;margin:4mm 0}
 #ret-print .ret-topo{display:flex;align-items:center;gap:14px}
 #ret-print .ret-topo img{height:17mm}
 #ret-print .ret-titulo{display:flex;flex-direction:column;font-size:13px}
 #ret-print .ret-titulo strong{font-size:17px}
 #ret-print table{width:100%;border-collapse:collapse;table-layout:fixed}
 #ret-print th,#ret-print td{border:1px solid #000!important;padding:2px 6px!important;height:auto!important;line-height:1.4!important;font-size:12px!important;letter-spacing:0!important;text-transform:none!important;color:#000!important;text-align:center;vertical-align:middle;min-width:0!important;background:#fff;overflow-wrap:anywhere}
 #ret-print .ret-cab th,#ret-print .ret-cab td{height:9mm!important;font-size:13px!important}
 #ret-print .ret-cab th{text-align:left;font-weight:700!important;background:#e6e6e6!important;white-space:nowrap}
 #ret-print .ret-itens thead{display:table-header-group}
 #ret-print .ret-itens tfoot{display:table-row-group}
 #ret-print .ret-itens tr{break-inside:avoid}
 #ret-print .ret-itens tbody td{height:6mm!important;padding-top:0!important;padding-bottom:0!important}
 #ret-print .ret-itens thead th,#ret-print .ret-itens tfoot th{font-weight:700!important;background:#e6e6e6!important}
 #ret-print .ret-itens tfoot th:first-child{text-align:right}
 #ret-print .ret-assin{margin-top:auto;padding-top:12mm;display:flex;justify-content:space-between;align-items:flex-end;gap:12px;font-size:11px;text-align:center;break-inside:avoid}
 #ret-print .ret-assin>div{flex:1;display:flex;flex-direction:column;gap:3px}
 #ret-print .ret-assin span{border-top:1px solid #000;height:10mm}
 #ret-print .ret-carimbo{border:1px solid #000;height:22mm;justify-content:flex-end;padding-bottom:3px}
 #ret-print .ret-meia .ret-topo img{height:12mm}
 #ret-print .ret-meia .ret-cab th,#ret-print .ret-meia .ret-cab td{height:7mm!important}
 #ret-print .ret-meia .ret-assin{padding-top:3mm}
 #ret-print .ret-meia .ret-carimbo{height:18mm}
}`;

const limpo = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const exigir = (v, nome) => { const t = limpo(v); if (!t) throw new Error(`Informe ${nome}.`); return t; };

/** Cor, lacre e destino são obrigatórios; o lacre não se repete na mesma folha. */
export function lerMalote(dados, malotes){
 const m = { cor:exigir(dados.cor, 'a cor do malote'), lacre:exigir(dados.lacre, 'o lacre do malote'), destino:exigir(dados.destino, 'o destino do malote') };
 if (malotes.some(x => x.lacre.toUpperCase() === m.lacre.toUpperCase())) throw new Error(`Já existe um malote com o lacre ${m.lacre}.`);
 return m;
}
export function lerRomaneio(dados, romaneios){
 const r = { romaneio:exigir(dados.romaneio, 'o número do romaneio'), destino:exigir(dados.destino, 'o destino do romaneio'), volumes:Number(dados.volumes) };
 if (!/^\d{1,15}$/.test(r.romaneio)) throw new Error('Romaneio: use só números.');
 if (!Number.isInteger(r.volumes) || r.volumes < 1 || r.volumes > 9999) throw new Error('Volumes: informe um número de 1 a 9999.');
 if (romaneios.some(x => x.romaneio === r.romaneio)) throw new Error(`O romaneio ${r.romaneio} já está na lista.`);
 return r;
}

/** O que muda entre as duas folhas: título, colunas (com a largura), células de cada item e o total. */
const FOLHAS = {
 romaneios:{ titulo:'RETIRADA DE LOJA', total:'TOTAL DE VOLUMES:', soma:l => l.reduce((s, r) => s + r.volumes, 0),
  colunas:[['Produto',28],['DESTINO',34],['TIPO DE VOL.',20],['VOLUME',18]], celulas:r => [r.romaneio, r.destino, 'Caixa', r.volumes] },
 malotes:{ titulo:'RETIRADA DE LOJA — MALOTES', total:'TOTAL DE MALOTES:', soma:l => l.length,
  colunas:[['COR DO MALOTE',28],['LACRE',28],['DESTINO',30],['VOLUME',14]], celulas:m => [m.cor, m.lacre, m.destino, 1] }
};
export function folhaRetirada(tipo, itens, { loja, data, H }){
 const f = FOLHAS[tipo], linha = c => `<tr>${c.map(x => `<td>${x}</td>`).join('')}</tr>`;
 const meia = tipo === 'malotes' && itens.length <= LINHAS_MEIA_FOLHA;
 const corpo = itens.map(i => linha(f.celulas(i).map(H))).join('') + linha(['&nbsp;','','','']).repeat(Math.max(0, (meia ? LINHAS_MEIA_FOLHA : LINHAS_RETIRADA) - itens.length));
 const via = nome => `<div class="ret-via">
  <div class="ret-topo"><img src="/assets/logo-retirada.jpg" alt=""><div class="ret-titulo"><strong>${f.titulo}</strong><small>${H(nome)}</small></div></div>
  <table class="ret-cab"><colgroup><col style="width:11%"><col style="width:17%"><col style="width:18%"><col style="width:54%"></colgroup>
   <tr><th>DATA:</th><td>${H(data)}</td><th>RETIRADO POR:</th><td></td></tr>
   <tr><th>LOJA:</th><td>${H(loja)}</td><th>PLACA:</th><td></td></tr></table>
  <table class="ret-itens"><colgroup>${f.colunas.map(([, l]) => `<col style="width:${l}%">`).join('')}</colgroup>
   <thead><tr>${f.colunas.map(([n]) => `<th>${n}</th>`).join('')}</tr></thead><tbody>${corpo}</tbody>
   <tfoot><tr><th colspan="3">${f.total}</th><th>${f.soma(itens)}</th></tr></tfoot></table>
  <div class="ret-assin"><div><span></span>Responsável pela Liberação - Lj</div><div class="ret-carimbo" aria-label="Espaço para o carimbo da loja"></div><div><span></span>Assinatura do Motorista</div></div></div>`;
 return `<style>${ESTILO_RETIRADA}</style><div${meia ? ' class="ret-meia"' : ''}>${via('1ª via')}<div class="ret-corte"></div>${via('2ª via')}</div>`;
}

/** V186: injeta a folha e manda imprimir; resolve quando a impressão termina. Usada aqui e na Estação de impressão. */
export function imprimirFolha(tipo, itens, { loja, data, H }){
 return new Promise(resolve => {
  document.querySelector('#ret-print')?.remove();
  const el = document.createElement('div'); el.id = 'ret-print';
  el.innerHTML = folhaRetirada(tipo, itens, { loja, H, data });
  document.body.append(el); document.body.classList.add('ret-imprimindo');
  window.addEventListener('afterprint', () => { document.body.classList.remove('ret-imprimindo'); el.remove(); resolve(); }, { once:true });
  const img = el.querySelector('img'), ir = () => setTimeout(() => window.print(), 50);   // espera o logo carregar
  if (img.complete) ir(); else { img.onload = ir; img.onerror = ir; }
 });
}

export function telaRetirada(ctx){
 const { $, H, confirmDialog, header, request, state, table, toast, urlWithLoja } = ctx;
 const loja = String(state.user?.loja || state.loja || ''), CHAVE = `rv-retirada-${loja}-${state.user?.id || ''}`;
 let r = { romaneios:[], malotes:[] };
 try { const v = JSON.parse(localStorage.getItem(CHAVE) || 'null'); if (Array.isArray(v?.malotes) && Array.isArray(v?.romaneios)) r = v; } catch { /* rascunho ilegível: começa vazio */ }

 const rodape = (tipo, texto) => `<div id="ret-lista-${tipo}" class="ret-lista"></div><div class="ret-rodape"><strong id="ret-total-${tipo}" aria-live="polite"></strong>
  <div class="form-actions"><button type="button" class="primary" data-ret-imprimir="${tipo}">${texto}</button>
   <button type="button" class="btn-outline" data-ret-enviar="${tipo}" data-icon-keep-label>Enviar para o PC</button>
   <button type="button" class="btn-outline danger" data-ret-limpar="${tipo}">Limpar lista</button></div></div>`;
 $('#content').innerHTML = header('Imprimir Retirada','Romaneios e malotes saem em folhas separadas, sempre em 2 vias.') + `<div id="ret-root" class="rom-root">
 <section class="card card-pad rom-card"><h2>Romaneios</h2>
  <form data-ret-form="romaneios" class="ret-form" autocomplete="off">
   <label class="rom-field">Romaneio<input name="romaneio" inputmode="numeric" maxlength="15" required></label>
   <label class="rom-field">Destino<input name="destino" maxlength="60" required></label>
   <label class="rom-field">Volumes<input name="volumes" type="number" inputmode="numeric" min="1" max="9999" step="1" value="1" required></label>
   <button class="btn-outline" type="submit" data-icon-keep-label>Adicionar romaneio</button></form>${rodape('romaneios', 'Imprimir romaneios')}</section>
 <section class="card card-pad rom-card"><h2>Malotes</h2>
  <form data-ret-form="malotes" class="ret-form" autocomplete="off">
   <label class="rom-field">Cor do malote<input name="cor" list="ret-cores" maxlength="30" required></label>
   <label class="rom-field">Lacre<input name="lacre" maxlength="30" required></label>
   <label class="rom-field">Destino<input name="destino" maxlength="60" required></label>
   <button class="btn-outline" type="submit" data-icon-keep-label>Adicionar malote</button>
   <datalist id="ret-cores">${CORES.map(c => `<option value="${c}">`).join('')}</datalist></form>${rodape('malotes', 'Imprimir malotes')}</section></div>`;

 function desenhar(){
  const excluir = (tipo, i, nome) => `<td class="row-actions"><button type="button" class="action-link danger-text" data-ret-excluir="${tipo}" data-i="${i}" title="Excluir ${H(nome)}">Excluir</button></td>`;
  const linhas = {
   romaneios:table(['Romaneio','Destino','Volumes','Ações'], r.romaneios.map((x, i) => `<tr><td>${H(x.romaneio)}</td><td>${H(x.destino)}</td><td>${H(x.volumes)}</td>${excluir('romaneios', i, `romaneio ${x.romaneio}`)}</tr>`)),
   malotes:table(['Cor','Lacre','Destino','Ações'], r.malotes.map((m, i) => `<tr><td>${H(m.cor)}</td><td>${H(m.lacre)}</td><td>${H(m.destino)}</td>${excluir('malotes', i, `malote ${m.lacre}`)}</tr>`))
  };
  for (const tipo of ['romaneios','malotes']){
   const vazio = !r[tipo].length;
   $(`#ret-lista-${tipo}`).innerHTML = vazio ? '' : linhas[tipo];
   $(`#ret-total-${tipo}`).textContent = tipo === 'malotes' ? `${r.malotes.length} malote(s)` : `${r.romaneios.length} romaneio(s) · ${FOLHAS.romaneios.soma(r.romaneios)} volume(s)`;
   document.querySelector(`[data-ret-imprimir="${tipo}"]`).disabled = vazio;
   document.querySelector(`[data-ret-enviar="${tipo}"]`).disabled = vazio;
   document.querySelector(`[data-ret-limpar="${tipo}"]`).hidden = vazio;
  }
 }
 const salvar = () => { try { localStorage.setItem(CHAVE, JSON.stringify(r)); } catch { /* sem storage: vale só nesta tela */ } desenhar(); };

 const raiz = $('#ret-root');
 raiz.addEventListener('submit', e => {
  const f = e.target.closest('[data-ret-form]'); if (!f) return;
  e.preventDefault(); const tipo = f.dataset.retForm, campos = Object.fromEntries(new FormData(f));
  try { r[tipo].push(tipo === 'malotes' ? lerMalote(campos, r.malotes) : lerRomaneio(campos, r.romaneios)); }
  catch (err) { return toast(err.message, true); }
  const { destino } = campos; f.reset(); f.elements.destino.value = destino;         // o destino costuma repetir
  salvar(); f.querySelector('input').focus();
 });
 raiz.addEventListener('click', async e => {
  const x = e.target.closest('[data-ret-excluir]'), l = e.target.closest('[data-ret-limpar]'), p = e.target.closest('[data-ret-imprimir]'), v = e.target.closest('[data-ret-enviar]');
  if (x){ r[x.dataset.retExcluir].splice(Number(x.dataset.i), 1); return salvar(); }
  if (l && await confirmDialog('Limpar lista', `Apagar todos os ${l.dataset.retLimpar} desta folha?`)){ r[l.dataset.retLimpar] = []; salvar(); }
  if (p && !p.disabled) imprimir(p.dataset.retImprimir);
  if (v && !v.disabled) enviarPc(v.dataset.retEnviar);
 });
 function imprimir(tipo){
  imprimirFolha(tipo, r[tipo], { loja, H, data:new Date().toLocaleDateString('pt-BR', { timeZone:'America/Sao_Paulo' }) });
 }
 // V186: manda a folha para a fila do PC; a aba "Estação de impressão" aberta no computador imprime.
 async function enviarPc(tipo){
  if (!r[tipo].length) return;
  try {
   const d = await request(urlWithLoja('/impressao/enviar'), { method:'POST', body:{ tipo, itens:r[tipo] } });
   toast(`Folha de ${tipo === 'malotes' ? 'malotes' : 'romaneios'} enviada para o PC (${d.pendentes} na fila). Abra a "Estação de impressão" no computador.`);
  } catch (err) { toast(err.message || 'Não foi possível enviar para o PC.', true); }
 }
 desenhar();
}
