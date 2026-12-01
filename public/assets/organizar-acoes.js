/* V95 — Organização visual das ações (design), SEM mudar nenhuma função.
 *
 * - Topo das telas (.page-head .toolbar): ficam visíveis o botão principal (.primary ou [data-acao-principal])
 *   e as primeiras ações até o limite; as demais vão para "Mais ações ▾".
 * - Linhas das tabelas: com muitas ações, fica visível a ação com texto ([data-icon-keep-label] /
 *   [data-acao-principal]) ou a primeira; as demais vão para "⋯".
 *
 * Os botões são os MESMOS elementos (mesmo id, mesmos ouvintes): só mudam de lugar, e continuam
 * dentro da mesma célula/barra, então os tratadores delegados (closest('[data-…]')) seguem funcionando.
 * Uma caixa de opção (label.checkbox-label) logo após um botão acompanha o botão.
 */
export const LIMITE_TOPO = 3;      // ações visíveis no topo, além do menu
export const LIMITE_LINHA = 1;     // ações visíveis por linha, além do "⋯"
const ACAO = 'button:not(.acoes-menu-botao), a.btn-outline, a.primary';

/** Agrupa os filhos em unidades: [botão, (caixa de opção ligada)]. */
export function unidadesDaBarra(barra) {
  const unidades = [];
  for (const el of [...barra.children]) {
    if (el.classList.contains('acoes-menu')) continue;
    if (el.matches('label.checkbox-label') && unidades.length) { unidades[unidades.length - 1].push(el); continue; }
    unidades.push([el]);
  }
  return unidades;
}

/** Escolhe quais unidades ficam visíveis: principais primeiro, depois a ordem da tela, até o limite. */
export function separarVisiveis(unidades, limite, ehPrincipal) {
  const principais = new Set(unidades.filter(u => ehPrincipal(u[0])));
  const visiveis = new Set(principais);
  for (const u of unidades) { if (visiveis.size >= limite) break; visiveis.add(u); }
  return { visiveis: unidades.filter(u => visiveis.has(u)), escondidas: unidades.filter(u => !visiveis.has(u)) };
}

function criarMenu(tipo, rotulo, rotuloAcessivel) {
  const menu = document.createElement('div');
  menu.className = 'acoes-menu acoes-menu--' + tipo;
  menu.innerHTML = '<button type="button" class="btn-outline acoes-menu-botao" data-no-action-icon aria-haspopup="true" aria-expanded="false"></button><div class="acoes-menu-lista" role="menu" hidden></div>';
  const botao = menu.firstElementChild;
  botao.textContent = rotulo; botao.setAttribute('aria-label', rotuloAcessivel); botao.title = rotuloAcessivel;
  return menu;
}

function organizarBarra(barra) {
  if (barra.dataset.acoesOrganizadas === '1') return;
  const unidades = unidadesDaBarra(barra).filter(u => u[0].matches(ACAO));
  if (unidades.length <= LIMITE_TOPO + 1) { barra.dataset.acoesOrganizadas = '1'; return; }
  const { escondidas } = separarVisiveis(unidades, LIMITE_TOPO, el => el.matches('.primary,[data-acao-principal]'));
  const menu = criarMenu('topo', 'Mais ações ▾', 'Mais ações');
  const lista = menu.lastElementChild;
  for (const u of escondidas) { const item = document.createElement('div'); item.className = 'acoes-menu-item'; item.append(...u); lista.append(item); }
  barra.append(menu);
  barra.dataset.acoesOrganizadas = '1';
}

function organizarCelula(td) {
  if (td.dataset.acoesOrganizadas === '1') return;
  const botoes = [...td.children].filter(el => el.matches(ACAO));
  if (botoes.length <= LIMITE_LINHA + 1) { td.dataset.acoesOrganizadas = '1'; return; }
  const unidades = unidadesDaBarra(td).filter(u => u[0].matches(ACAO));
  const { escondidas } = separarVisiveis(unidades, LIMITE_LINHA, el => el.matches('[data-icon-keep-label],[data-acao-principal]'));
  const menu = criarMenu('linha', '⋯', 'Mais ações');
  const lista = menu.lastElementChild;
  for (const u of escondidas) { const item = document.createElement('div'); item.className = 'acoes-menu-item'; item.append(...u); lista.append(item); }
  td.append(menu);
  td.dataset.acoesOrganizadas = '1';
}

function fechar(menu) {
  menu.removeAttribute('data-aberto');
  menu.querySelector('.acoes-menu-botao')?.setAttribute('aria-expanded', 'false');
  const lista = menu.querySelector('.acoes-menu-lista'); if (lista) lista.hidden = true;
}
function fecharTodos(exceto) { document.querySelectorAll('.acoes-menu[data-aberto]').forEach(m => { if (m !== exceto) fechar(m); }); }
function abrir(menu) {
  fecharTodos(menu);
  const botao = menu.querySelector('.acoes-menu-botao'), lista = menu.querySelector('.acoes-menu-lista');
  menu.setAttribute('data-aberto', ''); botao.setAttribute('aria-expanded', 'true'); lista.hidden = false;
  // Posição fixa: não é cortado pela rolagem horizontal das tabelas (.table-wrap).
  const r = botao.getBoundingClientRect(), w = lista.offsetWidth, h = lista.offsetHeight;
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w));
  let top = r.bottom + 6; if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - 6 - h);
  lista.style.left = left + 'px'; lista.style.top = top + 'px';
  lista.querySelector(ACAO + ',input')?.focus({ preventScroll: true });
}

export function organizarAcoes(raiz = document) {
  for (const barra of raiz.querySelectorAll('#content .page-head > .toolbar')) organizarBarra(barra);
  for (const td of raiz.querySelectorAll('#content table td')) organizarCelula(td);
}

export function instalarOrganizacaoDeAcoes(doc = globalThis.document) {
  if (!doc?.querySelector || !globalThis.MutationObserver) return null;
  let agendado = false;
  const agendar = () => { if (agendado) return; agendado = true; queueMicrotask(() => { agendado = false; organizarAcoes(doc); }); };
  const conteudo = doc.querySelector('#content');
  const obs = new MutationObserver(m => { if (m.some(x => x.type === 'childList')) agendar(); });
  if (conteudo) { obs.observe(conteudo, { childList: true, subtree: true }); agendar(); }
  // Abrir/fechar. Ouvintes no documento rodam DEPOIS dos tratadores da tela, então a ação acontece antes de fechar.
  doc.addEventListener('click', e => {
    const sub = e.target.closest?.('.page-head .page-sub');
    if (sub) { sub.classList.toggle('page-sub--aberto'); return; }
    const botao = e.target.closest?.('.acoes-menu-botao');
    if (botao) { const menu = botao.closest('.acoes-menu'); menu.hasAttribute('data-aberto') ? fechar(menu) : abrir(menu); return; }
    const dentro = e.target.closest?.('.acoes-menu-lista');
    if (dentro) { if (!e.target.closest('label,input,select')) fecharTodos(); return; }
    fecharTodos();
  });
  doc.addEventListener('keydown', e => { if (e.key === 'Escape') fecharTodos(); });
  globalThis.addEventListener?.('resize', () => fecharTodos());
  globalThis.addEventListener?.('scroll', () => fecharTodos(), true);
  return obs;
}
