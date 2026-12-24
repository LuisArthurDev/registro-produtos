// V182 — Contagem GLP-1: a tabela de itens não é paginada pelo paginador automático.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../public/assets/app.js', import.meta.url), 'utf8');

test('o paginador automático pula a tabela da Contagem GLP-1 (#glp1-tabela)', () => {
 const m = app.match(/wrap\.closest\('([^']*)'\)\)continue/);
 assert.ok(m, 'achou a lista de exclusão do paginarTabelasSimples');
 assert.ok(m[1].split(',').map(s => s.trim()).includes('#glp1-tabela'), 'inclui #glp1-tabela');
});
