/* Service worker (MV3) da extensão Contagem GLP-1.
 * - Lê a contagem mais recente que o site guardou em localStorage['rv_glp1_forms'].
 * - Injeta o preenchedor no Microsoft Forms (mundo MAIN, ignora o CSP da página).
 * Nada sai do navegador: a extensão só lê o que você já preparou no site aberto.
 */
const APP_MATCHES = [
  'https://vconferencia.vercel.app/*',
  'https://conferencia-ecru.vercel.app/*'
];
const APP_URL = 'https://vconferencia.vercel.app';

// Procura uma aba do sistema aberta e lê a contagem guardada no localStorage dela.
async function lerContagem() {
  const abas = await chrome.tabs.query({ url: APP_MATCHES });
  if (!abas.length) return { erro: 'sem-app' };
  for (const aba of abas) {
    try {
      const [res] = await chrome.scripting.executeScript({
        target: { tabId: aba.id },
        func: () => { try { return localStorage.getItem('rv_glp1_forms'); } catch { return null; } }
      });
      const bruto = res && res.result;
      if (bruto) {
        const dado = JSON.parse(bruto);
        if (dado && dado.respostas && Object.keys(dado.respostas).length) return { ok: true, dado };
      }
    } catch { /* aba sem permissão/fechando */ }
  }
  return { erro: 'sem-contagem' };
}

// Injeta no Forms: define as respostas e roda o preenchedor já testado.
async function preencher(tabId) {
  const r = await lerContagem();
  if (r.erro) return r;
  const { respostas, ident } = r.dado;
  await chrome.scripting.executeScript({
    target: { tabId }, world: 'MAIN',
    func: (resp, id) => { window.RESPOSTAS_GLP1 = resp; window.IDENT_GLP1 = id; delete window.OPCOES_GLP1; },
    args: [respostas, ident || {}]
  });
  await chrome.scripting.executeScript({
    target: { tabId }, world: 'MAIN', files: ['forms-glp1-console.js']
  });
  return { ok: true, total: Object.keys(respostas).length, em: r.dado.em };
}

chrome.runtime.onMessage.addListener((msg, _sender, responder) => {
  (async () => {
    try {
      if (msg.acao === 'status') return responder(await lerContagem());
      if (msg.acao === 'preencher') return responder(await preencher(msg.tabId));
      if (msg.acao === 'estoque') {
        await chrome.tabs.create({ url: APP_URL + '/#saldo' });
        return responder({ ok: true });
      }
      responder({ erro: 'acao-desconhecida' });
    } catch (e) { responder({ erro: 'excecao', detalhe: String(e && e.message || e) }); }
  })();
  return true; // resposta assíncrona
});
