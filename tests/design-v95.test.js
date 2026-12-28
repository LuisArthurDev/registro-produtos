import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { separarVisiveis, LIMITE_TOPO, LIMITE_LINHA } from '../public/assets/organizar-acoes.js';
import { fonteApp } from './_fonte.js';

const app = fonteApp();
const css = readFileSync(new URL('../public/assets/app.css', import.meta.url), 'utf8');
const icones = readFileSync(new URL('../public/assets/icones-acoes.js', import.meta.url), 'utf8');

test('menus de ações: principais sempre visíveis, demais vão para o menu, ordem preservada', () => {
  const u = n => [{ nome: n, principal: n.startsWith('*') }];
  const unidades = ['*Novo', 'Imprimir', 'CSV', 'Copiar', '*TXT', 'Foto'].map(u);
  const { visiveis, escondidas } = separarVisiveis(unidades, LIMITE_TOPO, el => el.principal);
  assert.deepEqual(visiveis.map(x => x[0].nome), ['*Novo', 'Imprimir', '*TXT']);
  assert.deepEqual(escondidas.map(x => x[0].nome), ['CSV', 'Copiar', 'Foto']);
  assert.equal(LIMITE_LINHA, 1);
});

test('limite 0: todas as ações vão para o menu (Funcionários: Concluir mapa fica dentro do "⋯")', () => {
  const u = n => [{ nome: n }];
  const { visiveis, escondidas } = separarVisiveis(['Concluir mapa', 'Matrícula', 'Editar nome'].map(u), 0, () => false);
  assert.equal(visiveis.length, 0); assert.deepEqual(escondidas.map(x => x[0].nome), ['Concluir mapa', 'Matrícula', 'Editar nome']);
  const usu = readFileSync(new URL('../public/assets/telas/usuarios.js', import.meta.url), 'utf8');
  assert.match(usu, /<td class="row-actions" data-acoes-visiveis="0">\$\{acaoCiclo\(u\)\}/);
  const mod = readFileSync(new URL('../public/assets/organizar-acoes.js', import.meta.url), 'utf8');
  assert.match(mod, /separarVisiveis\(unidades, limite, el => limite > 0 && /);
});

test('menus só reposicionam os mesmos botões (nada é recriado) e ficam dentro da mesma barra/célula', () => {
  const mod = readFileSync(new URL('../public/assets/organizar-acoes.js', import.meta.url), 'utf8');
  assert.match(mod, /item\.append\(\.\.\.u\)/);
  // Só o próprio menu é montado por texto fixo; os botões da tela nunca são recriados/copiados.
  assert.doesNotMatch(mod, /cloneNode|outerHTML\s*=/);
  assert.equal((mod.match(/innerHTML\s*=/g) || []).length, 1);
  // V95.1: mesmo componente do "⋯" da Queima (<details>), não um modal/flutuante próprio.
  assert.match(mod, /menu\.innerHTML = '<summary class="acoes-menu-botao"><\/summary><div class="queima-actions-dropdown acoes-menu-lista"/);
  assert.match(mod, /document\.createElement\('details'\)/);
  assert.doesNotMatch(mod, /addEventListener\?\.\('scroll'/, 'não fecha mais em qualquer rolagem');
  assert.match(mod, /barra\.append\(menu\)/); assert.match(mod, /td\.append\(menu\)/);
  assert.match(app, /instalarOrganizacaoDeAcoes\(\);/);
});

test('textos: cabeçalho sem faixa repetida; "Retirar" antes de vencer; Queima por extenso', () => {
  assert.doesNotMatch(app, /class="eyebrow">Registro de validades/);
  assert.match(app, /`Retirar · \$\{dias===0\?'vence hoje'/);
  assert.match(app, /<option value="Vencido">Retirar \/ vencido<\/option>/, 'valor do filtro preservado');
  assert.match(app, /'Aprovado':r\.estado==='pendente'\?'Pendente':'Relançado'/);
  assert.doesNotMatch(app, /'PEND'|'RELAN'/);
  assert.match(app, /também é possível <strong>Concluir mapa<\/strong> direto/);
});

test('botões com texto mostram o próprio texto (o title fica só como dica)', () => {
  assert.match(icones, /button\.hasAttribute\('data-icon-keep-label'\) \? \(button\.getAttribute\('aria-label'\)\|\|textoProprio/);
});

test('menu lateral agrupado (Operação / Cadastros / Sistema) com as mesmas rotas', () => {
  for (const rota of ['dashboard', 'mapas', 'controle-validade', 'perdas', 'estoque-mapa', 'saldo', 'produtos', 'queima', 'transferencias', 'sinalizacoes', 'usuarios', 'organizacao-secoes', 'auditoria', 'pendencias', 'notificacoes'])
    assert.match(app, new RegExp(`\\['${rota}',`), rota);
  assert.match(app, /const GRUPO_MENU=\{romaneios:'Rotina','imprimir-retirada':'Rotina','estacao-impressao':'Rotina','contagem-glp1':'Rotina',dashboard:'Operação'/);   // V170: + Rotina e Configurações; V186: + Estação de impressão
});

test('leitura e celular: fonte do sistema, tamanhos mínimos, Registrar fixo e câmera em destaque', () => {
  assert.match(css, /:root\{font-family:system-ui/);
  assert.match(css, /\.table-wrap td\{font-size:13px\}/);
  assert.match(css, /\.form-actions:has\(#save-launch\)\{position:sticky;bottom:0/);
  assert.match(css, /#scan-ean\.icon-action\{border-color:var\(--accent\)!important/);
  assert.match(app, /class="link-sair" id="launch-logout-standalone"/);
});
