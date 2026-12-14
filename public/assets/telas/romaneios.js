/* V100 — Conferência de Romaneio ao vivo (Painel Conferente).
 * O celular registra romaneio, volumes e itens; o programa ponte no PC lança no Procfit
 * ("Conferencia de Rom. Transf (Checkout)"), finaliza com Ctrl+G e o romaneio volta com o selo
 * "Finalizado" ou "Diverg.". A tela se atualiza sozinha a cada 3 s enquanto estiver aberta. */
export const ETIQUETA_F1 = /^L\d{10}$/i;
export const modoDoCodigo = codigo => ETIQUETA_F1.test(String(codigo||'').trim()) ? 'F1' : 'F2';
/** Código interno comparável (igual ao servidor): "00078724" e "78724.0" viram "78724". */
export const codigoInterno = v => { const s = String(v ?? '').trim().replace(/\.0+$/, ''); return /^\d{1,20}$/.test(s) ? s.replace(/^0+(?=\d)/, '') : ''; };
const SITUACAO = {
 fila:['Na fila (pode bipar)','blue'], abrindo:['Abrindo no Procfit…','amber'], aberta:['Recebendo itens','green'], finalizando:['Finalizando (Ctrl+G)…','amber'],
 erro:['Parado: conferir no PC','red'], finalizada:['Finalizado','green'], divergencia:['Diverg.','red'], cancelada:['Cancelado','']
};
const NOTA_ATIVA = ['pendente','gerando','erro'];
/** V128: alteração do romaneio na "Transferencia de Produtos entre Estoque". */
const AJUSTE_SIT = { pendente:['Alteração na fila do PC','amber'], alterando:['Alterando no Procfit…','amber'], alterado:['Alterado: grave no Procfit','blue'],
 gravado:['Romaneio alterado','green'], erro:['Alteração parada','red'], cancelado:['Alteração cancelada',''] };
/** V128: produtos do Diverg. com diferença (Conferido ≠ No romaneio): a quantidade certa sugerida é a conferida. */
export function sugestaoAjuste(esperado){
 return (Array.isArray(esperado) ? esperado : []).filter(e => Number(e.conf) !== Number(e.qtde))
  .map(e => ({ produto:codigoInterno(e.produto) || String(e.produto || ''), descricao:e.descricao || '', qtde_atual:Number(e.qtde), qtde_nova:Math.max(0, Math.round(Number(e.conf) || 0)) }));
}
/** V124: folha "Retirada de Loja" — uma via por A4, assinaturas no pé da folha, "Retirado por" largo. */
/** V125: linhas da tabela numa via (preenche a folha A4 até as assinaturas). */
export const LINHAS_RETIRADA = 32;
export const ESTILO_RETIRADA = `
@media screen{#rom-print{display:none!important}}
@media print{
 @page{size:A4 portrait;margin:8mm}
 html,body.rom-imprimindo{background:#fff!important;margin:0!important;padding:0!important;min-width:0!important;width:auto!important;height:auto!important;overflow:visible!important;display:block!important}
 body.rom-imprimindo>*:not(#rom-print){display:none!important}
 body.rom-imprimindo #rom-print{display:block!important;color:#000;background:#fff;font:12px Arial,Helvetica,sans-serif}
 #rom-print .ret-via{display:flex;flex-direction:column;gap:5px;box-sizing:border-box;min-height:278mm;height:auto;overflow:visible}
 #rom-print .ret-corte{break-after:page;height:0;border:0;margin:0}
 #rom-print .ret-topo{display:flex;align-items:center;gap:14px}
 #rom-print .ret-topo img{height:17mm}
 #rom-print .ret-titulo{display:flex;flex-direction:column;font-size:13px}
 #rom-print .ret-titulo strong{font-size:17px}
 #rom-print table{width:100%;border-collapse:collapse;table-layout:fixed}
 #rom-print th,#rom-print td{border:1px solid #000!important;padding:2px 6px!important;height:auto!important;line-height:1.4!important;font-size:12px!important;letter-spacing:0!important;text-transform:none!important;color:#000!important;text-align:center;min-width:0!important;background:#fff}
 #rom-print .ret-cab th,#rom-print .ret-cab td{height:9mm!important;font-size:13px!important}
 #rom-print .ret-cab th{text-align:left;font-weight:700!important;background:#e6e6e6!important;white-space:nowrap}
 #rom-print .ret-itens thead{display:table-header-group}
 #rom-print .ret-itens tr{break-inside:avoid}
 #rom-print .ret-itens tbody td{height:6mm!important;padding-top:0!important;padding-bottom:0!important}
 #rom-print .ret-itens thead th,#rom-print .ret-itens tfoot th{font-weight:700!important;background:#e6e6e6!important}
 #rom-print .ret-itens tfoot th:first-child{text-align:right}
 #rom-print .ret-assin{margin-top:auto;padding-top:12mm;display:flex;justify-content:space-between;align-items:flex-end;gap:12px;font-size:11px;text-align:center;break-inside:avoid}
 #rom-print .ret-assin>div{flex:1;display:flex;flex-direction:column;gap:3px}
 #rom-print .ret-assin span{border-top:1px solid #000;height:10mm}
 #rom-print .ret-carimbo{border:1px solid #000;height:22mm;justify-content:flex-end;padding-bottom:3px}
}`;
const ITEM = { pendente:['Enviando…','amber'], lancado:['No Procfit','green'], erro:['Erro','red'], cancelado:['Retirado',''],
 apagar:['Apagando no Procfit…','amber'], apagado:['Apagado',''] };
/** V141: lista do romaneio com o mesmo código interno em mais de uma linha → uma linha só, quantidades somadas. */
export function juntarImportado(lista){
 const m = new Map();
 for (const x of Array.isArray(lista) ? lista : []){
  const k = codigoInterno(x?.codigo_interno) || String(x?.codigo_interno ?? ''), ja = m.get(k);
  if (ja){ ja.quantidade = Number(ja.quantidade || 0) + Number(x.quantidade || 0); ja.validade = ja.validade || x.validade || null;
   ja.descricao = ja.descricao || x.descricao; ja.eans = [...new Set([...(ja.eans || []), ...(x.eans || [])])]; }
  else m.set(k, { ...x });
 }
 return [...m.values()];
}
/** V128: códigos internos com item a mais — no Diverg. do Procfit (Conferido > Esperado) ou acima da lista importada. */
export function codigosAMais(c){
 const out = new Set();
 for (const e of Array.isArray(c?.esperado) ? c.esperado : [])
  if (Number(e.conf) > Number(e.qtde)) { const k = codigoInterno(e.produto); if (k) out.add(k); }
 if (Array.isArray(c?.importado) && c.importado.length){
  const lista = new Map(c.importado.map(x => [codigoInterno(x.codigo_interno), Number(x.quantidade || 0)]));
  const soma = new Map();
  for (const i of c.itens || []) if (['lancado','apagar','pendente'].includes(i.situacao) && i.codigo_interno){
   const k = codigoInterno(i.codigo_interno); soma.set(k, (soma.get(k) || 0) + Number(i.quantidade || 0)); }
  for (const [k, q] of soma) if (q > (lista.get(k) ?? 0)) out.add(k);
 }
 return out;
}

export function telaRomaneios(ctx, ...args) {
 const { $, H, abrirScannerEAN, confirmDialog, dataBR, dtBR, header, lerArquivoRomaneios, pill, request, state, table, toast } = ctx;
 async function romaneios(){
  if (window.__romaneiosTimer) clearInterval(window.__romaneiosTimer);
  let dados = null, aba = 'finalizada', chaveForm = '', ocupado = false, assinaturaPend = '', detalhePend = null, previa = null;
  $('#content').innerHTML = header('Conferência de Romaneio','Bipe os itens; o programa do PC lança no Procfit (Rom. Transf. Checkout) e finaliza com Ctrl+G.','<span id="rom-agente"></span>')+
  `<div id="rom-root" class="rom-root">
  <div class="page-subnav rom-tabs rom-secoes" role="tablist">
   <button class="btn-outline" type="button" data-rom-secao="conferencia" aria-pressed="true">Conferência</button>
   <button class="btn-outline" type="button" data-rom-secao="retiradas" aria-pressed="false">Retiradas</button></div>
  <section class="card card-pad rom-card rom-retiradas" id="rom-retiradas" hidden>
   <div class="rom-head"><div><h2>Retirada de Loja</h2>
    <p class="footer-hint">Marque os Depósitos de Faturamento. <strong>Imprimir retirada</strong>: um formulário com os romaneios de todos os marcados.
     <strong>Imprimir documentos</strong>: o PC junta Romaneio Inverso + NF-e de cada romaneio num PDF; você visualiza e depois manda para a impressora do PC. Só entra Depósito com a NF-e "104-Lote processado"; os outros ficam em StandBy (nota não gerada).</p></div>
    <div class="rom-head-actions">
     <button id="rom-ret-todos" class="btn-outline" type="button">Marcar todos</button>
     <button id="rom-ret-imprimir" class="btn-outline" type="button" disabled>Imprimir retirada</button>
     <button id="rom-ret-docs" class="btn-outline" type="button" disabled>Imprimir documentos</button>
     <button id="rom-ret-siga" class="btn-outline" type="button" title="Romaneio com a nota feita no Siga: entra só na Retirada">Romaneio do Siga</button>
     <button id="rom-retiradas-atualizar" class="btn-outline" type="button">Atualizar</button></div></div>
   <div id="rom-ret-impressao"></div>
   <div id="rom-retiradas-lista"></div></section>
  <section class="card card-pad rom-card rom-login-card" id="rom-login" hidden></section>
  <section class="card card-pad rom-card" id="rom-segundo-plano" hidden></section>
  <section class="card card-pad rom-card" id="rom-ativa"></section>
  <section class="card card-pad rom-card" id="rom-pend-card">
   <div class="rom-head"><div><h2>Romaneios pendentes</h2>
     <p id="rom-pend-total" class="footer-hint"></p>
     <p class="footer-hint">Planilha .xls ou .ods com Código, Descrição, Quantidade e Romaneio (Validade é opcional) — ou só a lista de romaneios (coluna Romaneio, ex.: "Romaneios A fazer"). Ao bipar, só lança se o código interno do EAN estiver na lista do romaneio.</p></div>
    <div class="rom-head-actions"><button id="rom-importar-arquivo" class="primary" type="button">Importar planilha</button>
     <input id="rom-arquivo" type="file" accept=".xls,.ods" hidden>
     <button id="rom-limpar-pendentes" class="btn-outline danger" type="button">Limpar pendentes</button></div></div>
   <div id="rom-import-previa"></div><div id="rom-pendentes"></div><div id="rom-pend-detalhe"></div></section>
  <section class="card card-pad rom-card" id="rom-inval-card" hidden aria-labelledby="rom-inval-titulo">
   <div class="rom-head"><div><h2 id="rom-inval-titulo">Romaneios invalidados</h2>
     <p id="rom-inval-total" class="footer-hint"></p></div>
    <div class="rom-head-actions">
     <label class="rom-field rom-inval-email">E-mail para enviar<input id="rom-inval-para" type="email" inputmode="email" autocomplete="email" placeholder="nome@empresa.com.br"></label>
     <button id="rom-inval-enviar" class="primary" type="button">Enviar por e-mail</button>
     <button id="rom-inval-copiar" class="btn-outline" type="button">Copiar texto</button>
     <button id="rom-inval-csv" class="btn-outline" type="button">Baixar planilha</button>
     <button id="rom-inval-apagar" class="btn-outline danger" type="button">Apagar todos</button></div></div>
   <div id="rom-inval-lista"></div></section>
  <section class="card card-pad rom-card">
   <div class="rom-head"><div><h2>Histórico</h2><p id="rom-total" class="footer-hint"></p></div>
    <div class="rom-head-actions"><button id="rom-limpar-cancelados" class="btn-outline" type="button">Limpar cancelados</button>
     <button id="rom-limpar" class="btn-outline danger" type="button">Limpar romaneios feitos</button></div></div>
   <div id="rom-nota"></div><div id="rom-ajustes"></div>
   <div class="page-subnav rom-tabs" role="tablist">
    <button class="btn-outline" type="button" data-rom-aba="finalizada" aria-pressed="true">Finalizados</button>
    <button class="btn-outline" type="button" data-rom-aba="divergencia" aria-pressed="false">Com divergência</button>
    <button class="btn-outline" type="button" data-rom-aba="cancelada" aria-pressed="false">Cancelados</button>
    <button class="btn-outline" type="button" data-rom-aba="todos" aria-pressed="false">Todos</button></div>
   <div class="rom-nota-barra"><label class="toolbar-checkbox"><input type="checkbox" id="rom-sel-todos"> Selecionar finalizados sem nota</label>
    <button id="rom-gerar-nota" class="primary" type="button" disabled>Gerar nota</button></div>
   <div id="rom-lista"></div><div id="rom-detalhe"></div></section>
  <details class="card card-pad rom-card rom-chave-card"><summary><strong>Programa do PC</strong> · chave de acesso</summary>
   <p class="footer-hint">O programa ponte roda no computador do Procfit e usa uma chave própria (não usa seu PIN). Gerar uma chave nova desliga a anterior.</p>
   <button id="rom-chave" class="btn-outline" type="button">Gerar chave do programa</button>
   <pre id="rom-chave-out" class="pending-raw" hidden></pre></details></div>`;

  const desenharAgente = () => {
   const a = dados?.agente || {};
   const status = !a.configurado ? pill('Programa do PC: sem chave','') :
    a.online ? pill('Programa do PC: online','green') : pill(`Programa do PC: offline${a.ultimo_contato?' · visto '+dtBR(a.ultimo_contato):''}`,'red');
   // V129: fila offline — tudo fica guardado no site enquanto outra pessoa usa o PC.
   const tarefas = (dados?.ativa ? 1 : 0) + (dados?.fila || []).length + (dados?.ajustes || []).filter(x => x.situacao === 'pendente').length
    + (dados?.notas || []).filter(n => n.situacao === 'pendente').length;
   const fila = !a.configurado ? '' : a.fila_pausada
    ? ` ${pill('Fila offline: PC livre','amber')} <button type="button" class="primary rom-fila-btn" data-rom-fila="enviar" data-icon-keep-label title="O Conector faz tudo o que ficou na fila">Enviar fila${tarefas ? ` (${tarefas})` : ''}</button>`
    : ` <button type="button" class="btn-outline rom-fila-btn" data-rom-fila="pausar" data-icon-keep-label title="Deixa o PC livre; o site guarda a fila">Pausar Conector</button>`;
   $('#rom-agente').innerHTML = status + fila;
  };
  $('#rom-agente').addEventListener('click', async e => {
   const b = e.target.closest('[data-rom-fila]'); if (!b) return;
   const pausar = b.dataset.romFila === 'pausar';
   if (!await confirmDialog(pausar ? 'Pausar o Conector (fila offline)' : 'Enviar fila ao Conector', pausar
    ? 'O programa do PC termina o passo que está fazendo e para de usar o computador (fica livre para outra pessoa). Pode continuar bipando, gerando notas, pedindo alterações e impressões: tudo fica na fila do site. Evite pausar no meio de uma conferência aberta no Procfit. Continuar?'
    : 'O programa do PC volta a trabalhar e faz, em ordem, tudo o que ficou na fila. O PC fica bloqueado enquanto isso. Quem estiver usando o computador deve parar agora. Continuar?')) return;
   b.disabled = true;
   try { await request('/romaneios/fila',{method:'POST',body:{pausar}}); toast(pausar ? 'Conector pausado: o PC está livre e o site guarda a fila.' : 'Fila enviada ao Conector.'); }
   catch (err) { toast(err.message,true); }
   ocupado = false; await carregar();
  });
  // V117: o programa do PC abriu o Procfit e está na tela de login → pede usuário e senha aqui (a senha não fica guardada).
  let chaveLogin = '';
  function desenharLogin(){
   const box = $('#rom-login'), l = dados?.agente?.login;
   const chave = l ? `${l.pedido_em}|${l.mensagem || ''}|${l.enviado}` : '';
   if (chave === chaveLogin) return;            // não redesenha a cada 3 s (apagaria a senha sendo digitada)
   chaveLogin = chave; box.hidden = !l;
   if (!l){ box.innerHTML = ''; return; }
   box.innerHTML = `<div class="rom-head"><div><h2>🔒 O Procfit pediu login</h2>
     <p class="footer-hint">O programa do PC abriu o Procfit e está na tela de login. Informe o usuário e a senha do Procfit: a senha vai só para o programa do PC e é apagada logo depois de usada.</p></div></div>
    ${l.mensagem ? `<div class="notice warn">${H(l.mensagem)}</div>` : ''}
    ${l.enviado ? '<p class="footer-hint"><strong>Enviado. O programa do PC está fazendo o login…</strong></p>' : ''}
    <form id="rom-login-form" class="rom-form" autocomplete="off">
     <label class="rom-field">Usuário do Procfit<input name="usuario" maxlength="60" required value="${H(l.usuario || '')}" autocomplete="off"></label>
     <label class="rom-field">Senha do Procfit<input name="senha" type="password" maxlength="100" required autocomplete="new-password"></label>
     <button class="primary rom-submit" type="submit">Entrar no Procfit</button>
     <button class="btn-outline" type="button" id="rom-login-cancelar">Cancelar</button></form>`;
   const f = $('#rom-login-form');
   if (!l.usuario) f.elements.usuario.focus(); else f.elements.senha.focus();
   f.onsubmit = async e => {
    e.preventDefault(); if (!f.reportValidity()) return;
    const btn = f.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = 'Enviando…';
    try { await request('/romaneios/login',{method:'POST',body:{usuario:f.elements.usuario.value.trim(), senha:f.elements.senha.value}});
     f.elements.senha.value = ''; toast('Login enviado ao programa do PC.'); }
    catch (err) { toast(err.message,true); }
    finally { btn.disabled = false; btn.textContent = 'Entrar no Procfit'; }
    chaveLogin = ''; ocupado = false; await carregar();
   };
   $('#rom-login-cancelar').onclick = async () => {
    if (!await confirmDialog('Cancelar login','O programa do PC vai parar e avisar que o Procfit ficou sem login. Continuar?')) return;
    try { await request('/romaneios/login/cancelar',{method:'POST',body:{}}); } catch (err) { toast(err.message,true); }
    chaveLogin = ''; ocupado = false; await carregar();
   };
  }
  const formNova = (proximo = false) =>`<div class="rom-head"><div><h2>${proximo ? 'Próximo romaneio' : 'Nova conferência'}</h2>
    <p class="footer-hint">${proximo ? 'Entra na fila: já dá para bipar os itens dele; o programa do PC abre no Procfit quando o atual terminar. ' : ''}Se o número for de um romaneio importado (pendente), a conferência usa a lista dele.</p></div></div>
   <form id="rom-nova" class="rom-form rom-form-nova">
   <label class="rom-field">Romaneio<input name="romaneio" inputmode="numeric" pattern="[0-9]{1,20}" maxlength="20" required autocomplete="off" placeholder="Ex.: 22966802"></label>
   <label class="rom-field">Volumes<input name="volumes" type="number" inputmode="numeric" min="1" max="9999" step="1" required value="1" placeholder="1"></label>
   <button class="primary rom-submit" type="submit">Iniciar conferência</button></form>`;
  // V141: sem campo de quantidade. Cada bipe do MESMO código soma 1 (bipar 3 vezes = 3 unidades); outro código
  // antes de lançar dá erro. "Lançar produto" abre um modal com o Lote (opcional); confirmado, a câmera reabre.
  // V142: "Bipagem rápida" (fica salva no aparelho): sem modal de Lote, cada bipe é lançado na hora com 1 unidade.
  const CHAVE_RAPIDA = 'rom-bipagem-rapida';
  const bipagemRapida = () => { try { return localStorage.getItem(CHAVE_RAPIDA) === '1'; } catch { return false; } };
  // V143: na bipagem rápida os bipes ficam GUARDADOS no aparelho (código + quantidade somada) e vão todos de uma vez,
  // uma linha por produto ("Enviar tudo" ou ao Finalizar). O mesmo produto em duas linhas faz o Procfit parar com
  // "Conferência Divergente!!!".
  const chaveGuardados = id => `rom-guardados-${id}`;
  const guardadosDe = id => { try { const v = JSON.parse(localStorage.getItem(chaveGuardados(id)) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
  const salvarGuardados = (id, l) => { try { if (l.length) localStorage.setItem(chaveGuardados(id), JSON.stringify(l)); else localStorage.removeItem(chaveGuardados(id)); } catch { /* sem storage */ } };
  async function enviarGuardados(id){
   let l = guardadosDe(id);
   while (l.length){
    const g = l[0];
    await request('/romaneios/itens',{method:'POST',body:{conferencia_id:id,codigo:g.codigo,quantidade:g.n,lote:null}});
    l = guardadosDe(id).filter(x => x.codigo !== g.codigo); salvarGuardados(id, l);
   }
  }
  // V168: fila de envio do modo normal. O produto lançado entra aqui e vai ao site por trás, um por vez, na ordem:
  // a pessoa já bipa o próximo sem esperar. A fila fica guardada no aparelho: sem rede, reenvia sozinha; recusado
  // pelo site ou sem resposta (pode ter entrado), espera Reenviar ou Descartar (para não contar em dobro).
  const chaveFila = id => `rom-fila-${id}`;
  const filaDe = id => { try { const v = JSON.parse(localStorage.getItem(chaveFila(id)) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
  const salvarFila = (id, l) => { try { if (l.length) localStorage.setItem(chaveFila(id), JSON.stringify(l)); else localStorage.removeItem(chaveFila(id)); } catch { /* sem storage */ } };
  const deRede = err => err?.name !== 'AbortError' && (!err?.code || err.code >= 500 || err.code === 429);
  const SEM_RESPOSTA = 'O site não respondeu: pode ter entrado. Confira nos Itens bipados antes de reenviar.';
  const envios = new Map();
  let antesDeFinalizar = null;                                   // lança o produto que estava sendo bipado
  function enfileirar(id, codigo, quantidade, lote){
   salvarFila(id, [...filaDe(id), { uid:`${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, codigo, quantidade, lote:lote || null }]);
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
      const r = await request('/romaneios/itens',{method:'POST',body:{conferencia_id:id,codigo:x.codigo,quantidade:x.quantidade,lote:x.lote || null}});
      salvarFila(id, filaDe(id).filter(i => i.uid !== x.uid)); enviados++;
      if (r?.semCadastro) toast(`${x.codigo}: EAN sem cadastro no site (o Procfit confere).`);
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
   if (enviados){ ocupado = false; void carregar(); }
  }
  function desenharEnvio(){
   const box = $('#rom-envio'), c = selecionada(); if (!box || !c) return;
   const l = filaDe(c.id), problemas = l.filter(i => i.motivo && !i.auto), esperando = l.length - problemas.length;
   box.hidden = !l.length;
   box.innerHTML = !l.length ? '' : `${esperando ? `<p class="footer-hint">Enviando ao site: ${esperando} produto(s)…${l.some(i => i.auto) ? ' Sem conexão agora: reenvia sozinho.' : ''}</p>` : ''}
    ${problemas.length ? `<div class="notice danger"><strong>Não entraram · ${problemas.length}</strong>
     ${table(['Código','Qtd','Lote','Motivo',''], problemas.map(x => `<tr><td>${H(x.codigo)}</td><td>${H(x.quantidade)}</td><td>${H(x.lote || '—')}</td><td>${H(x.motivo)}</td>
      <td class="row-actions"><button type="button" class="action-link" data-rom-envio-reenviar="${H(x.uid)}">Reenviar</button>
       <button type="button" class="action-link danger-text" data-rom-envio-descartar="${H(x.uid)}">Descartar</button></td></tr>`))}</div>` : ''}`;
  }
  // V166: Qtd (padrão 1): cada bipe soma a Qtd informada (2, 3, 10, 20…) e ela volta para 1 depois do bipe.
  const formItem = () => `<form id="rom-item" class="rom-form rom-form-item" autocomplete="off">
   <label class="rom-field rom-qtd">Qtd<input name="qtd" type="number" inputmode="numeric" min="1" max="9999" step="1" value="1" title="Quantas unidades cada bipe soma (volta para 1 depois do bipe)"></label>
   <label class="rom-field rom-codigo">Código (EAN, cód. interno ou etiqueta L…)<span class="input-with-button"><input name="codigo" inputmode="text" maxlength="20" placeholder="Bipe aqui"><button type="button" class="btn-outline" id="rom-scan" title="Ler pela câmera (fica aberta: bipe um produto atrás do outro)" aria-label="Ler pela câmera">📷</button></span></label>
   <label class="rom-field rom-lote">Lote <small class="footer-hint">(opcional)</small><input name="lote" maxlength="100" autocomplete="off" placeholder="Lote do produto bipado"></label>
   <button class="primary rom-submit" type="submit" id="rom-lancar" disabled>Lançar produto</button>
   <label class="rom-full rom-rapida"><input type="checkbox" name="rapida"${bipagemRapida() ? ' checked' : ''}> <strong>Bipagem rápida</strong> <small class="footer-hint">— sem o modal de Lote: guarda os bipes (somando o mesmo produto) e envia tudo de uma vez</small></label>
   <div id="rom-guardados" class="rom-full" hidden></div>
   <div id="rom-envio" class="rom-full" hidden></div>
   <div id="rom-montagem" class="rom-full" hidden></div>
   <p id="rom-produto" class="footer-hint rom-full"></p></form>`;

  // V118: o romaneio no Procfit (ativa) + os da fila. O celular bipa no escolhido; o padrão é o mais novo.
  // V166: conferências simultâneas — cada login abre a sua (a mais nova dele); as dos outros ficam minimizadas.
  // "Minimizar" (selId = 'nenhuma') mostra Nova conferência; as abas de cima reabrem qualquer uma.
  let selId = sessionStorage.getItem('rom-selecionada') || null, mostrarConferidos = false, mostrarBipagens = false;
  const emAndamento = () => [dados?.ativa, ...(dados?.fila || [])].filter(Boolean);
  function selecionada(){
   const l = emAndamento();
   if (selId === 'nenhuma') return null;
   if (!l.length){ selId = null; return null; }
   // V166: depois de Finalizar o romaneio vai para "Finalizando em segundo plano" e a tela fica livre para o próximo
   // (como na Conferência de Transferência); "Abrir" na lista ainda mostra ele inteiro.
   if (!l.some(c => c.id === selId)){ const minhas = l.filter(c => c.minha && !segundoPlano(c)), livres = l.filter(c => !segundoPlano(c)); selId = minhas.length ? minhas[minhas.length - 1].id : (livres.length && livres.some(c => c.minha === undefined) ? livres[livres.length - 1].id : null); }
   if (selId) sessionStorage.setItem('rom-selecionada', selId); else sessionStorage.removeItem('rom-selecionada');
   return selId ? l.find(c => c.id === selId) : null;
  }
  const minimizadasHtml = (atual) => { const l = emAndamento().filter(x => x.id !== atual?.id && !segundoPlano(x)); return !l.length ? '' :
   `<div class="notice"><strong>Conferências minimizadas · ${l.length}</strong> <span class="footer-hint">— o programa do PC faz uma de cada vez, na ordem</span>
    <div class="page-subnav rom-tabs rom-trocar" role="tablist">${l.map(x => `<button type="button" class="btn-outline" data-rom-sel-conf="${H(x.id)}">${H(x.romaneio)} · ${H((SITUACAO[x.situacao] || [x.situacao])[0])}${x.minha ? ' · você' : x.criado_por_nome ? ` · ${H(x.criado_por_nome)}` : ''}</button>`).join('')}</div></div>`; };
  const segundoPlano = c => c.situacao === 'finalizando' || !!c.finalizar_pedido_em;
  function desenharSegundoPlano(){
   const l = emAndamento().filter(segundoPlano), box = $('#rom-segundo-plano');
   box.hidden = !l.length;
   box.innerHTML = !l.length ? '' : `<h2>Finalizando em segundo plano</h2>
    <p class="footer-hint">O programa do PC grava um de cada vez (Diverg. e Ctrl+G). Já dá para começar ou bipar o próximo romaneio.</p>
    ${l.map(c => { const [txt, cor] = SITUACAO[c.situacao] || [c.situacao, ''];
     return `<div class="notice ${c.situacao === 'erro' ? 'danger' : ''}"><div class="rom-head"><div><h3>Romaneio ${H(c.romaneio)} ${pill(txt, cor)}</h3>
      <p class="footer-hint">${c.procfit_conferencia ? `Conferência Procfit ${H(c.procfit_conferencia)} · ` : ''}finalização pedida ${dtBR(c.finalizar_pedido_em)}${c.minha === false && c.criado_por_nome ? ` · ${H(c.criado_por_nome)}` : ''}</p>
      ${c.situacao === 'erro' && c.mensagem ? `<p>${H(c.mensagem)}</p>` : ''}</div>
      <div class="rom-head-actions"><button type="button" class="${c.situacao === 'erro' ? 'primary' : 'btn-outline'}" data-rom-sel-conf="${H(c.id)}">${c.situacao === 'erro' ? 'Abrir e retomar' : 'Abrir'}</button></div></div></div>`; }).join('')}`;
  }
  const recebeItens = c => !!c && ['fila','abrindo','aberta'].includes(c.situacao) && !c.finalizar_pedido_em;
  function desenharAtiva(){
   const c = selecionada(), box = $('#rom-ativa'), todos = emAndamento();
   const chave = c ? `${c.id}:${recebeItens(c)?'form':'sem'}` : `nova:${todos.map(x => x.id).join(',')}`;   // V166: não redesenha (e não apaga o digitado) só porque a situação mudou
   if (chave !== chaveForm){
    chaveForm = chave;
    box.innerHTML = !c ? minimizadasHtml(null) + formNova(todos.length > 0) : `<div id="rom-trocar"></div><div id="rom-cab"></div>${recebeItens(c)?formItem():''}
     <div id="rom-importado"></div><div id="rom-esperado"></div><div id="rom-itens"></div>
     <div class="rom-acoes"><button id="rom-finalizar" class="primary" type="button">Finalizar no Procfit (Ctrl+G)</button>
     <button id="rom-retomar" class="btn-outline" type="button" hidden>Retomar</button>
     <button id="rom-bloqueio" class="btn-outline" type="button" data-icon-keep-label>Conferir no PC</button>
     <button id="rom-minimizar" class="btn-outline" type="button" title="Guarda este romaneio nas minimizadas para começar ou abrir outro (os bipes continuam guardados).">Minimizar</button>
     <button id="rom-cancelar" class="btn-outline danger" type="button">Cancelar conferência</button></div>
     <details class="rom-proximo"><summary><strong>＋ Próximo romaneio</strong> · entra na fila e já dá para bipar</summary>${formNova(true)}</details>`;
    ligarFormularios();
   }
   if (!c) return;
   $('#rom-trocar').innerHTML = todos.length > 1 ? `<div class="page-subnav rom-tabs rom-trocar" role="tablist">${todos.map(x =>
    `<button type="button" class="btn-outline" data-rom-sel-conf="${H(x.id)}" aria-pressed="${x.id === c.id}">${H(x.romaneio)} · ${H((SITUACAO[x.situacao] || [x.situacao])[0])}${x.minha ? '' : x.criado_por_nome ? ` · ${H(x.criado_por_nome)}` : ''}</button>`).join('')}</div>` : '';
   const [txt, cor] = SITUACAO[c.situacao] || [c.situacao,''];
   const anterior = dados?.ativa && dados.ativa.id !== c.id ? dados.ativa.romaneio : null;
   const edicao = !!c.editar_procfit;
   $('#rom-cab').innerHTML = `<h2><span>Romaneio <strong>${H(c.romaneio)}</strong> · ${H(c.volumes)} volume(s)</span> ${pill(txt,cor)}${edicao ? ' '+pill('Corrigindo Diverg.','red') : ''}${c.finalizar_pedido_em && c.situacao !== 'finalizando' ? ' '+pill('Finalização pedida','amber') : ''}</h2>
    <p class="footer-hint">${c.situacao==='fila' ? `Na fila: o programa do PC abre este romaneio no Procfit quando terminar${anterior ? ` o romaneio <strong>${H(anterior)}</strong>` : ' o atual'}. Pode bipar os itens agora.`
     : c.procfit_conferencia?`Conferência no Procfit: <strong>${H(c.procfit_conferencia)}</strong>`
     : edicao ? `Aguardando o programa do PC abrir a conferência <strong>${H(c.editar_procfit)}</strong> no Procfit (lupa, Consulta pelo romaneio e lápis amarelo).`
     : 'Aguardando o programa do PC dar Ctrl+I e preencher o romaneio.'}
    ${edicao ? ' Bipe o que faltou; item a mais: toque em <strong>Apagar</strong> e bipe de novo. Depois Finalize: o programa lê o Diverg. e grava (Ctrl+G) como numa conferência nova.' : ''}
    ${c.finalizar_pedido_em && c.situacao !== 'finalizando' ? ' Depois de abrir e lançar os itens, o programa finaliza (Ctrl+G) sozinho.' : ''}
    ${dados.agente?.online?'':' <strong>O programa do PC está offline: os itens ficam na fila até ele voltar.</strong>'}</p>
    ${c.situacao==='erro'?`<div class="notice warn"><strong>O programa parou.</strong> ${H(c.mensagem||'')} ${(c.itens||[]).some(i=>i.situacao==='erro')
     ? 'Toque em <strong>Excluir</strong> no item com erro e bipe de novo (ou Reenviar): o programa fecha a mensagem do Procfit (Sair) e lança outra vez.'
     : 'Toque em Retomar: o programa fecha a mensagem do Procfit (Sair) e continua.'}</div>`:''}
    ${c.finalizar_pedido_em && c.situacao !== 'erro' && (c.itens||[]).some(i=>i.situacao==='erro')
     ? `<div class="notice warn"><strong>A finalização está esperando o item com erro</strong> (${H((c.itens||[]).filter(i=>i.situacao==='erro').map(i=>i.codigo).join(', '))}).
       Toque em <strong>Reenviar</strong> para tentar de novo, ou lance-o à mão no Procfit e toque em <strong>Excluir</strong>. Sem item com erro, o programa finaliza (Ctrl+G) sozinho.</div>` : ''}`;
   $('#rom-importado').innerHTML = Array.isArray(c.importado) && c.importado.length ? tabelaImportado(c.importado, c.itens, true) : '';
   const esperado = Array.isArray(c.esperado) ? c.esperado : [];
   const unidades = (c.itens||[]).filter(i=>!['cancelado','apagado'].includes(i.situacao)).reduce((s,i)=>s+Number(i.quantidade||0),0);
   const aMais = codigosAMais(c);
   const ehAMais = i => i.modo === 'F2' && ['lancado','apagar'].includes(i.situacao) && aMais.has(codigoInterno(i.codigo_interno));
   const podeApagar = i => i.modo === 'F2' && i.situacao === 'lancado' && !c.finalizar_pedido_em && c.situacao !== 'finalizando';
   $('#rom-esperado').innerHTML = esperado.length ? `<h3>Romaneio no Procfit ${c.esperado_em?`<small class="footer-hint">(lido ${dtBR(c.esperado_em)})</small>`:''}</h3>`+
    table(['Produto','Descrição','Conferido','Esperado'],esperado.map(e=>`<tr><td>${H(e.produto)}</td><td>${H(e.descricao)}</td><td>${H(e.conf)}</td><td>${H(e.qtde)} ${Number(e.conf)===Number(e.qtde)?pill('OK','green'):pill(Number(e.conf)>Number(e.qtde)?'Sobra':'Falta',Number(e.conf)>Number(e.qtde)?'amber':'red')}</td></tr>`)) : '';
   // V134: com a lista do romaneio, o bipado que já está nela (lançado, sem problema) só aparece em "Mostrar bipagens":
   // a lista de cima já mostra o conferido/esperado. Ficam à vista os itens que pedem ação (erro, enviando, a mais, fora da lista).
   const comLista = Array.isArray(c.importado) && c.importado.length;
   const naLista = new Set(comLista ? c.importado.map(x => codigoInterno(x.codigo_interno)) : []);
   const todosItens = c.itens || [];
   const resolvido = i => comLista && i.situacao === 'lancado' && !ehAMais(i) && i.codigo_interno && naLista.has(codigoInterno(i.codigo_interno));
   const recolhidos = todosItens.filter(i => resolvido(i) || ['cancelado','apagado'].includes(i.situacao) && comLista).length;
   const itens = comLista && !mostrarBipagens ? todosItens.filter(i => !resolvido(i) && !['cancelado','apagado'].includes(i.situacao)) : todosItens;
   const qtdAMais = itens.filter(ehAMais).length;
   $('#rom-itens').innerHTML = (qtdAMais ? `<div class="notice warn"><strong>Item a mais:</strong> ${qtdAMais} item(ns) de produto conferido acima do esperado (marcados abaixo). Toque em <strong>Apagar</strong> para o programa do PC apagar a linha no Procfit (botão "-" da aba F2) e bipe de novo a quantidade certa.</div>` : '')+
    `<h3>Itens bipados · ${unidades} unidade(s)${comLista && recolhidos ? ` <button type="button" class="btn-outline rom-conferidos" data-rom-bipagens data-icon-keep-label>${mostrarBipagens ? 'Ocultar bipagens conferidas' : `Mostrar bipagens (${recolhidos})`}</button>` : ''}</h3>`+
    (comLista && !itens.length ? '<p class="footer-hint">Nada pendente: as bipagens conferidas estão na lista acima.</p>' : table(['#','Código','Produto','Qtd','Lote','Situação','Ações'],
    itens.slice().reverse().map(i=>{const [t,k]=ITEM[i.situacao]||[i.situacao,''];return `<tr${ehAMais(i)?' class="rom-a-mais"':''}><td>${H(i.seq)}</td><td>${H(i.codigo)} <small>${H(i.modo)}</small></td><td>${H(i.descricao||(i.modo==='F1'?'Etiqueta (Procfit preenche)':'Sem cadastro no site'))}</td><td>${H(i.quantidade)}</td><td>${H(i.lote||'—')}</td><td>${pill(t,k)}${ehAMais(i)?' '+pill('A mais','amber'):''}${i.mensagem&&['erro','apagado','lancado'].includes(i.situacao)?`<br><small>${H(i.mensagem)}</small>`:''}</td><td class="row-actions">${i.situacao==='erro'?`<button type="button" class="action-link" data-rom-reenviar="${H(i.id)}">Reenviar</button>`:''}${['pendente','erro'].includes(i.situacao)?`<button type="button" class="action-link danger-text" data-rom-retirar="${H(i.id)}"${i.situacao==='erro'?' data-rom-erro="1"':''}>${i.situacao==='erro'?'Excluir':'Retirar'}</button>`:''}${podeApagar(i)?`<button type="button" class="action-link danger-text" data-rom-apagar="${H(i.id)}" data-rom-desc="${H(`${i.quantidade} x ${i.descricao||i.codigo} (lote ${i.lote||'—'})`)}">Apagar</button>`:''}</td></tr>`;})));
   $('#rom-finalizar').hidden = !recebeItens(c);
   $('#rom-retomar').hidden = c.situacao !== 'erro';
   // V137: "Conferir no PC" desliga o bloqueio de teclado/mouse do programa (a pessoa usa o PC junto); o outro botão religa.
   const bq = $('#rom-bloqueio'), livre = dados?.agente?.bloqueio_desligado === true;
   bq.hidden = !dados?.agente?.configurado;
   bq.className = livre ? 'primary' : 'btn-outline';
   bq.textContent = livre ? 'Bloquear o PC de novo' : 'Conferir no PC';
   bq.title = livre ? 'O PC está livre (sem bloqueio de teclado e mouse). Toque para o programa voltar a bloquear enquanto trabalha.'
    : 'Desliga o bloqueio de teclado e mouse do PC enquanto o programa confere.';
   desenharEnvio();                                                    // V168
  }

  // V108: só romaneios Finalizados (sem Diverg.) que ainda não estão em nota entram na nota.
  const selecionados = new Set();
  const notaAtiva = () => (dados?.notas || []).find(n => NOTA_ATIVA.includes(n.situacao)) || null;
  const podeNota = c => c.situacao === 'finalizada' && !c.nota_id;
  // V109: paginação própria (a automática do site voltava para a página 1 a cada atualização de 3 s).
  const paginas = { pend:{ p:0, n:15 }, hist:{ p:0, n:15 } };
  function paginar(lista, chave){
   const pg = paginas[chave], total = Math.max(1, Math.ceil(lista.length / pg.n));
   pg.p = Math.max(0, Math.min(pg.p, total - 1));
   const pager = lista.length <= 15 && pg.n === 15 ? '' : `<div class="pager pager-auto rom-pager" data-rom-pag="${chave}">
    <label>Itens por página <select data-rom-pag-n aria-label="Itens por página">${[15,25,50].map(v => `<option${v === pg.n ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
    <button type="button" class="btn-outline" data-rom-pag-ir="-1"${pg.p === 0 ? ' disabled' : ''}>Anterior</button>
    <span class="page-info">Página ${pg.p + 1} de ${total} · ${lista.length} registro(s)</span>
    <button type="button" class="btn-outline" data-rom-pag-ir="1"${pg.p >= total - 1 ? ' disabled' : ''}>Próxima</button></div>`;
   return { itens:lista.slice(pg.p * pg.n, (pg.p + 1) * pg.n), pager };
  }
  let assinaturaHist = '';
  function desenharLista(forcar){
   const todas = dados?.conferencias || [];
   const lista = aba==='todos' ? todas : todas.filter(c=>c.situacao===aba);
   for (const x of [...selecionados]) if (!todas.some(c => c.id === x && podeNota(c))) selecionados.delete(x);
   const assinatura = JSON.stringify([lista.map(c => [c.id, c.situacao, c.unidades, c.nota_id, c.finalizado_em, c.ajuste_situacao]), aba, detalheId, [...selecionados], paginas.hist]);
   desenharBarraNota();
   if (!forcar && assinatura === assinaturaHist) return;   // sem mudança: não redesenha (mantém página e marcações)
   assinaturaHist = assinatura;
   $('#rom-total').textContent = `${lista.length} romaneio(s) · ${todas.filter(c=>c.situacao==='divergencia').length} com divergência`;
   const { itens:pagina, pager } = paginar(lista, 'hist');
   $('#rom-lista').innerHTML = table(['','Romaneio','Volumes','Conferência Procfit','Unidades','Início','Fim','Situação','Itens'],pagina.map(c=>{const [t,k]=SITUACAO[c.situacao]||[c.situacao,''];
    const marca = podeNota(c) ? `<input type="checkbox" class="row-select" data-rom-sel="${H(c.id)}"${selecionados.has(c.id)?' checked':''} aria-label="Incluir o romaneio ${H(c.romaneio)} na nota">` : '';
    return `<tr${selecionados.has(c.id)?' class="rom-sel"':''}><td>${marca}</td><td>${H(c.romaneio)}</td><td>${H(c.volumes)}</td><td>${H(c.procfit_conferencia||'—')}</td><td>${H(c.unidades)}</td><td>${dtBR(c.criado_em)}</td><td>${c.finalizado_em?dtBR(c.finalizado_em):'—'}</td><td>${pill(t,k)}${c.nota_id?' '+pill('Na nota','blue'):''}</td><td class="row-actions"><button type="button" class="action-link" data-rom-ver="${H(c.id)}">Ver itens</button>${c.situacao==='divergencia'&&!c.nota_id&&c.procfit_conferencia?`<button type="button" class="action-link" data-rom-editar="${H(c.id)}" data-romaneio="${H(c.romaneio)}" data-procfit="${H(c.procfit_conferencia)}">Editar</button>`:''}${c.situacao==='divergencia'&&!c.nota_id&&!['pendente','alterando'].includes(c.ajuste_situacao)?`<button type="button" class="action-link" data-rom-ajustar="${H(c.id)}">Alterar romaneio</button>`:''}${c.ajuste_situacao?' '+pill(AJUSTE_SIT[c.ajuste_situacao]?.[0]||c.ajuste_situacao, AJUSTE_SIT[c.ajuste_situacao]?.[1]||''):''}</td></tr>`;})) + pager;
  }
  function desenharBarraNota(){
   const disponiveis = (dados?.conferencias || []).filter(podeNota), bloqueada = !!notaAtiva();
   const todos = $('#rom-sel-todos');
   todos.checked = disponiveis.length > 0 && disponiveis.every(c => selecionados.has(c.id)); todos.disabled = !disponiveis.length;
   const b = $('#rom-gerar-nota');
   b.disabled = !selecionados.size || bloqueada;
   // Troca só o texto (o ícone continua): reescrever o botão inteiro duplicava o rótulo.
   const rotulo = selecionados.size ? `Gerar nota (${selecionados.size} romaneio${selecionados.size > 1 ? 's' : ''})` : 'Gerar nota';
   b.setAttribute('aria-label', rotulo); b.title = bloqueada ? 'Já há uma nota em andamento.' : rotulo;
   const txt = b.querySelector('.icon-action-label,.icon-action-text');
   if (txt) txt.textContent = rotulo; else b.textContent = rotulo;
  }
  const NOTA_SIT = { pendente:['Na fila do programa do PC','amber'], gerando:['Lançando no Procfit…','amber'], lancada:['Lançada: finalize no Procfit','green'],
   erro:['Parada: conferir no PC','red'], concluida:['Concluída','green'], cancelada:['Cancelada',''] };
  function desenharNota(){
   const n = (dados?.notas || []).find(x => NOTA_ATIVA.includes(x.situacao) || x.situacao === 'lancada');
   const box = $('#rom-nota');
   if (!n){ box.innerHTML = ''; return; }
   const [t, k] = NOTA_SIT[n.situacao] || [n.situacao, ''];
   const html = `<div class="rom-nota rom-nota-${H(n.situacao)}"><div class="rom-nota-topo"><strong>Nota de faturamento</strong> ${pill(t,k)}
     <small class="footer-hint">${n.romaneios.length} romaneio(s) · pedida ${dtBR(n.criado_em)}</small></div>
    <p class="rom-nota-lista">${n.romaneios.map(r => `<span>${H(r)}</span>`).join('')}</p>
    ${n.situacao === 'lancada' ? `<div class="notice">${H(n.mensagem || 'Romaneios lançados. Finalize a nota manualmente no Procfit.')}</div>` : ''}
    ${n.deposito_faturamento || n.destino ? `<p class="footer-hint">${n.deposito_faturamento ? `Depósito Faturamento <strong>${H(n.deposito_faturamento)}</strong>` : ''}${n.destino ? ` · Destino <strong>${H(n.destino)}</strong> ${H(n.destino_nome || '')}` : ''}</p>` : ''}
    ${n.situacao === 'erro' ? `<div class="notice warn"><strong>O programa parou.</strong> ${H(n.mensagem || '')}</div>` : ''}
    ${n.situacao === 'gerando' ? '<p class="footer-hint">O programa do PC está digitando na tela "Geração de Notas do Faturamento do Depósito". Não use o PC.</p>' : ''}
    ${n.situacao === 'pendente' && !dados?.agente?.online ? '<p class="footer-hint"><strong>O programa do PC está offline: a nota começa quando ele voltar.</strong></p>' : ''}
    <div class="rom-acoes">${n.situacao === 'lancada' ? `<button class="primary" type="button" data-rom-nota="concluir" data-id="${H(n.id)}">Já finalizei no Procfit</button>` : ''}
     ${['erro','gerando'].includes(n.situacao) ? `<button class="btn-outline" type="button" data-rom-nota="retomar" data-id="${H(n.id)}">Tentar de novo</button>` : ''}
     <button class="btn-outline danger" type="button" data-rom-nota="cancelar" data-id="${H(n.id)}">Cancelar nota</button></div></div>`;
   if (box.dataset.html !== html){ box.innerHTML = html; box.dataset.html = html; }
  }

  // V112: os itens de um romaneio abrem num modal na tela (antes abriam embaixo da tabela).
  function abrirModal(titulo, aoFechar){
   let d = document.querySelector('#rom-itens-dialog');
   if (!d){
    d = document.createElement('dialog'); d.id = 'rom-itens-dialog'; d.className = 'dialog dialog-wide rom-modal';
    d.setAttribute('aria-labelledby', 'rom-modal-titulo');
    d.innerHTML = `<div class="modal-head"><strong id="rom-modal-titulo"></strong><div class="modal-actions">
     <button type="button" class="icon-button" data-no-action-icon data-rom-modal-fechar aria-label="Fechar" title="Fechar"><span aria-hidden="true">×</span></button></div></div>
     <div class="rom-modal-corpo"></div>`;
    document.body.append(d);
    d.querySelector('[data-rom-modal-fechar]').onclick = () => d.close();
    d.addEventListener('click', e => { if (e.target === d) d.close(); });   // clique fora do quadro fecha
   }
   d.querySelector('#rom-modal-titulo').innerHTML = titulo;
   const corpo = d.querySelector('.rom-modal-corpo'); corpo.innerHTML = '<p class="footer-hint">Carregando itens…</p>';
   d.onclose = aoFechar;
   if (!d.open) d.showModal();
   corpo.scrollTop = 0;
   return { d, corpo };
  }
  let detalheId = null;
  async function verItens(id){
   detalheId = id; desenharLista();
   const { d, corpo:box } = abrirModal('Itens do romaneio', () => { detalheId = null; try { desenharLista(); } catch {} });
   try {
    const r = await request(`/romaneios/itens?conferencia_id=${encodeURIComponent(id)}`);
    if (detalheId !== id || !d.open) return;
    const c = r.conferencia, itens = r.itens || [], [t,k] = SITUACAO[c.situacao]||[c.situacao,''];
    const unidades = itens.filter(i=>i.situacao==='lancado').reduce((s,i)=>s+Number(i.quantidade||0),0);
    d.querySelector('#rom-modal-titulo').innerHTML = `Itens do romaneio ${H(c.romaneio)} ${pill(t,k)}`;
    box.innerHTML = `<p class="footer-hint rom-modal-resumo">${itens.length} item(ns) · ${unidades} unidade(s) lançada(s)${c.procfit_conferencia?` · conferência Procfit ${H(c.procfit_conferencia)}`:''}</p>`+
     (Array.isArray(c.importado) && c.importado.length ? tabelaImportado(c.importado, itens) : '')+
     (itens.length ? table(['#','Código','Produto','Qtd','Lote','Situação','Lançado em'],itens.map(i=>{const [ti,ki]=ITEM[i.situacao]||[i.situacao,''];
      return `<tr><td>${H(i.seq)}</td><td>${H(i.codigo)} <small>${H(i.modo)}</small></td><td>${H(i.descricao||(i.modo==='F1'?'Etiqueta (Procfit preenche)':'Sem cadastro no site'))}</td><td>${H(i.quantidade)}</td><td>${H(i.lote||'—')}</td><td>${pill(ti,ki)}${i.mensagem&&i.situacao==='erro'?`<br><small>${H(i.mensagem)}</small>`:''}</td><td>${i.processado_em?dtBR(i.processado_em):'—'}</td></tr>`;}))
      : '<p class="footer-hint">Nenhum item foi bipado neste romaneio.</p>');
   } catch (e) { if (detalheId === id) box.innerHTML = `<div class="notice warn">${H(e.message)}</div>`; }
  }
  $('#rom-lista').addEventListener('click', async e => {
   const b = e.target.closest('[data-rom-ver]'); if (b) return verItens(b.dataset.romVer);
   const aj = e.target.closest('[data-rom-ajustar]'); if (aj) return abrirAjuste(aj.dataset.romAjustar);
   // V128: corrigir o Diverg. → o romaneio volta para a conferência (mesmos passos de uma conferência nova).
   const ed = e.target.closest('[data-rom-editar]'); if (!ed || ed.disabled) return;
   if (!await confirmDialog('Editar romaneio com Diverg.', `O romaneio ${ed.dataset.romaneio} volta para a conferência. O programa do PC abre no Procfit a conferência ${ed.dataset.procfit} (lupa → Consulta pelo romaneio → dois cliques → lápis amarelo) e daí é igual a uma conferência nova: bipe o que faltou, apague o item a mais e toque em Finalizar (lê o Diverg. e grava com Ctrl+G).`)) return;
   ed.disabled = true;
   try { const r = await request('/romaneios/editar',{method:'POST',body:{conferencia_id:ed.dataset.romEditar}});
    selId = r?.conferencia?.id || null;
    toast(r?.fila ? 'Romaneio na fila para correção: já pode bipar. O programa do PC abre quando o atual terminar.' : 'O programa do PC vai abrir a conferência no Procfit para correção.');
    window.scrollTo({ top:0, behavior:'smooth' }); }
   catch (err) { toast(err.message,true); ed.disabled = false; }
   ocupado = false; await carregar();
  });

  // ------------------------------------------------ V128: alterar o romaneio (Transferencia de Produtos entre Estoque)
  async function abrirAjuste(id){
   const { d, corpo:box } = abrirModal('Alterar romaneio', null);
   try {
    const r = await request(`/romaneios/itens?conferencia_id=${encodeURIComponent(id)}`);
    if (!d.open) return;
    const c = r.conferencia, linhas = sugestaoAjuste(c.esperado);
    d.querySelector('#rom-modal-titulo').innerHTML = `Alterar o romaneio ${H(c.romaneio)} ${pill('Diverg.','red')}`;
    if (!linhas.length){ box.innerHTML = '<div class="notice">O Diverg. deste romaneio não tem produto com diferença (ou não foi lido). Nada para alterar.</div>'; return; }
    box.innerHTML = `<p class="footer-hint">O programa do PC abre a tela <strong>Transferencia de Produtos entre Estoque</strong>, abre o romaneio pelo Registro…, aperta o lápis, acha cada produto na grade, coloca a quantidade certa e <strong>grava (Ctrl+G)</strong>. Depois abre a conferência pela lupa na Conferência de Rom. e relê o Diverg.: sem diferença, o romaneio fica Finalizado. <strong>Quantidade certa 0</strong> = tira o produto do romaneio (botão "-"). A sugestão é a quantidade conferida.</p>
     <form id="rom-ajuste-form">${table(['Alterar','Produto','Descrição','No romaneio','Conferido','Quantidade certa'], linhas.map((l, i) => {
      const e = c.esperado.find(x => codigoInterno(x.produto) === l.produto) || {};
      return `<tr><td><input type="checkbox" name="usar" value="${i}" checked aria-label="Alterar o produto ${H(l.produto)}"></td><td>${H(l.produto)}</td><td>${H(l.descricao)}</td><td>${H(l.qtde_atual)}</td><td>${H(e.conf)}</td>
       <td><input name="qtd${i}" type="number" inputmode="numeric" min="0" max="999999" step="1" value="${H(l.qtde_nova)}" required style="max-width:7rem" aria-label="Quantidade certa do produto ${H(l.produto)}"></td></tr>`; }))}
      <div class="form-actions"><button class="primary" type="submit">Alterar no Procfit</button></div></form>`;
    const f = box.querySelector('#rom-ajuste-form');
    f.onsubmit = async ev => {
     ev.preventDefault(); if (!f.reportValidity()) return;
     const itens = [...f.querySelectorAll('[name=usar]:checked')].map(x => { const l = linhas[Number(x.value)]; return { ...l, qtde_nova:Number(f.elements['qtd' + x.value].value) }; });
     if (!itens.length) return toast('Marque pelo menos um produto.', true);
     const resumo = itens.map(x => `${x.produto}: ${x.qtde_atual} → ${x.qtde_nova === 0 ? 'tirar do romaneio' : x.qtde_nova}`).join('; ');
     if (!await confirmDialog('Alterar romaneio', `Romaneio ${c.romaneio}: ${resumo}. O programa do PC altera e GRAVA o romaneio na Transferencia de Produtos entre Estoque e relê o Diverg. Continuar?`)) return;
     const btn = f.querySelector('[type=submit]'); btn.disabled = true;
     try { await request('/romaneios/ajustar',{method:'POST',body:{conferencia_id:c.id, itens}}); toast('Alteração pedida: o programa do PC vai alterar o romaneio no Procfit.'); d.close(); }
     catch (err) { toast(err.message, true); btn.disabled = false; }
     ocupado = false; await carregar();
    };
   } catch (err) { box.innerHTML = `<div class="notice warn">${H(err.message)}</div>`; }
  }
  function desenharAjustes(){
   const lista = dados?.ajustes || [], box = $('#rom-ajustes');
   const html = lista.map(a => { const [t, k] = AJUSTE_SIT[a.situacao] || [a.situacao, ''];
    return `<div class="rom-nota rom-nota-${H(a.situacao)}"><div class="rom-nota-topo"><strong>Alterar romaneio ${H(a.romaneio)}</strong> ${pill(t,k)}
     <small class="footer-hint">pedida ${dtBR(a.pedido_em)}</small></div>
     <p class="rom-nota-lista">${a.itens.map(x => `<span>${H(x.produto)}: ${H(x.qtde_atual ?? '?')} → ${x.qtde_nova === 0 ? 'tirar' : H(x.qtde_nova)}</span>`).join('')}</p>
     ${a.mensagem ? `<div class="notice${a.situacao === 'erro' ? ' warn' : ''}">${H(a.mensagem)}</div>` : ''}
     <div class="rom-acoes">${a.situacao === 'alterado' ? `<button class="primary" type="button" data-rom-ajuste="concluir" data-id="${H(a.id)}">Já gravei no Procfit</button>` : ''}
      ${a.situacao === 'erro' ? `<button class="btn-outline" type="button" data-rom-ajuste="retomar" data-id="${H(a.id)}">Tentar de novo</button>` : ''}
      ${a.situacao !== 'alterando' ? `<button class="btn-outline danger" type="button" data-rom-ajuste="cancelar" data-id="${H(a.id)}">Cancelar</button>` : ''}</div></div>`; }).join('');
   if (box.dataset.html !== html){ box.innerHTML = html; box.dataset.html = html; }
  }
  $('#rom-ajustes').addEventListener('click', async e => {
   const b = e.target.closest('[data-rom-ajuste]'); if (!b || b.disabled) return;
   const tipo = b.dataset.romAjuste;
   const msg = { cancelar:'Cancelar esta alteração no site? Se o programa do PC já alterou a tela no Procfit, aperte o X lá para descartar.',
    retomar:'O programa do PC vai fazer a alteração de novo do começo (aperta o X no que ficou pela metade). Continuar?',
    concluir:'Confirma que conferiu e gravou (✓) a alteração do romaneio no Procfit?' }[tipo];
   if (!await confirmDialog('Alterar romaneio', msg)) return;
   b.disabled = true;
   try { await request('/romaneios/ajustar/acao',{method:'POST',body:{conferencia_id:b.dataset.id, tipo}}); toast({cancelar:'Alteração cancelada.', retomar:'Alteração de volta à fila.', concluir:'Alteração registrada como gravada.'}[tipo]); }
   catch (err) { toast(err.message, true); b.disabled = false; }
   ocupado = false; await carregar();
  });

  // ------------------------------------------------ V106: romaneios importados (pendentes)
  /** Lista importada × itens bipados (soma por código interno).
   * V114: só conta como conferido o que o Procfit confirmou (No Procfit). Item com erro nunca dá OK; enviando aparece à parte. */
  function tabelaImportado(importadoBruto, itens, ocultavel = false){
   const importado = juntarImportado(importadoBruto);   // V141: mesmo produto em várias linhas = uma linha, soma
   const soma = { lancado:new Map(), pendente:new Map(), erro:new Map() };
   for (const i of itens || []){
    const m = soma[i.situacao === 'apagar' ? 'lancado' : i.situacao]; if (!m || !i.codigo_interno) continue;
    const k = codigoInterno(i.codigo_interno); m.set(k, (m.get(k) || 0) + Number(i.quantidade || 0));
   }
   const temValidade = importado.some(x => x.validade);
   let total = 0, bipado = 0, ocultos = 0;
   const linhas = importado.map(x => {
    const k = codigoInterno(x.codigo_interno), q = Number(x.quantidade || 0);
    const b = soma.lancado.get(k) || 0, env = soma.pendente.get(k) || 0, err = soma.erro.get(k) || 0;
    total += q; bipado += Math.min(b, q);
    // V118: na conferência, some da lista o produto já bipado na quantidade certa (OK ou enviando), sem erro.
    if (ocultavel && !mostrarConferidos && !err && q > 0 && b + env === q){ ocultos++; return ''; }
    // V134: uma coluna só, "conferido/esperado" (vermelho enquanto falta), em vez de Quantidade + No Procfit + Situação.
    const feito = b + env, cor = err ? 'red' : feito === q ? 'green' : feito > q ? 'amber' : 'red';
    const st = err ? pill(`Erro (${err})`,'red') : env ? pill(`Enviando ${env}…`,'amber') : b > q ? pill(`Sobra ${b - q}`,'amber') : '';
    const eans = Array.isArray(x.eans) && x.eans.length ? x.eans.map(e => `<span class="rom-ean">${H(e)}</span>`).join('<br>') : '<small class="footer-hint">Não cadastrado no site</small>';
    return `<tr><td>${H(x.codigo_interno)}</td><td>${eans}</td><td>${H(x.descricao || '—')}</td>${temValidade ? `<td>${x.validade ? dataBR(x.validade) : '—'}</td>` : ''}<td><span class="rom-cont rom-cont-${cor}">${H(feito)}/${H(q)}</span>${st ? ` ${st}` : ''}</td></tr>`;
   });
   const visiveis = linhas.filter(Boolean);
   const conferidos = ocultavel ? importado.filter(x => { const k = codigoInterno(x.codigo_interno), q = Number(x.quantidade || 0);
    return !soma.erro.get(k) && q > 0 && (soma.lancado.get(k) || 0) + (soma.pendente.get(k) || 0) === q; }).length : 0;
   const botao = ocultavel ?` <button type="button" class="btn-outline rom-conferidos" data-rom-conferidos data-icon-keep-label${conferidos ? '' : ' disabled aria-disabled="true"'}>${mostrarConferidos ? 'Ocultar conferidos' : `Mostrar conferidos (${conferidos})`}</button>` : '';
   return `<h3>Itens do romaneio · ${bipado} de ${total} unidade(s) conferida(s) no Procfit${botao}</h3>` +
    (ocultos && !visiveis.length ? '<div class="notice">Todos os produtos da lista já foram bipados. ✔</div>'
     : table(['Cód. interno','EAN','Descrição', ...(temValidade ? ['Validade'] : []), 'Conferido'], visiveis));
  }

  function desenharPendentes(){
   const pend = dados?.pendentes || [], ativa = dados?.ativa;
   const assinatura = JSON.stringify([pend.map(p => [p.id, p.importado_itens, p.importado_unidades, p.importado_em, p.itens_erro || '']), !!ativa, detalhePend, paginas.pend]);
   if (assinatura === assinaturaPend) return;           // não redesenha a cada 3 s (apagaria os volumes sendo digitados)
   assinaturaPend = assinatura;
   $('#rom-limpar-pendentes').hidden = !pend.length;
   const comVal = pend.filter(p => p.com_validade).length;
   $('#rom-pend-total').innerHTML = `${pend.length} romaneio(s) pendente(s) · ${pend.reduce((s, p) => s + Number(p.importado_unidades || 0), 0)} unidade(s)${comVal ? ` · <strong class="rom-val-txt">⏰ ${comVal} com produto com validade (aparecem primeiro)</strong>` : ''}`;
   const { itens:pagina, pager } = paginar(pend, 'pend');
   const trava = '';                                   // V118: com conferência em andamento, o romaneio entra na fila
   $('#rom-pendentes').innerHTML = (ativa && pend.length ? '<div class="notice rom-aviso">Há uma conferência em andamento: tocar em Conferir coloca o romaneio na fila (já dá para bipar os itens dele).</div>' : '') +
    (!pend.length ? '<div class="rom-vazio">Nenhum romaneio pendente. Toque em <strong>Importar planilha</strong> para trazer a lista.</div>' :
    table(['Romaneio','Produtos','Unidades','Importado em','Volumes e conferir','Itens'], pagina.map(p => `<tr class="${detalhePend === p.id ? 'rom-sel' : ''}${p.com_validade ? ' rom-tem-val' : ''}">
     <td><strong>${H(p.romaneio)}</strong>${p.com_validade ? `<br><span class="pill amber rom-val" title="${H(p.com_validade)} produto(s) com validade · conferir primeiro">⏰ Validade ${dataBR(p.validade_mais_proxima)}</span>` : ''}</td><td>${p.importado_itens ? H(p.importado_itens) : p.itens_erro ? `<small class="danger-text" title="${H(p.itens_erro)}">Sem lista · o PC não leu no Procfit (tenta de novo em 30 min)</small>` : '<small class="footer-hint">Sem lista · o PC vai buscar no Procfit</small>'}${p.com_validade ? `<br><small class="footer-hint">${H(p.com_validade)} com validade</small>` : ''}</td><td>${p.importado_itens ? H(p.importado_unidades) : '—'}</td>
     <td>${p.importado_em ? dtBR(p.importado_em) : '—'}</td>
     <td><form class="rom-abrir-linha" data-rom-abrir="${H(p.id)}">
      <input name="volumes" type="number" inputmode="numeric" min="1" max="9999" step="1" required value="1" placeholder="Volumes" aria-label="Volumes do romaneio ${H(p.romaneio)}"${trava}>
      <button class="primary" type="submit"${trava}>Conferir</button></form></td>
     <td class="row-actions"><button type="button" class="action-link" data-rom-pend-ver="${H(p.id)}">Ver itens</button>
      <button type="button" class="action-link danger-text" data-rom-pend-invalidar="${H(p.id)}" data-romaneio="${H(p.romaneio)}">Invalidar</button>
      <button type="button" class="action-link danger-text" data-rom-pend-cancelar="${H(p.id)}" data-romaneio="${H(p.romaneio)}">Cancelar</button></td></tr>`)) + pager);
  }

  // ------------------------------------------------ V161: romaneios invalidados
  /** Janela "Invalidar romaneio": a observação do que aconteceu é obrigatória. */
  function modalInvalidar(confId, romaneio){
   let d = document.querySelector('#rom-inval-dialog');
   if (!d){
    d = document.createElement('dialog'); d.id = 'rom-inval-dialog'; d.className = 'dialog rom-modal';
    d.setAttribute('aria-labelledby', 'rom-inval-dialog-titulo'); document.body.append(d);
   }
   d.innerHTML = `<form method="dialog" class="form-grid" autocomplete="off">
    <div class="modal-head"><strong id="rom-inval-dialog-titulo">Invalidar o romaneio ${H(romaneio)}</strong></div>
    <p class="footer-hint">Ele sai dos pendentes e vai para a lista de invalidados, com a sua observação, para mandar por e-mail depois.</p>
    <label class="rom-field">O que aconteceu? <small class="footer-hint">(obrigatório)</small>
     <textarea name="observacao" rows="4" maxlength="600" required minlength="3" placeholder="Ex.: chegou sem os produtos da caixa 2; produto trocado; romaneio não é desta loja…"></textarea></label>
    <p class="danger-text" data-rom-inval-erro role="alert" hidden></p>
    <div class="form-actions"><button type="button" class="btn-outline" data-rom-inval-cancelar>Voltar</button>
     <button type="submit" class="primary danger">Invalidar romaneio</button></div></form>`;
   const f = d.querySelector('form'), erro = d.querySelector('[data-rom-inval-erro]');
   d.querySelector('[data-rom-inval-cancelar]').onclick = () => d.close();
   f.onsubmit = async e => { e.preventDefault();
    const obs = f.elements.observacao.value.trim();
    if (obs.length < 3){ erro.textContent = 'Escreva o que aconteceu (pelo menos 3 letras).'; erro.hidden = false; f.elements.observacao.focus(); return; }
    const b = f.querySelector('[type=submit]'); b.disabled = true; erro.hidden = true;
    try {
     await request('/romaneios/invalidar',{method:'POST',body:{conferencia_id:confId, observacao:obs}});
     d.close(); toast(`Romaneio ${romaneio} invalidado.`);
     if (detalhePend === confId){ detalhePend = null; $('#rom-pend-detalhe').innerHTML = ''; }
     assinaturaPend = ''; ocupado = false; await carregar();
    } catch (err) { erro.textContent = err.message; erro.hidden = false; b.disabled = false; }
   };
   d.showModal(); f.elements.observacao.focus();
  }

  const CHAVE_EMAIL_INVAL = 'rom-invalidados-email';
  const textoInvalidados = l => `Romaneios invalidados (${l.length}) — gerado em ${dtBR(new Date().toISOString())}\n\n` +
   l.map((x, n) => `${n + 1}) Romaneio ${x.romaneio}${x.importado_itens ? ` (${x.importado_itens} produto(s), ${x.importado_unidades} unidade(s))` : ''}\n` +
    `   Invalidado em ${x.em ? dtBR(x.em) : '—'}${x.por ? ` por ${x.por}` : ''}\n   O que aconteceu: ${x.observacao || '—'}`).join('\n\n');
  let assinaturaInval = '';
  function desenharInvalidados(){
   const l = dados?.invalidados || [], card = $('#rom-inval-card');
   const assinatura = JSON.stringify(l.map(x => [x.id, x.observacao]));
   if (assinatura === assinaturaInval) return;
   assinaturaInval = assinatura;
   card.hidden = !l.length;
   if (!l.length) return;
   const para = $('#rom-inval-para');
   if (!para.value){ try { para.value = localStorage.getItem(CHAVE_EMAIL_INVAL) || ''; } catch { /* sem storage */ } }
   $('#rom-inval-total').textContent = `${l.length} romaneio(s) invalidado(s). Mande por e-mail e depois apague da lista.`;
   $('#rom-inval-lista').innerHTML = table(['Romaneio','O que aconteceu','Invalidado em','Ações'], l.map(x => `<tr>
    <td><strong>${H(x.romaneio)}</strong>${x.importado_itens ? `<br><small class="footer-hint">${H(x.importado_itens)} produto(s) · ${H(x.importado_unidades)} un.</small>` : ''}</td>
    <td class="rom-inval-obs">${H(x.observacao || '—')}</td>
    <td>${x.em ? dtBR(x.em) : '—'}${x.por ? `<br><small class="footer-hint">${H(x.por)}</small>` : ''}</td>
    <td class="row-actions"><button type="button" class="action-link danger-text" data-rom-inval-apagar="${H(x.id)}" data-romaneio="${H(x.romaneio)}">Apagar</button></td></tr>`));
  }
  async function apagarInvalidados(ids, texto){
   if (!await confirmDialog('Apagar invalidados', texto)) return;
   try { const r = await request('/romaneios/invalidados/apagar',{method:'POST',body:ids ? { ids } : {}}); toast(`${r.apagados} romaneio(s) apagado(s) da lista de invalidados.`); }
   catch (e) { toast(e.message, true); }
   assinaturaInval = ''; ocupado = false; await carregar();
  }
  $('#rom-inval-para').addEventListener('change', e => { try { localStorage.setItem(CHAVE_EMAIL_INVAL, e.target.value.trim()); } catch { /* sem storage */ } });
  $('#rom-inval-enviar').onclick = () => {
   const l = dados?.invalidados || []; if (!l.length) return;
   const para = $('#rom-inval-para').value.trim();
   if (para && !$('#rom-inval-para').checkValidity()){ toast('O e-mail parece errado. Confira o endereço.', true); $('#rom-inval-para').focus(); return; }
   const corpo = textoInvalidados(l);
   if (corpo.length > 1800) toast('Lista grande: se o e-mail abrir cortado, use "Copiar texto" e cole no e-mail.');
   location.href = `mailto:${encodeURIComponent(para)}?subject=${encodeURIComponent(`Romaneios invalidados (${l.length})`)}&body=${encodeURIComponent(corpo)}`;
  };
  $('#rom-inval-copiar').onclick = async () => {
   const l = dados?.invalidados || []; if (!l.length) return;
   try { await navigator.clipboard.writeText(textoInvalidados(l)); toast('Texto copiado: cole no e-mail.'); }
   catch { toast('Não consegui copiar neste aparelho. Use "Enviar por e-mail" ou "Baixar planilha".', true); }
  };
  $('#rom-inval-csv').onclick = () => {
   const l = dados?.invalidados || []; if (!l.length) return;
   const cel = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
   const csv = '﻿' + [['Romaneio','O que aconteceu','Invalidado em','Por','Produtos','Unidades'].map(cel).join(';'),
    ...l.map(x => [x.romaneio, x.observacao, x.em ? dtBR(x.em) : '', x.por || '', x.importado_itens || '', x.importado_unidades || ''].map(cel).join(';'))].join('\r\n');
   const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type:'text/csv;charset=utf-8' }));
   a.download = `romaneios-invalidados-${new Date().toISOString().slice(0, 10)}.csv`; document.body.append(a); a.click();
   setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  };
  $('#rom-inval-apagar').onclick = () => {
   const l = dados?.invalidados || []; if (!l.length) return;
   void apagarInvalidados(null, `Apagar os ${l.length} romaneio(s) invalidado(s) da lista? Faça isso depois de mandar o e-mail.`);
  };
  $('#rom-inval-lista').addEventListener('click', e => {
   const b = e.target.closest('[data-rom-inval-apagar]'); if (!b) return;
   void apagarInvalidados([b.dataset.romInvalApagar], `Apagar o romaneio ${b.dataset.romaneio} da lista de invalidados?`);
  });
  async function verPendente(id){
   detalhePend = id; desenharPendentes();
   const { d, corpo:box } = abrirModal('Itens do romaneio', () => { detalhePend = null; try { desenharPendentes(); } catch {} });
   try {
    const r = await request(`/romaneios/itens?conferencia_id=${encodeURIComponent(id)}`);
    if (detalhePend !== id || !d.open) return;
    d.querySelector('#rom-modal-titulo').innerHTML = `Itens do romaneio ${H(r.conferencia.romaneio)} ${pill('Pendente','amber')}`;
    box.innerHTML = Array.isArray(r.conferencia.importado) && r.conferencia.importado.length ? tabelaImportado(r.conferencia.importado, r.itens || [])
     : '<div class="notice">Romaneio importado só pelo número (sem lista de produtos). O programa do PC busca os itens na Transferência do Procfit sozinho, quando estiver livre (ou ao conferir).</div>';
   } catch (e) { if (detalhePend === id) box.innerHTML = `<div class="notice warn">${H(e.message)}</div>`; }
  }

  $('#rom-pendentes').addEventListener('click', async e => {
   const ver = e.target.closest('[data-rom-pend-ver]'), can = e.target.closest('[data-rom-pend-cancelar]');
   const inv = e.target.closest('[data-rom-pend-invalidar]');
   if (ver) return verPendente(ver.dataset.romPendVer);
   if (inv) return modalInvalidar(inv.dataset.romPendInvalidar, inv.dataset.romaneio);   // V161
   if (can){
    if (!await confirmDialog('Cancelar pendente', `Tirar o romaneio ${can.dataset.romaneio} dos pendentes? Ele não foi ao Procfit; vai para a aba Cancelados.`)) return;
    try { await request('/romaneios/cancelar',{method:'POST',body:{conferencia_id:can.dataset.romPendCancelar}}); toast('Pendente cancelado.'); } catch (err) { toast(err.message,true); }
    if (detalhePend === can.dataset.romPendCancelar){ detalhePend = null; $('#rom-pend-detalhe').innerHTML = ''; }
    ocupado = false; return carregar();
   }
  });
  $('#rom-pendentes').addEventListener('submit', async e => {
   const f = e.target.closest('[data-rom-abrir]'); if (!f) return;
   e.preventDefault(); if (!f.reportValidity()) return;
   const btn = f.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = 'Abrindo…';
   try {
    const r = await request('/romaneios/abrir',{method:'POST',body:{conferencia_id:f.dataset.romAbrir, volumes:Number(f.elements.volumes.value)}});
    selId = r?.conferencia?.id || null;
    toast(r?.fila ? 'Romaneio na fila: já pode bipar. O programa do PC abre no Procfit quando o atual terminar.' : 'Conferência iniciada. O programa do PC vai abrir no Procfit.');
    if (detalhePend === f.dataset.romAbrir){ detalhePend = null; $('#rom-pend-detalhe').innerHTML = ''; }
    assinaturaPend = ''; ocupado = false; await carregar();
    document.querySelector('#rom-item [name=quantidade]')?.focus(); window.scrollTo({ top:0, behavior:'smooth' });
   } catch (err) { toast(err.message,true); btn.disabled = false; btn.textContent = 'Conferir'; }
  });

  $('#rom-importar-arquivo').onclick = () => $('#rom-arquivo').click();
  $('#rom-arquivo').onchange = async e => {
   const arquivo = e.target.files?.[0]; e.target.value = ''; const box = $('#rom-import-previa');
   if (!arquivo) return;
   box.innerHTML = '<p class="footer-hint">Lendo a planilha…</p>'; previa = null;
   try { previa = await lerArquivoRomaneios(arquivo); }
   catch (err) { box.innerHTML = `<div class="notice warn">Não consegui ler ${H(arquivo.name)}: ${H(err.message)}</div>`; return; }
   const unidades = previa.romaneios.reduce((s, r) => s + r.itens.reduce((a, i) => a + i.quantidade, 0), 0);
   const filiais = [...new Set(previa.romaneios.map(r => r.filial).filter(Boolean))];
   box.innerHTML = `<div class="notice"><p><strong>${H(previa.arquivo)}</strong>: ${previa.soLista ? `${previa.romaneios.length} romaneio(s) · <em>só a lista de números, sem produtos</em> (ao conferir, o PC lê os itens no Procfit). Romaneio que já está nos pendentes continua com a lista dele.`
     : `${previa.romaneios.length} romaneio(s), ${previa.produtos} linha(s) de produto, ${unidades} unidade(s)${filiais.length ? ` · filial ${H(filiais.join(', '))}` : ''}${previa.temValidade ? '' : ' · <em>sem coluna Validade</em>'}.`}</p>
    ${previa.avisos.length ? `<details><summary>${previa.avisos.length} linha(s) com aviso</summary><ul>${previa.avisos.slice(0, 50).map(a => `<li>${H(a)}</li>`).join('')}</ul></details>` : ''}
    <div class="form-actions"><button id="rom-importar" class="primary" type="button">Importar como pendentes</button>
    <button id="rom-import-descartar" class="btn-outline" type="button">Descartar</button></div></div>`;
   $('#rom-import-descartar').onclick = () => { previa = null; box.innerHTML = ''; };
   $('#rom-importar').onclick = async ev => {
    const btn = ev.currentTarget; if (!previa) return; btn.disabled = true; btn.textContent = 'Importando…';
    let criados = 0, atualizados = 0; const ignorados = [];
    try {
     for (let i = 0; i < previa.romaneios.length; i += 200){
      const r = await request('/romaneios/importar',{method:'POST',body:{arquivo:previa.arquivo, romaneios:previa.romaneios.slice(i, i + 200)}});
      criados += r.criados || 0; atualizados += r.atualizados || 0; ignorados.push(...(r.ignorados || []));
     }
     box.innerHTML = `<div class="notice"><strong>Importado:</strong> ${criados} novo(s), ${atualizados} atualizado(s)${ignorados.length ? `, ${ignorados.length} ignorado(s)` : ''}.
      ${ignorados.length ? `<ul>${ignorados.slice(0, 50).map(x => `<li>Romaneio ${H(x.romaneio)}: ${H(x.motivo)}</li>`).join('')}</ul>` : ''}</div>`;
     toast(`${criados + atualizados} romaneio(s) pendente(s) importado(s).`); previa = null;
    } catch (err) { toast(err.message,true); btn.disabled = false; btn.textContent = 'Importar como pendentes';
     box.insertAdjacentHTML('beforeend', `<div class="notice warn">${H(err.message)}${criados + atualizados ? ` (${criados + atualizados} já tinham sido importados)` : ''}</div>`); }
    assinaturaPend = ''; ocupado = false; await carregar();
   };
  };
  $('#rom-limpar-pendentes').onclick = async () => {
   if (!await confirmDialog('Limpar pendentes','Tirar da lista todos os romaneios pendentes (importados e ainda não conferidos)?')) return;
   try { const r = await request('/romaneios/limpar',{method:'POST',body:{situacao:'pendente'}}); toast(`${r.limpos} pendente(s) retirado(s).`); } catch (e) { toast(e.message,true); }
   detalhePend = null; $('#rom-pend-detalhe').innerHTML = ''; assinaturaPend = ''; ocupado = false; await carregar();
  };

  let desenhadoUmaVez = false;
  async function carregar({ automatico = false } = {}){
   if (ocupado) return;
   ocupado = true;
   try {
    const novo = await request('/romaneios');
    // V168: o que ficou na fila de envio sem rede (ou de antes de recarregar a página) vai sozinho.
    if (dados) for (const c of emAndamento()) if (!segundoPlano(c) && filaDe(c.id).some(i => !i.motivo || i.auto || i.tentando)) void enviarFila(c.id);
    // V167: na atualização automática (3 s), se o servidor respondeu "não mudou" (304), não redesenha nada.
    if (automatico && desenhadoUmaVez && novo?.__semMudanca === true) return;
    dados = novo;
    // V139: a resposta pode chegar depois de trocar de tela (atualização a cada 3 s): sem a tela, não desenha
    // (antes dava "Cannot set properties of null (setting 'innerHTML')").
    if (!document.querySelector('#rom-root')) return;
    desenhadoUmaVez = true;
    desenharAgente(); desenharLogin(); desenharSegundoPlano(); desenharAtiva(); desenharPendentes(); desenharInvalidados(); desenharNota(); desenharAjustes(); desenharLista(); }
   catch (e) { if (document.querySelector('#rom-root')) toast(e.message, true); }
   finally { ocupado = false; }
  }
  const acao = async (rota, body, sucesso) => { try { await request(rota,{method:'POST',body}); if (sucesso) toast(sucesso); } catch (e) { toast(e.message,true); } await carregar(); };

  function ligarFormularios(){
   const nova = document.querySelector('#rom-nova');
   if (nova) nova.onsubmit = async e => { e.preventDefault(); const f=e.currentTarget, btn=f.querySelector('[type=submit]'); btn.disabled = true;
    try { const r = await request('/romaneios',{method:'POST',body:{romaneio:f.elements.romaneio.value.trim(),volumes:Number(f.elements.volumes.value)}});
     selId = r?.conferencia?.id || null;
     toast(r?.fila ? 'Romaneio na fila: já pode bipar. O programa do PC abre no Procfit quando o atual terminar.' : 'Conferência criada. O programa do PC vai abrir no Procfit.'); }
    catch (err) { toast(err.message,true); btn.disabled = false; return; }
    ocupado = false; await carregar(); };
   const item = document.querySelector('#rom-item');
   if (!item) return;
   const codigo = item.elements.codigo, qtdCampo = item.elements.qtd, loteCampo = item.elements.lote;
   // V168: Enter no Lote volta ao código (o leitor de mão bipa o próximo, que já lança este produto com o lote).
   loteCampo?.addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); codigo.focus(); } });
   // V166: quantidade do próximo bipe (1 a 9999); depois do bipe volta para 1.
   const qtdBipe = () => { const q = Math.round(Number(qtdCampo?.value)); return Number.isFinite(q) && q >= 1 ? Math.min(q, 9999) : 1; };
   const qtdVolta = () => { if (qtdCampo) qtdCampo.value = '1'; };
   if (qtdCampo){
    qtdCampo.addEventListener('focus', () => qtdCampo.select());
    qtdCampo.addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); codigo.focus(); } });   // Enter: volta ao código
   }
   const montagem = { codigo:'', n:0, info:null };            // V141: bipes do mesmo produto ainda não lançados
   const produtoTxt = (t, aviso=false) => { const p = $('#rom-produto'); if (p){ p.textContent = t; p.classList.toggle('danger-text', !!aviso); } };
   function desenharMontagem(){
    const box = $('#rom-montagem'), b = $('#rom-lancar'); if (!box) return;
    b.disabled = !montagem.n;
    b.hidden = !!item.elements.rapida?.checked && !montagem.n;   // V142: na rápida o bipe já lança (o botão só some se não houver bipes juntados)
    b.textContent = montagem.n ? `Lançar produto (${montagem.n})` : 'Lançar produto';
    const rotuloLote = loteCampo?.closest('label'); if (rotuloLote) rotuloLote.hidden = !!item.elements.rapida?.checked;   // a rápida não tem lote
    box.hidden = !montagem.n;
    box.innerHTML = montagem.n ? `<div class="notice${montagem.info?.aviso ? ' warn' : ''}"><strong>${H(montagem.codigo)}</strong> · ${H(montagem.info?.texto || (montagem.info === null ? 'consultando…' : 'sem cadastro no site'))}
     · <strong>${montagem.n} unidade(s)</strong> <button type="button" class="action-link danger-text" data-rom-limpar-bipes>Limpar</button>
     <br><small class="footer-hint">Bipe o mesmo produto de novo para somar (cada bipe soma a Qtd). Tem lote? Digite no campo Lote. Bipar outro código lança este sozinho (com o lote digitado).</small></div>` : '';
   }
   // V168: "Lançar" não espera o site: o produto vai para a fila de envio e a tela já fica livre para o próximo.
   function lancarMontagem(semLote = false){
    const c = selecionada();
    if (!montagem.n || !c) return false;
    const lote = semLote ? '' : (loteCampo?.value || '').trim();
    enfileirar(c.id, montagem.codigo, montagem.n, lote);
    toast(`Lançado: ${montagem.codigo} · ${montagem.n} un.${lote ? ` · lote ${lote}` : ''}`);
    if (loteCampo) loteCampo.value = '';
    limparMontagem(); produtoTxt('');
    return true;
   }
   antesDeFinalizar = () => lancarMontagem(rapida.checked);
   // Um bipe (leitor de mão, digitado + Enter ou câmera).
   function bipar(raw){
    const cod = String(raw || '').trim().toUpperCase(); codigo.value = '';
    if (!cod) return;
    const q = qtdBipe(); qtdVolta();
    if (!selecionada()) return;
    if (modoDoCodigo(cod) === 'F1'){
     // Etiqueta L: vai direto (o Procfit preenche produto e lote na F1). V168: o produto que estava sendo bipado é lançado antes.
     if (montagem.n) lancarMontagem(rapida.checked);
     produtoTxt(`${cod} · etiqueta (o Procfit identifica o produto)${q > 1 ? ' — a etiqueta L conta 1 unidade' : ''}`);
     enfileirar(selecionada().id, cod, 1, null);
     return;
    }
    // V168: outro código lança sozinho o produto que estava sendo bipado (com a quantidade e o lote dele).
    if (montagem.n && cod !== montagem.codigo) lancarMontagem(rapida.checked);
    // V143: bipagem rápida — guarda (soma o mesmo código); vai tudo junto em "Enviar tudo" ou ao Finalizar.
    if (rapida.checked && !montagem.n){
     const id = selecionada().id, l = guardadosDe(id);
     let g = l.find(x => x.codigo === cod);
     if (!g){ g = { codigo:cod, n:0, texto:'', aviso:false }; l.push(g); }
     g.n += q; salvarGuardados(id, l); produtoTxt(`${cod} guardado (${g.n} un.)`); desenharGuardados();
     descrever(cod).then(info => {
      const l2 = guardadosDe(id), g2 = l2.find(x => x.codigo === cod); if (!g2 || !info) return;
      g2.texto = info.texto || ''; g2.aviso = !!info.aviso; salvarGuardados(id, l2); desenharGuardados();
     }).catch(() => {});
     return;
    }
    if (!montagem.n){ montagem.codigo = cod; montagem.info = null;
     descrever(cod).then(info => { if (montagem.codigo === cod){ montagem.info = info || { texto:'' }; desenharMontagem(); } })
      .catch(() => { if (montagem.codigo === cod){ montagem.info = { texto:'' }; desenharMontagem(); } }); }
    montagem.n += q; produtoTxt(''); desenharMontagem();
   }
   const limparMontagem = () => { montagem.codigo = ''; montagem.n = 0; montagem.info = null; desenharMontagem(); };
   const rapida = item.elements.rapida;
   rapida.onchange = () => { try { localStorage.setItem(CHAVE_RAPIDA, rapida.checked ? '1' : '0'); } catch { /* sem storage */ }
    desenharMontagem(); desenharGuardados(); codigo.focus(); };
   function desenharGuardados(){
    const box = $('#rom-guardados'), c = selecionada(); if (!box || !c) return;
    const l = guardadosDe(c.id), un = l.reduce((s, x) => s + x.n, 0);
    box.hidden = !l.length;
    box.innerHTML = l.length ? `<div class="notice"><strong>Guardados (ainda não foram ao Procfit):</strong> ${l.length} produto(s) · ${un} unidade(s)
     <ul class="rom-guardados-lista">${l.map(g => `<li${g.aviso ? ' class="danger-text"' : ''}><strong>${H(g.codigo)}</strong> · ${H(g.texto || 'consultando…')} · <strong>${g.n} un.</strong>
      <button type="button" class="action-link danger-text" data-rom-tirar-guardado="${H(g.codigo)}">Tirar 1</button></li>`).join('')}</ul>
     <button type="button" class="primary" data-rom-enviar-guardados>Enviar tudo ao Procfit (${l.length} produto(s), ${un} un.)</button>
     <small class="footer-hint">Ao tocar em Finalizar, o que estiver guardado é enviado antes.</small></div>` : '';
   }
   item.addEventListener('click', async e => {
    if (e.target.closest('[data-rom-limpar-bipes]')){ limparMontagem(); codigo.focus(); return; }
    const reenv = e.target.closest('[data-rom-envio-reenviar]');           // V168: fila de envio
    if (reenv){ reenv.disabled = true; await enviarFila(selecionada().id, reenv.dataset.romEnvioReenviar); return; }
    const desc = e.target.closest('[data-rom-envio-descartar]');
    if (desc){
     if (!await confirmDialog('Descartar bipe','Este produto não vai ao Procfit. Se ele já aparece nos Itens bipados, descarte; senão, Reenvie. Descartar?')) return;
     const id = selecionada().id; salvarFila(id, filaDe(id).filter(i => i.uid !== desc.dataset.romEnvioDescartar)); desenharEnvio(); return;
    }
    const tirar = e.target.closest('[data-rom-tirar-guardado]');
    if (tirar){ const id = selecionada().id, l = guardadosDe(id), g = l.find(x => x.codigo === tirar.dataset.romTirarGuardado);
     if (g){ g.n--; salvarGuardados(id, l.filter(x => x.n > 0)); } desenharGuardados(); codigo.focus(); return; }
    const b = e.target.closest('[data-rom-enviar-guardados]');
    if (b){ b.disabled = true; b.textContent = 'Enviando…';
     try { await enviarGuardados(selecionada().id); toast('Bipes guardados enviados ao Procfit.'); }
     catch (err) { toast(err.message, true); }
     desenharGuardados(); ocupado = false; await carregar(); }
   });
   // Leitor de mão: o ENTER do bipe soma o código (não envia).
   codigo.addEventListener('keydown', e => { if (e.key!=='Enter') return; e.preventDefault(); bipar(codigo.value); });
   // V134: o leitor mostra "EAN · descrição" embaixo da câmera (e avisa se não é do romaneio); o texto fica no formulário.
   const consultas = new Map();
   const descrever = ean => {
    if (!consultas.has(ean)) consultas.set(ean, (async () => {
     const c = selecionada();
     const r = await request(`/romaneios/produto?ean=${encodeURIComponent(ean)}${c ? `&conferencia_id=${encodeURIComponent(c.id)}` : ''}`);
     if (!r?.cadastrado) return { texto:'', aviso:false };
     return { texto:`${r.descricao || 'Sem descrição'}${r.codigo_interno ? ` (cód. ${r.codigo_interno})` : ''}${r.na_lista === false ? ' — fora da lista do site (o Procfit confere)' : ''}`, aviso:r.na_lista === false };
    })().catch(err => { consultas.delete(ean); throw err; }));
    return consultas.get(ean);
   };
   // V140: a câmera também lê a etiqueta L (F1). V141: cada leitura conta como um bipe (soma ao mesmo produto).
   // V168: câmera contínua — fica aberta e cada leitura entra na hora; outro código lança o anterior sozinho.
   const abrirCamera = () => { try { consultas.clear(); abrirScannerEAN({input:codigo,descrever,etiquetas:true,continuo:true,onDetected:ean=>{ bipar(ean); }}); }
    catch (e) { toast(e.message,true); } };
   $('#rom-scan').onclick = abrirCamera;
   // "Lançar produto" (V168: sem janela de Lote — o lote é o do campo Lote): vai para a fila de envio na hora.
   item.onsubmit = e => { e.preventDefault();
    if (codigo.value.trim()) bipar(codigo.value);             // digitou e tocou em Lançar sem Enter
    if (!montagem.n){ if (!rapida.checked) toast('Bipe o produto antes de lançar.', true); return; }
    lancarMontagem(rapida.checked);                            // V142: na rápida, os bipes juntados antes vão sem lote
    if (!window.matchMedia?.('(pointer: coarse)').matches) codigo.focus();   // no celular não abre o teclado
   };
   desenharMontagem(); desenharGuardados(); desenharEnvio();
  }

  $('#rom-segundo-plano').addEventListener('click', e => {             // V166: Abrir um romaneio que está gravando
   const s = e.target.closest('[data-rom-sel-conf]'); if (!s) return;
   selId = s.dataset.romSelConf; desenharAtiva(); $('#rom-ativa').scrollIntoView({ behavior:'smooth', block:'start' });
  });
  $('#rom-ativa').addEventListener('click', async e => {
   const ret = e.target.closest('[data-rom-retirar]'), ree = e.target.closest('[data-rom-reenviar]'), c = selecionada();
   const sel = e.target.closest('[data-rom-sel-conf]'), conf = e.target.closest('[data-rom-conferidos]');
   if (sel){ selId = sel.dataset.romSelConf; return desenharAtiva(); }
   if (e.target.closest('#rom-minimizar') && c){ selId = 'nenhuma'; sessionStorage.setItem('rom-selecionada', 'nenhuma');   // V166
    toast(`Romaneio ${c.romaneio} minimizado: os bipes continuam guardados.`); return desenharAtiva(); }
   if (conf){ mostrarConferidos = !mostrarConferidos; return desenharAtiva(); }
   if (e.target.closest('[data-rom-bipagens]')){ mostrarBipagens = !mostrarBipagens; return desenharAtiva(); }
   if (ret){
    if (ret.dataset.romErro && !await confirmDialog('Excluir item com erro','O item sai desta conferência (não foi lançado no Procfit) e a conferência volta a andar. Bipe o item de novo: o programa do PC fecha a mensagem do Procfit (Sair), descarta a linha (ESC) e lança.')) return;
    try { const r = await request('/romaneios/itens',{method:'DELETE',body:{id:ret.dataset.romRetirar}});
     toast(r?.retomada ? 'Item excluído e conferência retomada. Bipe o item de novo.' : 'Item retirado. Pode bipar de novo.'); } catch (err) { toast(err.message,true); }
    ocupado = false; return carregar();
   }
   if (ree) return acao('/romaneios/itens/reenviar',{id:ree.dataset.romReenviar},'Item reenviado ao Procfit.');
   const apg = e.target.closest('[data-rom-apagar]');
   if (apg){
    if (!await confirmDialog('Apagar item no Procfit',`O programa do PC vai apagar no Procfit a linha de ${apg.dataset.romDesc}: seleciona a linha na aba F2, aperta o "-" (perto do + vermelho) e confirma o OK. Depois confere no Diverg. se saiu a quantidade certa. Em seguida bipe de novo a quantidade certa. Continuar?`)) return;
    apg.disabled = true;
    return acao('/romaneios/itens/apagar',{id:apg.dataset.romApagar},'Pedido enviado: o programa do PC vai apagar a linha no Procfit.');
   }
   // V104: o toque vale em qualquer parte do botão, ele mostra "Enviando…" e o erro fica escrito abaixo dos botões.
   const bq = e.target.closest('#rom-bloqueio');
   if (bq){
    if (bq.disabled) return;
    const desligar = dados?.agente?.bloqueio_desligado !== true;
    if (!await confirmDialog(desligar ? 'Conferir no PC' : 'Bloquear o PC de novo', desligar
     ? 'O programa do PC para de bloquear o teclado e o mouse: dá para mexer no Procfit junto. Cuidado: mexer no Procfit enquanto o programa lança um item pode atrapalhar o lançamento. Continuar?'
     : 'O programa do PC volta a bloquear o teclado e o mouse enquanto lança os itens. Quem estiver usando o computador deve parar agora. Continuar?')) return;
    bq.disabled = true;
    try { await request('/romaneios/bloqueio',{method:'POST',body:{bloquear:!desligar}}); toast(desligar ? 'Bloqueio desligado: o PC fica livre.' : 'Bloqueio do PC ligado de novo.'); }
    catch (err) { toast(err.message,true); }
    finally { bq.disabled = false; }
    ocupado = false; return carregar();
   }
   const botao = e.target.closest('#rom-finalizar,#rom-retomar,#rom-cancelar');
   if (!c || !botao || botao.disabled) return;
   const perguntas = {
    'rom-finalizar':['Finalizar no Procfit',`O programa do PC vai ler o Diverg. e gravar (Ctrl+G) o romaneio ${c.romaneio}${c.situacao !== 'aberta' ? ' assim que abrir no Procfit e lançar os itens' : ''}. Se houver divergência, ele grava do mesmo jeito e o romaneio fica com o selo "Diverg.". Depois disso ele não recebe mais itens.`],
    'rom-cancelar':['Cancelar conferência', c.editar_procfit
     ? `Cancelar a correção do romaneio ${c.romaneio}? Ele volta para "Com divergência".${c.situacao === 'fila' ? '' : ' O programa do PC aperta o X (Cancelar) no Procfit, que descarta o que não foi gravado na edição. Confira a conferência no Procfit.'}`
     : c.situacao === 'fila'
     ? `Tirar o romaneio ${c.romaneio} da fila? Ele ainda não foi ao Procfit; os itens bipados são descartados e ele volta para os Romaneios pendentes.`
     : `Cancelar a conferência do romaneio ${c.romaneio}? O programa do PC aperta o X (Cancelar) no Procfit e o romaneio volta para os Romaneios pendentes, para ser bipado de novo do zero.`]
   };
   if (perguntas[botao.id]){
    const dlg = document.querySelector('#confirm-dialog');
    if (dlg?.open) dlg.close('cancel');            // um aviso antigo aberto impedia o novo de aparecer
    let ok = false;
    try { ok = await confirmDialog(...perguntas[botao.id]); } catch (err) { avisar(`Não consegui abrir a confirmação: ${err.message}`); return; }
    if (!ok) return;
   }
   const [rota, sucesso] = { 'rom-finalizar':['/romaneios/finalizar','Finalização pedida: o programa do PC vai ler o Diverg. e gravar.'],
    'rom-retomar':['/romaneios/retomar','Retomado.'], 'rom-cancelar':['/romaneios/cancelar', c.editar_procfit ? 'Correção cancelada: o romaneio voltou para "Com divergência".' : 'Conferência cancelada: o romaneio voltou para os pendentes.'] }[botao.id];
   const texto = botao.textContent; botao.disabled = true; botao.textContent = 'Enviando…'; avisar('');
   try {
    if (botao.id === 'rom-finalizar'){
     // V168: o produto que estava sendo bipado é lançado e a fila de envio vai toda antes de finalizar.
     if (c.id === selecionada()?.id) antesDeFinalizar?.();
     await enviarFila(c.id); await enviarFila(c.id);           // o 2º pega o que entrou durante o 1º
     const resto = filaDe(c.id).length;
     if (resto) throw new Error(`${resto} produto(s) ainda não chegaram ao site (veja "Não entraram" ou espere a conexão). Reenvie ou descarte antes de finalizar.`);
    }
    if (botao.id === 'rom-finalizar' && guardadosDe(c.id).length) await enviarGuardados(c.id);   // V143: guardados vão antes
    await request(rota,{method:'POST',body:{conferencia_id:c.id}}); toast(botao.id === 'rom-finalizar' ? 'Finalização pedida: o PC grava em segundo plano. Já pode começar o próximo romaneio.' : sucesso);
    if (botao.id === 'rom-finalizar'){ selId = null; sessionStorage.removeItem('rom-selecionada'); chaveForm = ''; }   // V166: tela livre
    if (botao.id === 'rom-cancelar'){ salvarGuardados(c.id, []); salvarFila(c.id, []); } }
   catch (err) { avisar(err.message); toast(err.message,true); }
   finally { botao.disabled = false; botao.textContent = texto; }
   ocupado = false; await carregar();
  });
  function avisar(msg){
   let el = document.querySelector('#rom-msg');
   if (!el){ el = document.createElement('div'); el.id = 'rom-msg'; el.className = 'notice warn'; document.querySelector('#rom-finalizar')?.parentElement?.after(el); }
   el.textContent = msg; el.hidden = !msg;
  }
  // Paginação (pendentes e histórico): Anterior/Próxima e itens por página.
  $('#rom-root').addEventListener('click', e => {
   const b = e.target.closest('[data-rom-pag-ir]'); if (!b || b.disabled) return;
   const k = b.closest('[data-rom-pag]').dataset.romPag; paginas[k].p += Number(b.dataset.romPagIr);
   if (k === 'pend'){ assinaturaPend = ''; desenharPendentes(); } else desenharLista(true);
  });
  $('#rom-root').addEventListener('change', e => {
   const s = e.target.closest('[data-rom-pag-n]'); if (!s) return;
   const k = s.closest('[data-rom-pag]').dataset.romPag; paginas[k] = { p:0, n:Number(s.value) };
   if (k === 'pend'){ assinaturaPend = ''; desenharPendentes(); } else desenharLista(true);
  });
  $('#rom-lista').addEventListener('change', e => {
   const c = e.target.closest('[data-rom-sel]'); if (!c) return;
   if (c.checked) selecionados.add(c.dataset.romSel); else selecionados.delete(c.dataset.romSel);
   c.closest('tr')?.classList.toggle('rom-sel', c.checked); desenharBarraNota();
  });
  $('#rom-sel-todos').onchange = e => {
   const disp = (dados?.conferencias || []).filter(podeNota);
   if (e.target.checked) disp.forEach(c => selecionados.add(c.id)); else selecionados.clear();
   desenharLista();
  };
  $('#rom-gerar-nota').onclick = async ev => {
   const btn = ev.currentTarget, todas = dados?.conferencias || [];
   const escolhidos = todas.filter(c => selecionados.has(c.id));   // na ordem da lista
   if (!escolhidos.length) return;
   if (!await confirmDialog('Gerar nota', `O programa do PC vai abrir no Procfit a tela "Geração de Notas do Faturamento do Depósito", criar um registro novo (Ctrl+I) e digitar ${escolhidos.length} romaneio(s): ${escolhidos.map(c => c.romaneio).join(', ')}. No fim ele marca "Processar S/N" e grava a nota (Ctrl+G). O formulário de retirada fica na aba Retiradas. Romaneio com Diverg. não entra na nota.`)) return;
   btn.disabled = true; btn.textContent = 'Enviando…';
   try { await request('/romaneios/notas',{method:'POST',body:{conferencias:escolhidos.map(c => c.id)}}); selecionados.clear(); toast('Nota pedida. O programa do PC vai lançar os romaneios.'); }
   catch (err) { toast(err.message,true); }
   ocupado = false; await carregar();
  };
  $('#rom-nota').addEventListener('click', async e => {
   const b = e.target.closest('[data-rom-nota]'); if (!b || b.disabled) return;
   const tipo = b.dataset.romNota;
   if (tipo === 'cancelar' && !await confirmDialog('Cancelar nota','Cancelar esta nota no site? Os romaneios voltam a poder entrar em outra nota e o programa do PC aperta o X (Cancelar) na Geração de Notas do Procfit.')) return;
   if (tipo === 'retomar' && !await confirmDialog('Tentar de novo','O programa vai fazer tudo de novo: aperta o X (Cancelar) no registro que ficou pela metade, depois Ctrl+I e todos os romaneios. Se a nota já foi gravada no Procfit, cancele aqui em vez de tentar de novo. Continuar?')) return;
   // V122: o PC não conseguiu ler o Depósito Faturamento → pede aqui (vai no formulário de retirada).
   let deposito;
   if (tipo === 'concluir' && !(dados?.notas || []).find(x => x.id === b.dataset.id)?.deposito_faturamento){
    const v = window.prompt('Número do Depósito Faturamento desta nota (aparece no topo da Geração de Notas no Procfit). Deixe em branco se não souber.', '');
    if (v === null) return;
    deposito = v.replace(/\D/g, '') || undefined;
   }
   b.disabled = true;
   try { await request(`/romaneios/notas/${tipo}`,{method:'POST',body:{id:b.dataset.id, ...(deposito ? {deposito_faturamento:deposito} : {})}});
    toast({concluir:'Nota concluída. O formulário de retirada está na aba Retiradas.', retomar:'Nota de volta à fila.', cancelar:'Nota cancelada.'}[tipo]); }
   catch (err) { toast(err.message,true); b.disabled = false; }
   ocupado = false; await carregar();
  });
  // V122: aba Retiradas (formulário "Retirada de Loja" de cada nota).
  // V129: Depósitos de Faturamento marcados (Retirada de todos / Imprimir documentos de todos).
  const selRet = new Set(); let retDados = null, retTimer = null;
  // V130: duas etapas — o PC junta os documentos num PDF (sem imprimir); a pessoa visualiza e só então manda imprimir.
  const IMP_SIT = { pendente:['Na fila do PC','amber'], coletando:['Juntando documentos…','amber'], pronta:['Pronto: visualize e imprima','green'],
   imprimir:['Na fila da impressora','amber'], imprimindo:['Imprimindo…','amber'], impressa:['Enviada à impressora','green'],
   erro:['Parada com erro','red'], cancelada:['Cancelada',''] };
  const IMP_ANDANDO = ['pendente','coletando','imprimir','imprimindo'];
  function situacaoNfe(n){
   if (n.siga) return `${pill('Nota do Siga','blue')}<small class="ret-sit-dica">documentos: só o Romaneio Inverso</small>`;   // V146
   if (n.situacao !== 'concluida') return `${pill('Lançada','amber')}<small class="ret-sit-dica">finalize no Procfit</small>`;
   if (n.nfe_situacao === 'processada') return pill('NF-e processada','green') + (n.nfe_motivo ? `<small class="ret-sit-dica">${H(n.nfe_motivo)}</small>` : '');
   if (n.nfe_situacao === 'verificar' || n.nfe_situacao === 'verificando') return `${pill('Verificando NF-e…','amber')}<small class="ret-sit-dica">o PC lê o Motivo no Procfit</small>`;
   if (n.nfe_situacao === 'standby') return `${pill('StandBy — nota não gerada','red')}<small class="ret-sit-dica">${H(n.nfe_motivo || n.nfe_mensagem || 'Motivo diferente de 104-Lote processado')}</small>`;
   return `${pill('NF-e não verificada','')}<small class="ret-sit-dica">toque em Verificar</small>`;
  }
  /** V131: um quadro por PDF de documentos. O PDF juntado fica guardado (sem descartar) até imprimir — sempre com
   *  Visualizar antes — e é apagado 24 h depois da impressão; dentro desse prazo dá para imprimir de novo. */
  // V154: o X fecha o quadro só nesta tela (o PDF continua guardado e aparece no modal Imprimir documentos).
  // Guardado por id + situação: se a situação mudar (ex.: imprimindo → impressa), o quadro volta a aparecer.
  const CHAVE_IMP_FECHADAS = 'rom-imp-fechadas';
  const impFechadas = () => { try { const v = JSON.parse(localStorage.getItem(CHAVE_IMP_FECHADAS) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
  const fecharImp = (id, sit) => { try { localStorage.setItem(CHAVE_IMP_FECHADAS, JSON.stringify([...impFechadas(), `${id}:${sit}`].slice(-200))); } catch { /* sem storage */ } };
  function desenharImpressao(){
   const fechadas = new Set(impFechadas());
   const box = $('#rom-ret-impressao'), lista = (retDados?.impressoes || []).filter(i => !fechadas.has(`${i.id}:${i.situacao}`));
   box.innerHTML = lista.map(i => quadroImpressao(i, true)).join('');
  }
  /** Quadro de um PDF de documentos (na aba Retiradas, com X para fechar; e dentro do modal Imprimir documentos). */
  function quadroImpressao(i, comFechar){
   const imps = retDados?.impressoras || [], horas = retDados?.guarda_horas || 24;
   const hora = v => v ? new Date(v).toLocaleString('pt-BR', { timeZone:'America/Sao_Paulo', day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' }) : '';
    const [t, k] = IMP_SIT[i.situacao] || [i.situacao, ''];
    const podeImprimir = i.arquivo && ['pronta','impressa'].includes(i.situacao);
    const escolher = !podeImprimir ? '' : imps.length
     ? `<label class="ret-imp-escolha">Impressora<select data-ret-impressora="${H(i.id)}">${imps.map(x => `<option${x === (i.impressora || retDados.impressora_padrao) ? ' selected' : ''}>${H(x)}</option>`).join('')}</select></label>`
     : '<small>O programa do PC ainda não mandou a lista de impressoras: ligue o Conector e toque em Atualizar.</small>';
    const guarda = i.situacao === 'impressa' && i.arquivo && i.feita_em
     ? `<br><small>Impresso em ${H(hora(i.feita_em))}. O PDF fica guardado até ${H(hora(Date.parse(i.feita_em) + horas * 3600000))} e depois é apagado.</small>`
     : i.situacao === 'pronta' ? '<br><small>PDF guardado: visualize e imprima quando quiser.</small>' : '';
    const x = comFechar ? `<button type="button" class="btn-outline" data-ret-imp="fechar" data-id="${H(i.id)}" data-sit="${H(i.situacao)}"
      title="Fechar este quadro (o PDF continua guardado)" aria-label="Fechar este quadro" style="position:absolute;top:.35rem;right:.35rem;min-width:0;padding:.1rem .55rem;line-height:1.2">×</button>` : '';
    return `<div class="notice rom-aviso" style="position:relative;${comFechar ? 'padding-right:2.6rem' : ''}">${x}<strong>Documentos ${H((i.depositos || []).join(', ') || '')}</strong> — ${pill(t, k)}
     ${(i.notas || []).length} Depósito(s)${i.paginas ? `, ${H(i.paginas)} página(s)` : ''}${i.impressora && i.situacao !== 'pronta' ? `, impressora ${H(i.impressora)}` : ''}
     ${i.progresso ? `<br><small>${H(i.progresso)}</small>` : ''}${i.mensagem && i.situacao !== 'impressa' ? `<br><small>${H(i.mensagem)}</small>` : ''}${guarda}
     ${escolher}
     <div class="ret-acoes">${i.arquivo ? `<button type="button" class="btn-outline" data-ret-imp="ver" data-id="${H(i.id)}" data-icon-keep-label>Visualizar</button>` : ''}
     ${podeImprimir && imps.length ? `<button type="button" class="primary" data-ret-imp="imprimir" data-id="${H(i.id)}" data-icon-keep-label>${i.situacao === 'impressa' ? 'Imprimir de novo' : 'Imprimir'}</button>` : ''}
     ${i.situacao === 'erro' ? `<button type="button" class="btn-outline" data-ret-imp="retomar" data-id="${H(i.id)}">Tentar de novo</button>` : ''}
     ${['pendente','erro'].includes(i.situacao) && !i.arquivo ? `<button type="button" class="btn-outline" data-ret-imp="cancelar" data-id="${H(i.id)}">Cancelar</button>` : ''}</div></div>`;
  }
  function atualizarBotoesRet(){
   const prontos = (retDados?.retiradas || []).filter(n => n.pronta);
   for (const x of [...selRet]) if (!prontos.some(n => n.id === x)) selRet.delete(x);
   $('#rom-ret-imprimir').disabled = !selRet.size; $('#rom-ret-docs').disabled = !selRet.size;
   $('#rom-ret-imprimir').textContent = selRet.size ? `Imprimir retirada (${selRet.size})` : 'Imprimir retirada';
   $('#rom-ret-docs').textContent = selRet.size ? `Imprimir documentos (${selRet.size})` : 'Imprimir documentos';
   $('#rom-ret-todos').textContent = prontos.length && prontos.every(n => selRet.has(n.id)) ? 'Desmarcar todos' : 'Marcar todos';
   $('#rom-ret-todos').disabled = !prontos.length;
  }
  async function carregarRetiradas(){
   const box = $('#rom-retiradas-lista');
   clearTimeout(retTimer);
   try {
    retDados = await request('/romaneios/retiradas');
    if (!box?.isConnected) return;                                   // V139: saiu da tela durante a consulta
    const lista = retDados.retiradas || [];
    box.innerHTML = !lista.length ? '<div class="notice">Nenhum Depósito de Faturamento nos últimos 60 dias.</div>' :
     table(['','Data','Depósito Faturamento','Destino','Romaneios','Volumes','NF-e','Ações'], lista.map(n => `<tr>
      <td><input type="checkbox" class="row-select" data-ret-sel="${H(n.id)}"${selRet.has(n.id) ? ' checked' : ''}${n.pronta ? ''
       : ` disabled title="${n.nfe_situacao === 'standby' ? 'StandBy: a NF-e não está com 104-Lote processado' : 'Espere a verificação da NF-e (104-Lote processado)'}"`}
       aria-label="Marcar o Depósito ${H(n.deposito_faturamento || '')}"></td>
      <td>${dtBR(n.concluida_em || n.lancada_em || n.criado_em)}</td><td>${n.siga ? `Siga · inserido ${dtBR(n.criado_em)}` : H(n.deposito_faturamento || '—')}</td>
      <td>${H(n.destino || '—')}${n.destino_nome ? `<br><small>${H(n.destino_nome)}</small>` : ''}</td><td>${H(n.romaneios)}</td><td>${H(n.volumes)}</td>
      <td>${situacaoNfe(n)}</td>
      <td><div class="ret-acoes">
       ${n.documentos ? `<button type="button" class="btn-outline" data-ret-docs="${H(n.id)}" data-icon-keep-label>Imprimir documentos</button>` : ''}
       ${!n.siga && n.situacao === 'concluida' && !['verificar','verificando'].includes(n.nfe_situacao) && n.nfe_situacao !== 'processada'
        ? `<button type="button" class="btn-outline" data-ret-verificar="${H(n.id)}" data-icon-keep-label title="Ler de novo o Motivo da NF-e no Procfit">Verificar</button>` : ''}
       <button type="button" class="btn-outline danger" data-ret-apagar="${H(n.id)}" data-dep="${H(n.deposito_faturamento || '')}" data-qtd="${H(n.romaneios)}" data-icon-keep-label>Apagar</button>
      </div></td></tr>`));
    desenharImpressao(); atualizarBotoesRet();
    // Enquanto o PC verifica uma NF-e ou imprime, a lista se atualiza sozinha.
    const andando = lista.some(n => ['verificar','verificando'].includes(n.nfe_situacao)) || (retDados.impressoes || []).some(i => IMP_ANDANDO.includes(i.situacao));
    if (andando) retTimer = setTimeout(() => { if (!$('#rom-retiradas')?.hidden) carregarRetiradas(); }, 5000);
   } catch (err) { if (box?.isConnected) box.innerHTML = `<div class="notice warn">${H(err.message)}</div>`; }
  }
  /** V129/V130: pede ao PC que junte os documentos dos Depósitos `ids` (Romaneio Inverso > NF-e de cada romaneio) num PDF.
   *  Nada vai para a impressora aqui: com o PDF pronto, a pessoa visualiza, escolhe a impressora e aperta Imprimir. */
  function pedirDocumentos(ids){
   const { d, corpo } = abrirModal('Imprimir documentos', null);
   const deps = (retDados.retiradas || []).filter(n => ids.includes(n.id));
   const roms = deps.reduce((s, n) => s + Number(n.romaneios || 0), 0);
   // V154: PDF já juntado com esses Depósitos (guardado ou já impresso nas últimas 24 h): imprime por aqui mesmo.
   const existentes = (retDados.impressoes || []).filter(i => i.arquivo && (i.notas || []).some(x => ids.includes(x)))
    .sort((a, b) => ids.every(x => (b.notas || []).includes(x)) - ids.every(x => (a.notas || []).includes(x)));
   const jaTem = existentes.length ? `<div class="ret-docs-existentes"><p><strong>${existentes.length > 1 ? 'Estes documentos já foram juntados' : 'Este documento já foi juntado'}:</strong>
     visualize e imprima por aqui, sem juntar de novo.</p>${existentes.map(i => quadroImpressao(i, false)).join('')}
     <p class="footer-hint">Ou junte de novo (o PC abre tudo no Procfit outra vez):</p></div>` : '';
   corpo.innerHTML = `${jaTem}<form class="rom-form" id="ret-docs-form">
    <p>${deps.length} Depósito(s) de Faturamento, ${roms} romaneio(s): ${deps.map(n => H(n.deposito_faturamento || '—')).join(', ')}.</p>
    <p class="footer-hint">1) O programa do PC abre no Procfit o Romaneio Inverso e a NF-e de cada romaneio e junta tudo num PDF só, na ordem
     (Romaneio Inverso 1 › NF-e 1 › Romaneio Inverso 2 › NF-e 2…). O PC fica bloqueado enquanto isso (uns 20 s por romaneio).<br>
     2) Com o PDF pronto aparece aqui <strong>Visualizar</strong>: confira, escolha a impressora e toque em <strong>Imprimir</strong>. Nada é impresso antes disso.<br>
     O PDF fica guardado até você imprimir (pode ser mais tarde) e é apagado 24 h depois da impressão.</p>
    <div class="ret-acoes"><button type="submit" class="${existentes.length ? 'btn-outline' : 'primary'}">${existentes.length ? 'Juntar de novo' : 'Juntar documentos'}</button></div></form>`;
   corpo.addEventListener('click', async e => {
    const imp = e.target.closest('[data-ret-imp]');
    if (!imp) return;
    if (await acaoImpressao(imp) && imp.dataset.retImp !== 'ver') d.close();
   });
   corpo.querySelector('#ret-docs-form').onsubmit = async e => {
    e.preventDefault(); const btn = e.target.querySelector('[type=submit]'); btn.disabled = true;
    try { await request('/romaneios/impressoes',{method:'POST',body:{notas:ids}});
     toast('Pedido enviado: o programa do PC vai juntar os documentos do Procfit. Depois é só visualizar e imprimir.'); d.close(); selRet.clear(); }
    catch (err) { toast(err.message,true); btn.disabled = false; return; }
    await carregarRetiradas();
   };
  }
  function imprimirRetirada(r){
   const data = r.data ? new Date(r.data).toLocaleDateString('pt-BR', { timeZone:'America/Sao_Paulo' }) : '';
   // V123: uma folha A4 por via (cabem ~40 romaneios por folha); mais que isso, a via continua na folha seguinte.
   const longa = true, vazias = Math.max(0, LINHAS_RETIRADA - r.linhas.length);
   const via = nome => `<div class="ret-via">
    <div class="ret-topo"><img src="/assets/logo-retirada.jpg" alt=""><div class="ret-titulo"><strong>RETIRADA DE LOJA</strong><small>${H(nome)}</small></div></div>
    <table class="ret-cab"><colgroup><col style="width:11%"><col style="width:17%"><col style="width:15%"><col style="width:57%"></colgroup>
     <tr><th>DATA:</th><td>${H(data)}</td><th>RETIRADO POR:</th><td class="ret-branco"></td></tr>
     <tr><th>LOJA:</th><td>${H(r.loja)}</td><th>PLACA:</th><td class="ret-branco"></td></tr></table>
    <table class="ret-itens"><thead><tr><th>Produto</th><th>DESTINO</th><th>TIPO DE VOL.</th><th>VOLUME</th></tr></thead><tbody>
     ${r.linhas.map(l => `<tr><td>${H(l.romaneio)}</td><td>${H(l.destino || r.destino || '')}</td><td>Caixa</td><td>${H(l.volumes)}</td></tr>`).join('')}
     ${'<tr><td>&nbsp;</td><td></td><td></td><td></td></tr>'.repeat(vazias)}</tbody>
     <tfoot><tr><th colspan="3">TOTAL DE VOLUMES:</th><th>${H(r.total)}</th></tr></tfoot></table>
    <div class="ret-assin"><div><span></span>Responsável pela Liberação - Lj</div><div class="ret-carimbo" aria-label="Espaço para o carimbo da loja"></div><div><span></span>Assinatura do Motorista</div></div></div>`;
   document.querySelector('#rom-print')?.remove();
   const el = document.createElement('div'); el.id = 'rom-print';
   // V124: o estilo da folha vai junto com o formulário (um app.css antigo no cache do navegador não muda a impressão).
   el.innerHTML = `<style>${ESTILO_RETIRADA}</style><div class="${longa ? 'ret-longa' : ''}">${via('1ª via')}<div class="ret-corte"></div>${via('2ª via')}</div>`;
   document.body.appendChild(el); document.body.classList.add('rom-imprimindo');
   const fim = () => { document.body.classList.remove('rom-imprimindo'); el.remove(); window.removeEventListener('afterprint', fim); };
   window.addEventListener('afterprint', fim);
   const img = el.querySelector('img');
   const ir = () => setTimeout(() => window.print(), 50);
   if (img.complete) ir(); else { img.onload = ir; img.onerror = ir; }
  }
  $('#rom-retiradas').addEventListener('change', e => {
   const c = e.target.closest('[data-ret-sel]'); if (!c) return;
   if (c.checked) selRet.add(c.dataset.retSel); else selRet.delete(c.dataset.retSel);
   atualizarBotoesRet();
  });
  $('#rom-ret-todos').onclick = () => {
   const prontos = (retDados?.retiradas || []).filter(n => n.pronta);
   const todos = prontos.every(n => selRet.has(n.id));
   selRet.clear(); if (!todos) prontos.forEach(n => selRet.add(n.id));
   document.querySelectorAll('[data-ret-sel]').forEach(c => { c.checked = selRet.has(c.dataset.retSel); });
   atualizarBotoesRet();
  };
  // V129: uma retirada com os romaneios de todos os Depósitos marcados (qualquer conferente da loja).
  $('#rom-ret-imprimir').onclick = async () => {
   const b = $('#rom-ret-imprimir'); if (!selRet.size) return;
   b.disabled = true;
   try { const r = await request(`/romaneios/retirada?ids=${encodeURIComponent([...selRet].join(','))}`); imprimirRetirada(r.retirada); }
   catch (err) { toast(err.message,true); }
   b.disabled = false;
  };
  $('#rom-ret-docs').onclick = () => { if (selRet.size) pedirDocumentos([...selRet]); };
  // V146: Romaneio do Siga — nota já gerada no Siga, identificada pela data da inserção. Entra na Retirada; nos
  // documentos o PC junta só o Romaneio Inverso (sem NF-e). Vários romaneios seguidos de uma vez. Pede a senha de login.
  $('#rom-ret-siga').onclick = () => {
   const { d, corpo } = abrirModal('Romaneio do Siga', null);
   const hoje = new Date().toLocaleDateString('pt-BR', { timeZone:'America/Sao_Paulo' });
   const linha = () => `<div class="ret-siga-linha" style="display:flex;gap:.5rem;align-items:end;flex-wrap:wrap">
     <label style="flex:2 1 10rem">Nº do Romaneio<input name="romaneio" inputmode="numeric" maxlength="15"></label>
     <label style="flex:1 1 6rem">Volumes<input name="volumes" inputmode="numeric" maxlength="4" value="1" placeholder="1" title="Mínimo 1. Em branco = 1."></label>
     <button type="button" class="btn-outline" data-siga-tirar title="Tirar esta linha" aria-label="Tirar esta linha">×</button></div>`;
   corpo.innerHTML = `<form class="rom-form" id="ret-siga-form" autocomplete="off">
    <p class="footer-hint">Para romaneio já concluído com a nota feita no <strong>Siga</strong>. Todos entram juntos num só Depósito, como nota já gerada com a
     <strong>data da inserção (${H(hoje)})</strong> e aparece na <strong>Retirada</strong>. No Imprimir documentos o PC junta só o
     <strong>Romaneio Inverso</strong> dele (sem NF-e). O romaneio tem de ser novo no site. Volumes: mínimo 1 (em branco = 1). Enter passa para o próximo romaneio.</p>
    <div id="ret-siga-linhas">${linha()}</div>
    <div class="ret-acoes"><button type="button" class="btn-outline" id="ret-siga-mais">+ Outro romaneio</button></div>
    <label>Empresa Destino (todos os romaneios acima)<input name="destino" inputmode="numeric" maxlength="10" value="2010"></label>
    <label>Sua senha de login<input name="senha" type="password" inputmode="numeric" maxlength="12" autocomplete="current-password" required></label>
    <div class="ret-acoes"><button type="submit" class="primary">Enviar para a Retirada</button></div></form>`;
   const f = corpo.querySelector('#ret-siga-form'), box = f.querySelector('#ret-siga-linhas');
   const mais = () => { box.insertAdjacentHTML('beforeend', linha()); box.lastElementChild.querySelector('[name=romaneio]').focus(); };
   f.querySelector('#ret-siga-mais').onclick = mais;
   f.elements.destino.addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, ''); });
   box.addEventListener('input', e => { if (e.target.name === 'romaneio' || e.target.name === 'volumes') e.target.value = e.target.value.replace(/\D/g, ''); });
   box.addEventListener('click', e => { const x = e.target.closest('[data-siga-tirar]'); if (!x) return;
    if (box.children.length > 1) x.closest('.ret-siga-linha').remove(); else box.querySelectorAll('input').forEach(i => { i.value = ''; }); });
   // Enter no romaneio/volumes: vai para a linha seguinte (ou cria uma) em vez de enviar — lançar vários seguidos.
   box.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return; e.preventDefault();
    const l = e.target.closest('.ret-siga-linha');
    if (e.target.name === 'romaneio') return l.querySelector('[name=volumes]').focus();
    const prox = l.nextElementSibling; if (prox) prox.querySelector('[name=romaneio]').focus(); else mais();
   });
   box.querySelector('[name=romaneio]').focus();
   f.onsubmit = async e => {
    e.preventDefault(); const btn = f.querySelector('[type=submit]');
    const romaneios = [...box.querySelectorAll('.ret-siga-linha')].map(l => ({ romaneio:l.querySelector('[name=romaneio]').value.trim(),
     volumes:l.querySelector('[name=volumes]').value === '' ? null : Number(l.querySelector('[name=volumes]').value) })).filter(x => x.romaneio);
    if (!romaneios.length) { toast('Digite o número do romaneio.', true); return box.querySelector('[name=romaneio]').focus(); }
    const zero = romaneios.find(x => x.volumes !== null && x.volumes < 1);   // V147: volume nunca 0
    if (zero) { toast(`Volumes do romaneio ${zero.romaneio}: mínimo 1.`, true); return; }
    btn.disabled = true;
    try {
     const r = await request('/romaneios/siga',{method:'POST',body:{romaneios, destino:f.elements.destino.value.trim() || '2010', senha:f.elements.senha.value}});
     toast(`${r.inseridos || romaneios.length} romaneio(s) do Siga enviado(s) juntos para a Retirada.`); d.close();
    } catch (err) { toast(err.message,true); f.elements.senha.value = ''; btn.disabled = false; return; }
    await carregarRetiradas();
   };
  };
  $('#rom-retiradas').addEventListener('click', async e => {
   const docs = e.target.closest('[data-ret-docs]');
   if (docs) return pedirDocumentos([docs.dataset.retDocs]);
   const ver = e.target.closest('[data-ret-verificar]');
   if (ver){
    if (!await confirmDialog('Verificar NF-e', 'O programa do PC vai abrir no Procfit a NF de Faturamento do 1º romaneio deste Depósito e ler o Motivo (uns 20 s, com o PC bloqueado). "104-Lote processado" libera a retirada e os documentos. Continuar?')) return;
    ver.disabled = true;
    try { await request('/romaneios/notas/verificar',{method:'POST',body:{id:ver.dataset.retVerificar}}); toast('Verificação pedida ao programa do PC.'); }
    catch (err) { toast(err.message,true); }
    return carregarRetiradas();
   }
   const apg = e.target.closest('[data-ret-apagar]');
   if (apg){
    const dep = apg.dataset.dep ? ` ${apg.dataset.dep}` : '';
    if (!await confirmDialog('Apagar Depósito de Faturamento', `Apagar do site o Depósito de Faturamento${dep} e os ${apg.dataset.qtd} romaneio(s) dele? Eles somem da lista de retiradas e dos romaneios feitos. Nada é mexido no Procfit.`)) return;
    apg.disabled = true;
    try { await request('/romaneios/notas/apagar',{method:'POST',body:{id:apg.dataset.retApagar}}); selRet.delete(apg.dataset.retApagar); toast('Depósito de Faturamento apagado.'); }
    catch (err) { toast(err.message,true); }
    return carregarRetiradas();
   }
   const imp = e.target.closest('[data-ret-imp]');
   if (imp) return acaoImpressao(imp);
  });
  /** Botões do quadro de um PDF de documentos (aba Retiradas e modal Imprimir documentos). true = feito. */
  async function acaoImpressao(imp){
   const tipo = imp.dataset.retImp;
   if (tipo === 'fechar'){                                           // V154: só esconde o quadro nesta tela
    fecharImp(imp.dataset.id, imp.dataset.sit); desenharImpressao(); return true;
   }
   if (tipo === 'ver'){
    // Abre a aba já no clique (o navegador não bloqueia) e depois aponta para o link curto do PDF.
    const w = window.open('', '_blank');
    try { const r = await request(`/romaneios/impressoes/pdf?id=${encodeURIComponent(imp.dataset.id)}`);
     if (w) w.location.href = r.url; else window.location.href = r.url; }
    catch (err) { w?.close(); toast(err.message,true); return false; }
    return true;
   }
   if (tipo === 'imprimir'){
    // V154: a impressora escolhida no mesmo quadro (na aba ou no modal).
    const impressora = (imp.closest('.rom-aviso') || document).querySelector(`[data-ret-impressora="${CSS.escape(imp.dataset.id)}"]`)?.value;
    if (!impressora) { toast('Escolha a impressora.',true); return false; }
    if (!await confirmDialog('Imprimir documentos', `Mandar o PDF juntado para a impressora ${impressora}?`)) return false;
    imp.disabled = true; let ok = true;
    try { await request('/romaneios/impressoes/imprimir',{method:'POST',body:{id:imp.dataset.id, impressora}}); toast('Enviado ao programa do PC para imprimir.'); }
    catch (err) { toast(err.message,true); ok = false; imp.disabled = false; }
    await carregarRetiradas(); return ok;
   }
   if (!await confirmDialog(tipo === 'cancelar' ? 'Cancelar pedido' : 'Tentar de novo',
    tipo === 'cancelar' ? 'Cancelar este pedido de documentos (ainda não virou PDF)? Se o PC parou no meio, feche no Procfit a janela que ficou aberta.'
     : 'O programa do PC vai continuar de onde parou (juntar de novo, ou voltar para você escolher a impressora). Continuar?')) return false;
   imp.disabled = true; let ok = true;
   try { await request('/romaneios/impressoes/acao',{method:'POST',body:{id:imp.dataset.id, tipo}}); }
   catch (err) { toast(err.message,true); ok = false; }
   await carregarRetiradas(); return ok;
  }
  $('#rom-retiradas-atualizar').onclick = carregarRetiradas;
  for (const b of document.querySelectorAll('[data-rom-secao]')) b.onclick = () => {
   const ret = b.dataset.romSecao === 'retiradas';
   document.querySelectorAll('[data-rom-secao]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
   document.querySelectorAll('#rom-root > section, #rom-root > details').forEach(s => {
    if (s.id === 'rom-retiradas') s.hidden = !ret;
    else if (s.id !== 'rom-login') s.hidden = ret;      // o quadro de login continua decidindo sozinho
   });
   $('#rom-root').classList.toggle('rom-modo-retiradas', ret);
   if (ret) carregarRetiradas();
  };
  for (const b of document.querySelectorAll('[data-rom-aba]')) b.onclick = () => { aba=b.dataset.romAba;
   document.querySelectorAll('[data-rom-aba]').forEach(x=>x.setAttribute('aria-pressed',String(x===b))); paginas.hist.p = 0; desenharLista(); };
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
   if (!document.hidden) carregar({ automatico:true });
  }, 3000);
 }
 return romaneios(...args);
}
