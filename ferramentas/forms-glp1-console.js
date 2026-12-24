/* ============================================================================
 * Preenchedor automático do Forms da Contagem GLP-1
 * ----------------------------------------------------------------------------
 * COMO USAR:
 *  1) Abra o formulário do Microsoft Forms (a página de responder).
 *  2) Abra o Console do navegador (F12 → aba "Console").
 *  3) Cole a linha de respostas (gerada pelo sistema ao finalizar a contagem),
 *     algo como:  window.RESPOSTAS_GLP1 = { "5282": {divergencia:false}, ... };
 *  4) Cole TODO este arquivo e aperte Enter.
 *  5) Confira o preenchimento e clique em ENVIAR você mesmo (o script NÃO envia).
 *
 * Para só SIMULAR (ver o que ele faria, sem clicar em nada), antes de colar:
 *     window.OPCOES_GLP1 = { dryRun: true };
 *
 * Formato de cada resposta (por código interno do produto):
 *   "5282": { divergencia: false }                        // sem divergência → "Não"
 *   "1234": { divergencia: true, fisico: 10, procfit: 12 } // com divergência → "Sim" + números
 * ========================================================================== */
(() => {
  const RESPOSTAS = window.RESPOSTAS_GLP1 || {};
  const OPCOES = Object.assign({ dryRun: false }, window.OPCOES_GLP1 || {});

  if (!Object.keys(RESPOSTAS).length) {
    console.warn('Nenhuma resposta carregada. Cole antes: window.RESPOSTAS_GLP1 = { ... }');
    return;
  }

  const norm = s => (s || '').toString().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function espera(fn, ms = 4000) { const t = Date.now(); while (Date.now() - t < ms) { const v = fn(); if (v) return v; await sleep(80); } return null; }
  // Extrai o código do produto do subtítulo "Código do produto: 5282" (ou qualquer número com 3+ dígitos).
  const codigoTexto = s => { const n = norm(s); const m = n.match(/codigo do produto[:\s]*([0-9]+)/) || n.match(/\b(\d{3,})\b/); return m ? m[1] : null; };

  function setInput(input, value) {
    const proto = input.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    const set = Object.getOwnPropertyDescriptor(proto, 'value').set;
    set.call(input, String(value));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.dispatchEvent(new Event('blur', { bubbles: true }));
  }

  const questoes = () => [...document.querySelectorAll('[data-automation-id="questionItem"]')];
  const tituloDe = q => { const t = q.querySelector('[data-automation-id="questionTitle"]'); return t ? t.textContent : (q.textContent || ''); };
  const codigoDe = q => { const s = q.querySelector('[data-automation-id="questionSubTitle"]'); return codigoTexto(s ? s.textContent : '') || codigoTexto(tituloDe(q)); };

  async function escolher(q, texto) {
    // Botões de opção (radio)
    const radios = [...q.querySelectorAll('[role="radio"]')];
    if (radios.length) {
      const alvo = radios.find(r => norm(r.textContent) === norm(texto) || norm(r.getAttribute('aria-label')) === norm(texto))
        || radios.find(r => norm(r.textContent).includes(norm(texto)));
      if (alvo) { alvo.click(); return true; }
      return false;
    }
    // Lista suspensa (dropdown)
    const botao = q.querySelector('[aria-haspopup="listbox"]');
    if (!botao) return false;
    botao.click();
    await espera(() => document.querySelector('[role="option"]'));
    const opts = [...document.querySelectorAll('[role="option"]')];
    const alvo = opts.find(o => norm(o.textContent) === norm(texto)) || opts.find(o => norm(o.textContent).includes(norm(texto)));
    if (alvo) { alvo.click(); return true; }
    botao.click(); // fecha a lista se não achou
    return false;
  }

  const plano = [], avisos = [], feitos = new Set();

  async function processarPagina() {
    for (const q of questoes()) {
      const codigo = codigoDe(q);
      if (!codigo) continue;
      const titulo = norm(tituloDe(q));
      const campoNum = q.querySelector('input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea');
      const ehEscolha = !!q.querySelector('[aria-haspopup="listbox"], [role="radio"]');
      const tipo = ehEscolha ? 'div' : campoNum ? (titulo.includes('procfit') || titulo.includes('sistema') ? 'procfit' : titulo.includes('fisic') ? 'fisico' : 'num') : '?';
      const chave = codigo + '|' + tipo;
      if (feitos.has(chave)) continue;
      const r = RESPOSTAS[codigo];
      if (!r) { avisos.push(`Sem resposta para o código ${codigo} ("${titulo.slice(0, 45)}")`); continue; }

      if (ehEscolha) {
        const texto = r.divergencia ? 'Sim' : 'Não';
        plano.push({ codigo, campo: 'divergência', valor: texto });
        if (!OPCOES.dryRun) { if (!await escolher(q, texto)) avisos.push(`Não consegui marcar "${texto}" no código ${codigo}`); await sleep(120); }
        feitos.add(chave);
      } else if (campoNum) {
        let valor = null, campo = null;
        if (tipo === 'procfit') { valor = r.procfit; campo = 'procfit'; }
        else if (tipo === 'fisico') { valor = r.fisico; campo = 'físico'; }
        if (valor === null || valor === undefined) { avisos.push(`Campo numérico não identificado no código ${codigo} ("${titulo.slice(0, 45)}")`); continue; }
        plano.push({ codigo, campo, valor });
        if (!OPCOES.dryRun) { setInput(campoNum, valor); await sleep(60); }
        feitos.add(chave);
      }
    }
  }

  const botaoAvancar = () => { const b = document.querySelector('[data-automation-id="nextButton"]'); return b && !b.disabled ? b : null; };

  (async () => {
    let pagina = 0, semProgresso = 0;
    while (pagina < 500) {
      const antes = feitos.size;
      await processarPagina();
      if (OPCOES.dryRun) break;            // simulação: só a página atual (o Forms não deixa avançar sem preencher)
      const b = botaoAvancar();
      if (!b) break;                       // última página (resta só o Enviar)
      if (feitos.size === antes) { if (++semProgresso >= 2) break; } else semProgresso = 0;
      b.click(); pagina++;
      await sleep(400);
      await espera(() => questoes().length > 0);
    }
    console.log('%cForms GLP-1 — preenchimento', 'font-weight:bold;font-size:13px');
    console.table(plano);
    if (avisos.length) console.warn('Avisos:\n- ' + avisos.join('\n- '));
    console.log(`Preenchidos: ${feitos.size} campo(s) · Páginas: ${pagina + 1}. ${OPCOES.dryRun ? '(SIMULAÇÃO — nada foi clicado)' : 'Confira e clique em ENVIAR.'}`);
  })();
})();
