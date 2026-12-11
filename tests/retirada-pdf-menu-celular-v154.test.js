import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const tela = readFileSync(new URL('../public/assets/telas/romaneios.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/assets/app.css', import.meta.url), 'utf8');

test('V154: quadro de documentos na Retirada tem X que só esconde (por id + situação)', () => {
 assert.match(tela, /data-ret-imp="fechar"/);
 assert.match(tela, /if \(tipo === 'fechar'\)\{[^}]*fecharImp\(imp\.dataset\.id, imp\.dataset\.sit\); desenharImpressao\(\)/);
 assert.match(tela, /filter\(i => !fechadas\.has\(`\$\{i\.id\}:\$\{i\.situacao\}`\)\)/);
});

test('V154: modal Imprimir documentos mostra o PDF já juntado e imprime por lá', () => {
 assert.match(tela, /existentes = \(retDados\.impressoes \|\| \[\]\)\.filter\(i => i\.arquivo && \(i\.notas \|\| \[\]\)\.some\(x => ids\.includes\(x\)\)\)/);
 assert.match(tela, /quadroImpressao\(i, false\)/);
 assert.match(tela, /corpo\.addEventListener\('click'[\s\S]{0,200}acaoImpressao\(imp\)/);
 // impressora lida do mesmo quadro (aba ou modal)
 assert.match(tela, /imp\.closest\('\.rom-aviso'\) \|\| document\)\.querySelector\(`\[data-ret-impressora=/);
});

test('V154: no celular o menu mostra o título das abas mesmo recolhido', () => {
 assert.match(css, /@media\(max-width:900px\)\{\s*\.shell\.sidebar-collapsed \.sidebar\{padding-inline:10px\}\s*\.shell\.sidebar-collapsed \.sidebar \.nav-label\{display:block\}/);
});
