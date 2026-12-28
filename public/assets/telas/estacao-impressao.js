/* Estação de impressão (V186): aba aberta no computador (com a impressora no cabo) que recebe o que foi
 * enviado da loja e imprime. Duas abas (V188): "Retirada" (folhas de romaneios/malotes) e "Fila de
 * impressão" (PDFs enviados por upload, do celular ou do PC). Consulta a fila e imprime no clique ou sozinha. */
import { imprimirFolha } from './retirada.js';

export function telaEstacaoImpressao(ctx){
  const { $, H, header, request, state, toast, urlWithLoja } = ctx;
  const loja = String(state.user?.loja || state.loja || '');
  const dataBR = iso => { try { return new Date(iso).toLocaleDateString('pt-BR', { timeZone:'America/Sao_Paulo' }); } catch { return ''; } };
  const horaBR = iso => { try { return new Date(iso).toLocaleTimeString('pt-BR', { timeZone:'America/Sao_Paulo', hour:'2-digit', minute:'2-digit' }); } catch { return ''; } };
  const AUTO = 'rv-estacao-auto';
  const MAX_PDF = 3 * 1024 * 1024;
  let imprimindo = false;

  $('#content').innerHTML = header('Estação de impressão',
    'Deixe esta aba aberta no computador ligado à impressora. O que for enviado (folhas de Retirada ou PDFs) aparece aqui e é impresso.')
    + `<section id="est-root" class="card card-pad">
        <label class="rom-field" style="flex-direction:row;align-items:center;gap:8px">
          <input type="checkbox" id="est-auto"> Imprimir automaticamente quando chegar (sai direto, sem clicar)
        </label>
        <div class="form-actions"><button type="button" class="btn-outline" id="est-teste" data-icon-keep-label>Imprimir folha de teste</button></div>
        <p class="footer-hint" id="est-status">Aguardando…</p>
        <details class="card card-pad" style="margin:10px 0">
          <summary><strong>Escolher a impressora e imprimir direto, sem confirmar cada folha</strong></summary>
          <p class="footer-hint">O navegador não deixa esta tela escolher a impressora nem pular a janela de impressão sozinho. Para sair direto na impressora que você quiser, configure o Chrome uma vez (Windows):</p>
          <ol class="footer-hint" style="padding-left:18px;line-height:1.7">
            <li><strong>Escolha a impressora</strong> deixando ela como <strong>padrão do Windows</strong>: Configurações → Bluetooth e dispositivos → Impressoras e scanners → desligue "Permitir que o Windows gerencie minha impressora padrão" → clique na impressora do cabo → <strong>Definir como padrão</strong>.</li>
            <li><strong>Ligue a impressão direta no Chrome</strong>: clique com o botão direito no atalho do Chrome → Propriedades → no campo "Destino", no fim (depois das aspas, com um espaço) adicione <code>--kiosk-printing</code> → OK.</li>
            <li>Feche o Chrome e abra de novo <strong>por esse atalho</strong>, entre no site, abra esta Estação e marque "Imprimir automaticamente".</li>
          </ol>
          <p class="footer-hint">Pronto: cada folha/PDF sai direto na impressora padrão, sem a janela de confirmação. Para trocar de impressora depois, basta mudar a padrão do Windows. Use "Imprimir folha de teste" para conferir.</p>
        </details>
        <div class="seg" role="tablist" style="display:flex;gap:6px;margin:10px 0">
          <button type="button" class="btn-outline" data-tab="retirada" data-icon-keep-label>Retirada</button>
          <button type="button" class="btn-outline" data-tab="fila" data-icon-keep-label>Fila de impressão</button>
        </div>
        <div id="est-retirada">
          <div id="ret-pend"></div>
          <h3 style="margin-top:14px">Últimas impressas</h3><div id="ret-rec"></div>
        </div>
        <div id="est-fila" hidden>
          <div class="form-actions"><button type="button" class="primary" id="est-upload" data-icon-keep-label>Enviar PDF para a fila</button>
            <input type="file" id="est-pdf" accept="application/pdf,.pdf" hidden></div>
          <p class="footer-hint">Envie NF-e, romaneio inverso ou qualquer PDF (até 3 MB). Funciona pelo celular e pelo PC.</p>
          <div id="fila-pend"></div>
          <h3 style="margin-top:14px">Últimos impressos</h3><div id="fila-rec"></div>
        </div>
      </section>`;

  const auto = $('#est-auto');
  auto.checked = localStorage.getItem(AUTO) === '1';
  auto.onclick = () => { localStorage.setItem(AUTO, auto.checked ? '1' : '0'); if (auto.checked) tick(); };
  $('#est-teste').onclick = () => imprimirFolha('romaneios', [{ romaneio:'000000', destino:'TESTE', volumes:1 }], { loja, H, data:dataBR(new Date().toISOString()) });

  // Abas Retirada / Fila de impressão.
  $('#est-root').querySelector('.seg').onclick = e => {
    const b = e.target.closest('[data-tab]'); if (!b) return;
    const fila = b.dataset.tab === 'fila';
    $('#est-fila').hidden = !fila; $('#est-retirada').hidden = fila;
  };

  // Upload de PDF: lê o arquivo e manda pra fila (vale no celular e no PC).
  $('#est-upload').onclick = () => $('#est-pdf').click();
  $('#est-pdf').onchange = async e => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    if (!/\.pdf$/i.test(file.name)) return toast('Envie um arquivo PDF.', true);
    if (file.size > MAX_PDF) return toast('PDF grande demais (máx. 3 MB).', true);
    toast('Enviando PDF…');
    try {
      const dados = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).replace(/^data:[^,]*,/, '')); fr.onerror = () => rej(new Error('Falha ao ler o arquivo.')); fr.readAsDataURL(file); });
      await request(urlWithLoja('/impressao/documento'), { method:'POST', body:{ nome:file.name, tamanho:file.size, dados } });
      toast('PDF enviado para a fila.'); await carregar();
    } catch (err) { toast(err.message || 'Não foi possível enviar o PDF.', true); }
  };

  const titulo = j => j.tipo === 'malotes' ? 'Malotes' : j.tipo === 'documento' ? 'Documento' : 'Romaneios';
  const detalhe = j => j.tipo === 'documento' ? H(j.nome || 'PDF') : `${j.itens} item(ns)`;
  const cardJob = (j, acoes) => `<div class="notice" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
      <span><strong>${titulo(j)}</strong> · ${detalhe(j)}${j.de ? ` · de ${H(j.de)}` : ''} · ${dataBR(j.criado_em)} ${horaBR(j.criado_em)}${j.concluido_em ? ` · impresso ${horaBR(j.concluido_em)}` : ''}</span>
      <span class="form-actions">${acoes}</span></div>`;
  const botoesPend = id => `<button type="button" class="primary" data-imp="${H(id)}" data-icon-keep-label>Imprimir</button>
       <button type="button" class="btn-outline danger" data-cancel="${H(id)}" data-icon-keep-label>Cancelar</button>`;
  const botaoRec = id => `<button type="button" class="btn-outline" data-reimp="${H(id)}" data-icon-keep-label>Imprimir de novo</button>`;

  let todos = { pend:[], rec:[] };
  async function carregar(){
    let dados;
    try { dados = await request(urlWithLoja('/impressao/fila')); }
    catch (e) { $('#est-status').textContent = `Sem conexão com a fila: ${e?.message || 'tente de novo'}.`; return null; }
    const pend = dados.pendentes || [], rec = dados.recentes || [];
    todos = { pend, rec };
    $('#est-status').textContent = pend.length ? `${pend.length} na fila para imprimir.` : 'Aguardando…';
    const bloco = (lista, botao, vazio) => lista.map(j => cardJob(j, botao(j.id))).join('') || `<p class="footer-hint">${vazio}</p>`;
    const doc = j => j.tipo === 'documento', folha = j => !doc(j);
    $('#ret-pend').innerHTML = bloco(pend.filter(folha), botoesPend, 'Nada pendente.');
    $('#ret-rec').innerHTML = bloco(rec.filter(folha), botaoRec, 'Nenhuma ainda.');
    $('#fila-pend').innerHTML = bloco(pend.filter(doc), botoesPend, 'Nenhum PDF pendente.');
    $('#fila-rec').innerHTML = bloco(rec.filter(doc), botaoRec, 'Nenhum ainda.');
    return { pend, rec };
  }

  $('#est-root').addEventListener('click', async e => {
    const imp = e.target.closest('[data-imp]'), reimp = e.target.closest('[data-reimp]'), cancel = e.target.closest('[data-cancel]');
    if (imp){ const j = todos.pend.find(x => x.id === imp.dataset.imp); if (j) await imprimirEConcluir(j); return; }
    if (reimp){ const j = todos.rec.find(x => x.id === reimp.dataset.reimp); if (j) await imprimir(j); return; }
    if (cancel){
      try { await request(urlWithLoja('/impressao/cancelar'), { method:'POST', body:{ id:cancel.dataset.cancel } }); toast('Cancelado.'); await carregar(); }
      catch (err) { toast(err.message || 'Não foi possível cancelar.', true); }
    }
  });

  // Imprime um item da fila: folha de Retirada (gerada aqui) ou PDF enviado (baixado e impresso).
  async function imprimir(j){
    if (j.tipo === 'documento') return imprimirDocumento(j);
    return imprimirFolha(j.tipo, j.payload?.itens || [], { loja, H, data:dataBR(j.criado_em) });
  }
  async function imprimirDocumento(j){
    const base = urlWithLoja('/impressao/arquivo');
    const info = await request(base + (base.includes('?') ? '&' : '?') + 'id=' + encodeURIComponent(j.id));
    const resp = await fetch(info.url);
    if (!resp.ok) throw new Error('Não foi possível baixar o PDF.');
    const burl = URL.createObjectURL(await resp.blob());
    await new Promise(res => {
      const ifr = document.createElement('iframe');
      ifr.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0';
      const limpar = () => { ifr.remove(); URL.revokeObjectURL(burl); res(); };
      window.addEventListener('afterprint', limpar, { once:true });
      ifr.onload = () => { try { ifr.contentWindow.focus(); ifr.contentWindow.print(); } catch { window.print(); } };
      setTimeout(() => { if (document.body.contains(ifr)) limpar(); }, 60000);   // trava: não deixa o iframe preso
      ifr.src = burl; document.body.append(ifr);
    });
  }

  async function imprimirEConcluir(j){
    if (imprimindo) return;
    imprimindo = true;
    try {
      await imprimir(j);
      await request(urlWithLoja('/impressao/concluir'), { method:'POST', body:{ id:j.id } });
    } catch (err) { toast(err.message || 'Falha ao imprimir.', true); }
    finally { imprimindo = false; }
    await carregar();
  }

  // Laço de consulta: para sozinho quando a tela sai do ar (troca de menu).
  async function tick(){
    if (!document.getElementById('est-root')) return;
    const dados = await carregar();
    if (dados && auto.checked && !imprimindo && dados.pend.length) await imprimirEConcluir(dados.pend[0]);
    if (!document.getElementById('est-root')) return;
    setTimeout(tick, 5000);
  }
  tick();
}
