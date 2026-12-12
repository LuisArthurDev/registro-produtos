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
  // V95.1: MESMO componente do "⋯" da Queima (<details class="queima-actions-menu"> + .queima-actions-dropdown),
  // para todos os menus ficarem iguais. Fica dentro da mesma barra/célula: os tratadores delegados continuam valendo.
  const menu = document.createElement('details');
  menu.className = 'queima-actions-menu acoes-menu acoes-menu--' + tipo;
  menu.innerHTML = '<summary class="acoes-menu-botao"></summary><div class="queima-actions-dropdown acoes-menu-lista" role="menu"></div>';
  const resumo = menu.firstElementChild;
  resumo.textContent = rotulo; resumo.setAttribute('aria-label', rotuloAcessivel); resumo.title = rotuloAcessivel;
  return menu;
}

function moverParaMenu(menu, escondidas) {
  const lista = menu.querySelector('.acoes-menu-lista');
  for (const u of escondidas) { const item = document.createElement('div'); item.className = 'acoes-menu-item'; item.append(...u); lista.append(item); }
}

function organizarBarra(barra) {
  if (barra.dataset.acoesOrganizadas === '1') return;
  const unidades = unidadesDaBarra(barra).filter(u => u[0].matches(ACAO));
  if (unidades.length <= LIMITE_TOPO + 1) { barra.dataset.acoesOrganizadas = '1'; return; }
  const { escondidas } = separarVisiveis(unidades, LIMITE_TOPO, el => el.matches('.primary,[data-acao-principal]'));
  const menu = criarMenu('topo', 'Mais ações ▾', 'Abrir mais ações desta tela');
  moverParaMenu(menu, escondidas);
  barra.append(menu);
  barra.dataset.acoesOrganizadas = '1';
}

function organizarCelula(td) {
  if (td.dataset.acoesOrganizadas === '1') return;
  const botoes = [...td.children].filter(el => el.matches(ACAO));
  // data-acoes-visiveis="0" na célula: TODAS as ações da linha vão para o "⋯" (ex.: Funcionários).
  const limite = td.dataset.acoesVisiveis !== undefined ? Math.max(0, Number(td.dataset.acoesVisiveis) || 0) : LIMITE_LINHA;
  if (!botoes.length || (limite > 0 && botoes.length <= limite + 1)) { td.dataset.acoesOrganizadas = '1'; return; }
  const unidades = unidadesDaBarra(td).filter(u => u[0].matches(ACAO));
  const { escondidas } = separarVisiveis(unidades, limite, el => limite > 0 && el.matches('[data-icon-keep-label],[data-acao-principal]'));
  const menu = criarMenu('linha', '⋯', 'Abrir ações deste item');
  moverParaMenu(menu, escondidas);
  td.append(menu);
  td.dataset.acoesOrganizadas = '1';
}

/* V158 — Barra de ações em lote (.panel-actions: Mapa de Validade, Estoque, Produtos EAN).
 * Ficam à vista só a seleção (caixa "Selecionar todos", "Selecionar todos filtrados", "Limpar seleção",
 * contador) e o botão principal; as ações sobre os selecionados vão para "Ações em lote ▾".
 * São os MESMOS botões (ids e ouvintes), apenas dentro do menu, ainda dentro da mesma barra. */
const EH_SELECAO = el => /(^|-)(un)?select(-|$)/.test(el.id || '');
function organizarLote(barra) {
  if (barra.dataset.acoesOrganizadas === '1') return;
  const acoes = [...barra.children].filter(el => el.matches(ACAO) && !el.matches('.primary,[data-acao-principal]') && !EH_SELECAO(el));
  barra.dataset.acoesOrganizadas = '1';
  if (acoes.length < 2) return;
  barra.classList.add('panel-actions--lote');
  const menu = criarMenu('lote', 'Ações em lote ▾', 'Abrir ações para os itens selecionados');
  moverParaMenu(menu, acoes.map(el => [el]));
  const principal = barra.querySelector(':scope > .primary,:scope > [data-acao-principal]');
  if (principal) barra.insertBefore(menu, principal); else barra.append(menu);
}

const ABERTOS = 'details.queima-actions-menu[open]';
function fecharTodos(doc, exceto) { doc.querySelectorAll(ABERTOS).forEach(m => { if (m !== exceto) m.open = false; }); }

export function organizarAcoes(raiz = document) {
  for (const barra of raiz.querySelectorAll('#content .page-head > .toolbar')) organizarBarra(barra);
  for (const td of raiz.querySelectorAll('#content table td')) organizarCelula(td);
  for (const barra of raiz.querySelectorAll('#content .panel-actions')) organizarLote(barra);
}

export function instalarOrganizacaoDeAcoes(doc = globalThis.document) {
  if (!doc?.querySelector || !globalThis.MutationObserver) return null;
  let agendado = false;
  const agendar = () => { if (agendado) return; agendado = true; queueMicrotask(() => { agendado = false; organizarAcoes(doc); }); };
  const conteudo = doc.querySelector('#content');
  const obs = new MutationObserver(m => { if (m.some(x => x.type === 'childList')) agendar(); });
  if (conteudo) { obs.observe(conteudo, { childList: true, subtree: true }); agendar(); }
  // Só um menu aberto por vez (vale também para o "⋯" original da Queima).
  doc.addEventListener('toggle', e => {
    if (!e.target.matches?.(ABERTOS)) return;
    fecharTodos(doc, e.target);
    // A lista abre para o lado que CABE na tela (no celular o "⋯" fica à esquerda do cartão).
    const lista = e.target.querySelector('.queima-actions-dropdown'); if (!lista) return;
    lista.style.left = ''; lista.style.right = '';
    const largura = globalThis.innerWidth || doc.documentElement.clientWidth, margem = 8;
    let r = lista.getBoundingClientRect();
    if (r.left < margem) { lista.style.left = '0'; lista.style.right = 'auto'; r = lista.getBoundingClientRect(); }
    // Ainda passando de um dos lados: desloca exatamente o que falta para caber na tela.
    if (r.right > largura - margem) lista.style.transform = `translateX(${-(r.right - (largura - margem))}px)`;
    else if (r.left < margem) lista.style.transform = `translateX(${margem - r.left}px)`;
    else lista.style.transform = '';
  }, true);
  // Ouvinte no documento: roda DEPOIS dos tratadores da tela, então a ação acontece antes de o menu fechar.
  doc.addEventListener('click', e => {
    const sub = e.target.closest?.('.page-head .page-sub');
    if (sub) { sub.classList.toggle('page-sub--aberto'); return; }
    const menu = e.target.closest?.('details.queima-actions-menu');
    if (!menu) { fecharTodos(doc); return; }                                   // clique fora
    if (e.target.closest('.queima-actions-dropdown') && e.target.closest(ACAO) && !e.target.closest('label')) menu.open = false; // ação escolhida
  });
  doc.addEventListener('keydown', e => { if (e.key === 'Escape') fecharTodos(doc); });
  return obs;
}