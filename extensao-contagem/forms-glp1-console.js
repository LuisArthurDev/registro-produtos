/* ============================================================================
 * Preenchedor automático do Forms da Contagem GLP-1
 * ----------------------------------------------------------------------------
 * COMO USAR:
 *  1) Abra o formulário do Microsoft Forms (página de responder) na PRIMEIRA página.
 *  2) Abra o Console do navegador (F12 → aba "Console").
 *  3) Cole a linha de respostas (gerada pelo sistema ao finalizar a contagem):
 *        window.RESPOSTAS_GLP1 = { "97010": {divergencia:true, fisico:10, procfit:12}, ... };
 *     (o sistema também inclui a identificação: window.IDENT_GLP1 = {nome:"...", loja:"151"})
 *  4) Cole TODO este arquivo e aperte Enter.
 *  5) Ele preenche página por página e PARA antes de enviar. Confira e clique em ENVIAR.
 *
 * Observações sobre este formulário:
 *  - A quantidade (físico e Procfit) é escolhida numa LISTA suspensa, não digitada.
 *  - Físico/Procfit só aparecem quando a divergência é "Sim".
 *  - Cada pergunta traz "Código do produto: XXXX" — é por ele que casamos as respostas.
 *
 * Para só SIMULAR a página atual (sem clicar em nada): window.OPCOES_GLP1 = { dryRun:true };
 * ========================================================================== */
(() => {
  const RESPOSTAS = window.RESPOSTAS_GLP1 || {};
  const IDENT = window.IDENT_GLP1 || {};
  const OPCOES = Object.assign({ dryRun: false }, window.OPCOES_GLP1 || {});

  if (!Object.keys(RESPOSTAS).length) {
    console.warn('Nenhuma resposta carregada. Cole antes: window.RESPOSTAS_GLP1 = { ... }');
    return;
  }

  const norm = s => (s || '').toString().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const numTxt = v => String(v).trim();
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function espera(fn, ms = 4000) { const t = Date.now(); while (Date.now() - t < ms) { const v = fn(); if (v) return v; await sleep(80); } return null; }
  const codigoTexto = s => { const n = norm(s); const m = n.match(/codigo do produto[:\s]*([0-9]+)/) || n.match(/\b(\d{3,})\b/); return m ? m[1] : null; };

  const questoes = () => [...document.querySelectorAll('[data-automation-id="questionItem"]')];
  const tituloDe = q => { const t = q.querySelector('[data-automation-id="questionTitle"]'); return t ? t.textContent : (q.textContent || ''); };
  const codigoDe = q => { const s = q.querySelector('[data-automation-id="questionSubTitle"]'); return codigoTexto(s ? s.textContent : '') || codigoTexto(tituloDe(q)); };
  const campoTexto = q => q.querySelector('[data-automation-id="textInput"], textarea, input[type="number"]');

  // Classifica a pergunta pelo título (e não pelo tipo de controle, porque número também é lista).
  function tipoDe(q) {
    const t = norm(tituloDe(q));
    // Ordem importa: o texto da divergência contém "físico" e "Procfit", então vem primeiro.
    if (t.includes('divergencia')) return 'divergencia';
    if (t.includes('fisic')) return 'fisico';
    if (t.includes('procfit')) return 'procfit';
    if (t.includes('nome')) return 'nome';
    if (t.includes('loja')) return 'loja';
    return 'outro';
  }

  function setInput(input, value) {
    const proto = input.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    const set = Object.getOwnPropertyDescriptor(proto, 'value').set;
    set.call(input, String(value));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.dispatchEvent(new Event('blur', { bubbles: true }));
  }

  // Escolhe uma opção numa pergunta (radio ou lista suspensa). exato=false casa por "contém".
  async function escolher(q, texto, exato = true) {
    const alvoNorm = norm(texto);
    const radios = [...q.querySelectorAll('[role="radio"]')];
    if (radios.length) {
      const a = radios.find(r => norm(r.textContent) === alvoNorm || norm(r.getAttribute('aria-label')) === alvoNorm)
        || (!exato && radios.find(r => norm(r.textContent).includes(alvoNorm)));
      if (a) { a.click(); return true; }
      return false;
    }
    const botao = q.querySelector('[aria-haspopup="listbox"]');
    if (!botao) return false;
    botao.click();
    await espera(() => document.querySelector('[role="option"]'));
    const opts = [...document.querySelectorAll('[role="option"]')];
    const a = opts.find(o => norm(o.textContent) === alvoNorm)
      || (!exato && opts.find(o => norm(o.textContent).includes(alvoNorm)));
    if (a) { a.click(); return true; }
    botao.click(); // fecha a lista se não achou
    return false;
  }

  const plano = [], avisos = [], feitos = new Set();

  async function uma(q) {
    const tipo = tipoDe(q);
    const codigo = codigoDe(q);
    const chave = (codigo || '') + '|' + tipo;
    if (feitos.has(chave)) return;

    // Identificação (sem código de produto)
    if (tipo === 'nome') {
      if (!IDENT.nome) return;                       // sem nome: deixa para você preencher
      const inp = campoTexto(q); if (!inp) return;
      plano.push({ campo: 'nome', valor: IDENT.nome });
      if (!OPCOES.dryRun) setInput(inp, IDENT.nome);
      feitos.add(chave); return;
    }
    if (tipo === 'loja') {
      if (!IDENT.loja) return;
      plano.push({ campo: 'loja', valor: IDENT.loja });
      if (!OPCOES.dryRun) { if (!await escolher(q, numTxt(IDENT.loja), false)) avisos.push(`Não achei a loja "${IDENT.loja}" na lista`); await sleep(120); }
      feitos.add(chave); return;
    }

    if (!codigo) return;
    const r = RESPOSTAS[codigo];
    if (!r) { avisos.push(`Sem resposta para o código ${codigo} ("${norm(tituloDe(q)).slice(0, 45)}")`); return; }

    if (tipo === 'divergencia') {
      const texto = r.divergencia ? 'Sim' : 'Não';
      plano.push({ codigo, campo: 'divergência', valor: texto });
      if (!OPCOES.dryRun) { if (!await escolher(q, texto)) avisos.push(`Não marquei "${texto}" no código ${codigo}`); await sleep(150); }
      feitos.add(chave);
    } else if (tipo === 'fisico' || tipo === 'procfit') {
      const valor = tipo === 'fisico' ? r.fisico : r.procfit;
      if (valor === null || valor === undefined) { avisos.push(`Falta o valor "${tipo}" do código ${codigo}`); return; }
      plano.push({ codigo, campo: tipo, valor });
      const inp = campoTexto(q);
      if (!OPCOES.dryRun) {
        let ok;
        if (inp) { setInput(inp, valor); ok = true; }
        else ok = await escolher(q, numTxt(valor));
        if (!ok) avisos.push(`Não consegui pôr ${tipo}=${valor} no código ${codigo} (valor fora da lista?)`);
        await sleep(100);
      }
      feitos.add(chave);
    }
  }

  // Preenche a página; repete até estabilizar (campos de físico/Procfit aparecem após marcar "Sim").
  async function processarPagina() {
    for (let volta = 0; volta < 8; volta++) {
      const antes = feitos.size;
      for (const q of questoes()) await uma(q);
      if (OPCOES.dryRun || feitos.size === antes) break;
      await sleep(180);
    }
  }

  const botaoAvancar = () => { const b = document.querySelector('[data-automation-id="nextButton"]'); return b && !b.disabled ? b : null; };

  (async () => {
    let pagina = 0, semProgresso = 0;
    while (pagina < 500) {
      const antes = feitos.size;
      await processarPagina();
      if (OPCOES.dryRun) break;
      const b = botaoAvancar();
      if (!b) break;                       // última página (resta só o Enviar)
      if (feitos.size === antes) { if (++semProgresso >= 2) break; } else semProgresso = 0;
      b.click(); pagina++;
      await sleep(450);
      await espera(() => questoes().length > 0 || !!document.querySelector('[data-automation-id="submitButton"]'));
    }
    console.log('%cForms GLP-1 — preenchimento', 'font-weight:bold;font-size:13px');
    console.table(plano);
    if (avisos.length) console.warn('Avisos:\n- ' + avisos.join('\n- '));
    console.log(`Preenchidos: ${feitos.size} campo(s) · Páginas percorridas: ${pagina + 1}. ${OPCOES.dryRun ? '(SIMULAÇÃO — nada foi clicado)' : 'Confira tudo e clique em ENVIAR.'}`);
  })();
})();
