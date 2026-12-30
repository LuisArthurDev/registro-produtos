/* Interface do popup. Decide se a aba atual é o Forms, mostra o estado da contagem
 * e dispara o preenchimento ou abre a tela de estoque. */
const FORMS_RE = /^https:\/\/forms\.(office\.com|microsoft\.com|cloud\.microsoft)\//i;
const $ = s => document.querySelector(s);
const enviar = msg => new Promise(r => chrome.runtime.sendMessage(msg, r));

function dtBR(iso) {
  if (!iso) return '';
  try { return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); }
  catch { return ''; }
}

function mostrar(texto, tipo) {
  const el = $('#status');
  el.textContent = texto;
  el.className = 'status' + (tipo ? ' ' + tipo : '');
}

async function abaAtual() {
  const [aba] = await chrome.tabs.query({ active: true, currentWindow: true });
  return aba;
}

async function iniciar() {
  const aba = await abaAtual();
  const noForms = aba && FORMS_RE.test(aba.url || '');
  const r = await enviar({ acao: 'status' });

  if (r && r.erro === 'sem-app') {
    mostrar('Abra o sistema (vconferencia) numa aba e prepare a contagem.', 'aviso');
  } else if (r && r.erro === 'sem-contagem') {
    mostrar('Nenhuma contagem preparada. No sistema, toque em "Preencher o Forms" ou salve a contagem.', 'aviso');
  } else if (r && r.ok) {
    const n = Object.keys(r.dado.respostas).length;
    mostrar(`Contagem pronta: ${n} produto(s)${r.dado.em ? ' · ' + dtBR(r.dado.em) : ''}.`, 'ok');
  } else {
    mostrar('Não consegui ler a contagem. Recarregue a aba do sistema.', 'aviso');
  }

  const btn = $('#btn-preencher');
  if (!noForms) {
    btn.disabled = true;
    btn.title = 'Abra a página do Microsoft Forms nesta aba.';
    if (r && r.ok) mostrar($('#status').textContent + ' Abra o Microsoft Forms para preencher.', 'ok');
  } else {
    btn.disabled = !(r && r.ok);
  }
  btn.dataset.tab = aba ? String(aba.id) : '';
}

$('#btn-preencher').addEventListener('click', async () => {
  const btn = $('#btn-preencher');
  const tabId = Number(btn.dataset.tab);
  if (!tabId) return;
  btn.disabled = true;
  mostrar('Preenchendo o Forms…');
  const r = await enviar({ acao: 'preencher', tabId });
  if (r && r.ok) {
    mostrar(`Pronto: ${r.total} produto(s) lançados. Confira e clique em Enviar no Forms.`, 'ok');
    setTimeout(() => window.close(), 1800);
  } else if (r && r.erro === 'sem-contagem') {
    mostrar('Nenhuma contagem preparada no sistema. Prepare-a e tente de novo.', 'aviso');
    btn.disabled = false;
  } else if (r && r.erro === 'sem-app') {
    mostrar('Abra o sistema numa aba e prepare a contagem.', 'aviso');
    btn.disabled = false;
  } else {
    mostrar('Não consegui preencher. Veja se está na primeira página do Forms.', 'aviso');
    btn.disabled = false;
  }
});

$('#btn-estoque').addEventListener('click', () => {
  enviar({ acao: 'estoque' });
  window.close();
});

iniciar();
