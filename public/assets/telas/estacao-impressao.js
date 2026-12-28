/* Estação de impressão (V186): aba aberta no computador (com a impressora no cabo) que recebe as folhas
 * enviadas do celular e imprime. Fica consultando a fila da loja; imprime no clique ou sozinha, se ligado. */
import { imprimirFolha } from './retirada.js';

export function telaEstacaoImpressao(ctx){
  const { $, H, header, request, state, toast, urlWithLoja } = ctx;
  const loja = String(state.user?.loja || state.loja || '');
  const dataBR = iso => { try { return new Date(iso).toLocaleDateString('pt-BR', { timeZone:'America/Sao_Paulo' }); } catch { return ''; } };
  const horaBR = iso => { try { return new Date(iso).toLocaleTimeString('pt-BR', { timeZone:'America/Sao_Paulo', hour:'2-digit', minute:'2-digit' }); } catch { return ''; } };
  const AUTO = 'rv-estacao-auto';
  let imprimindo = false;

  $('#content').innerHTML = header('Estação de impressão',
    'Deixe esta aba aberta no computador ligado à impressora. As folhas enviadas do celular (Imprimir Retirada → "Enviar para o PC") aparecem aqui e são impressas.')
    + `<section class="card card-pad">
        <label class="rom-field" style="flex-direction:row;align-items:center;gap:8px">
          <input type="checkbox" id="est-auto"> Imprimir automaticamente quando chegar (sai direto, sem clicar)
        </label>
        <div class="form-actions"><button type="button" class="btn-outline" id="est-teste" data-icon-keep-label>Imprimir folha de teste</button></div>
        <p class="footer-hint" id="est-status">Aguardando folhas…</p>
        <details class="card card-pad" style="margin:10px 0">
          <summary><strong>Escolher a impressora e imprimir direto, sem confirmar cada folha</strong></summary>
          <p class="footer-hint">O navegador não deixa esta tela escolher a impressora nem pular a janela de impressão sozinho. Para sair direto na impressora que você quiser, configure o Chrome uma vez (Windows):</p>
          <ol class="footer-hint" style="padding-left:18px;line-height:1.7">
            <li><strong>Escolha a impressora</strong> deixando ela como <strong>padrão do Windows</strong>: Configurações → Bluetooth e dispositivos → Impressoras e scanners → desligue "Permitir que o Windows gerencie minha impressora padrão" → clique na impressora do cabo → <strong>Definir como padrão</strong>.</li>
            <li><strong>Ligue a impressão direta no Chrome</strong>: clique com o botão direito no atalho do Chrome → Propriedades → no campo "Destino", no fim (depois das aspas, com um espaço) adicione <code>--kiosk-printing</code> → OK.</li>
            <li>Feche o Chrome e abra de novo <strong>por esse atalho</strong>, entre no site, abra esta Estação e marque "Imprimir automaticamente".</li>
          </ol>
          <p class="footer-hint">Pronto: cada folha sai direto na impressora padrão, sem a janela de confirmação. Para trocar de impressora depois, basta mudar a padrão do Windows. Use o botão "Imprimir folha de teste" acima para conferir.</p>
        </details>
        <div id="est-pendentes"></div>
        <h3 style="margin-top:18px">Últimas impressas</h3>
        <div id="est-recentes"></div>
      </section>`;

  const auto = $('#est-auto');
  auto.checked = localStorage.getItem(AUTO) === '1';
  auto.onclick = () => { localStorage.setItem(AUTO, auto.checked ? '1' : '0'); if (auto.checked) tick(); };
  // Folha de teste: confirma se a impressão direta (kiosk-printing) está funcionando, sem precisar enviar do celular.
  $('#est-teste').onclick = () => imprimirFolha('romaneios', [{ romaneio:'000000', destino:'TESTE', volumes:1 }], { loja, H, data:dataBR(new Date().toISOString()) });

  const cardJob = (j, acoes) => `<div class="notice" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
      <span><strong>${j.tipo === 'malotes' ? 'Malotes' : 'Romaneios'}</strong> · ${j.itens} item(ns)${j.de ? ` · de ${H(j.de)}` : ''} · ${dataBR(j.criado_em)} ${horaBR(j.criado_em)}${j.concluido_em ? ` · impressa ${horaBR(j.concluido_em)}` : ''}</span>
      <span class="form-actions">${acoes}</span></div>`;

  async function carregar(){
    let dados;
    try { dados = await request(urlWithLoja('/impressao/fila')); }
    catch (e) { $('#est-status').textContent = `Sem conexão com a fila: ${e?.message || 'tente de novo'}.`; return null; }
    const pend = dados.pendentes || [], rec = dados.recentes || [];
    $('#est-status').textContent = pend.length ? `${pend.length} folha(s) na fila.` : 'Aguardando folhas…';
    $('#est-pendentes').innerHTML = pend.map(j => cardJob(j,
      `<button type="button" class="primary" data-imp="${H(j.id)}" data-icon-keep-label>Imprimir</button>
       <button type="button" class="btn-outline danger" data-cancel="${H(j.id)}" data-icon-keep-label>Cancelar</button>`)).join('') || '<p class="footer-hint">Nada pendente.</p>';
    $('#est-recentes').innerHTML = rec.map(j => cardJob(j,
      `<button type="button" class="btn-outline" data-reimp="${H(j.id)}" data-icon-keep-label>Imprimir de novo</button>`)).join('') || '<p class="footer-hint">Nenhuma ainda.</p>';
    $('#est-pendentes').onclick = $('#est-recentes').onclick = aoClicar(pend, rec);
    return { pend, rec };
  }

  const aoClicar = (pend, rec) => async e => {
    const imp = e.target.closest('[data-imp]'), reimp = e.target.closest('[data-reimp]'), cancel = e.target.closest('[data-cancel]');
    if (imp){ const j = pend.find(x => x.id === imp.dataset.imp); if (j) await imprimirEConcluir(j); return; }
    if (reimp){ const j = rec.find(x => x.id === reimp.dataset.reimp); if (j) await imprimirFolha(j.tipo, j.payload?.itens || [], { loja, H, data:dataBR(j.criado_em) }); return; }
    if (cancel){
      try { await request(urlWithLoja('/impressao/cancelar'), { method:'POST', body:{ id:cancel.dataset.cancel } }); toast('Folha cancelada.'); await carregar(); }
      catch (err) { toast(err.message || 'Não foi possível cancelar.', true); }
    }
  };

  async function imprimirEConcluir(j){
    if (imprimindo) return;
    imprimindo = true;
    try {
      await imprimirFolha(j.tipo, j.payload?.itens || [], { loja, H, data:dataBR(j.criado_em) });
      await request(urlWithLoja('/impressao/concluir'), { method:'POST', body:{ id:j.id } });
    } catch (err) { toast(err.message || 'Falha ao imprimir.', true); }
    finally { imprimindo = false; }
    await carregar();
  }

  // Laço de consulta: para sozinho quando a tela sai do ar (troca de menu).
  async function tick(){
    if (!document.getElementById('est-pendentes')) return;        // saiu da Estação: encerra o laço
    const dados = await carregar();
    if (dados && auto.checked && !imprimindo && dados.pend.length) await imprimirEConcluir(dados.pend[0]);
    if (!document.getElementById('est-pendentes')) return;
    setTimeout(tick, 5000);
  }
  tick();
}
