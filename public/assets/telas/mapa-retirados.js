/* Tela "Itens tirados do mapa" (V185) — separada de app.js no mesmo padrão das outras telas.
 * Lista os lançamentos que saíram do mapa de validade porque o estoque do Procfit zerou
 * (motivo_exclusao = 'estoque_zerado'). A loja confere e então devolve ao mapa ou apaga do sistema. */
export function telaMapaRetirados(ctx, ...args) {
  const { $, H, confirmDialog, dataBR, dtBR, header, request, table, toast, urlWithLoja } = ctx;
  return abrir(...args);

  async function abrir(){
    $('#content').innerHTML = header('Itens tirados do mapa',
      'Produtos que saíram do mapa de validade porque o estoque do Procfit zerou. Confira na loja: se realmente não houver mais, apague do sistema; se ainda houver, devolva ao mapa.')
      + `<section class="card card-pad"><p id="mr-contagem" class="footer-hint"></p><div id="mr-tabela"></div></section>`;
    await carregar();
  }

  async function carregar(){
    let registros = [];
    try { registros = (await request(urlWithLoja('/mapas/retirados-estoque'))).registros || []; }
    catch (e) { return toast(e?.message || 'Não foi possível carregar os itens.', true); }
    $('#mr-contagem').textContent = registros.length
      ? `${registros.length} item(ns) tirado(s) do mapa por estoque zerado.`
      : 'Nenhum item tirado do mapa por estoque zerado no momento.';
    $('#mr-tabela').innerHTML = registros.length ? table(
      ['Produto / EAN', 'Código interno', 'Mapa', 'Lote', 'Validade', 'Qtd', 'Saiu em', 'Ações'],
      registros.map(r => `<tr>
        <td><strong>${H(r.descricao || r.ean)}</strong><span class="second">${H(r.ean)}</span></td>
        <td>${H(r.codigoInterno)}</td>
        <td>${H(r.mapa_nome)}${r.tipo_mapa && r.tipo_mapa !== 'funcionario' ? ` <span class="second">${H(r.tipo_mapa)}</span>` : ''}</td>
        <td>${H(r.lote)}</td><td>${dataBR(r.validade)}</td><td>${H(r.quantidade)}</td><td>${dtBR(r.excluido_em)}</td>
        <td class="row-actions">
          <button type="button" class="action-link" data-voltar="${H(r.id)}">Devolver ao mapa</button>
          <button type="button" class="action-link danger-text" data-apagar="${H(r.id)}">Apagar do sistema</button>
        </td></tr>`)) : '';
    $('#mr-tabela').onclick = aoClicar;
  }

  async function aoClicar(e){
    const voltar = e.target.closest('[data-voltar]'), apagar = e.target.closest('[data-apagar]');
    if (voltar) return acao('/mapas/retirados-estoque/voltar', voltar.dataset.voltar, 'Devolver este item ao mapa de validade?', 'Item devolvido ao mapa.');
    if (apagar) {
      if (!await confirmDialog('Apagar do sistema', 'Apagar este item de vez? Ele sai do sistema e não poderá mais ser devolvido ao mapa.')) return;
      return acao('/mapas/retirados-estoque/apagar', apagar.dataset.apagar, null, 'Item apagado do sistema.');
    }
  }

  async function acao(rota, id, pergunta, ok){
    if (pergunta && !await confirmDialog('Confirmar', pergunta)) return;
    try { await request(urlWithLoja(rota), { method:'POST', body:{ id } }); toast(ok); await carregar(); }
    catch (e) { toast(e?.message || 'Não foi possível concluir a ação.', true); }
  }
}
