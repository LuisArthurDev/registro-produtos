import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const t = readFileSync(new URL('../api/_lib/romaneios.js', import.meta.url), 'utf8');

test('V143: celular e leitor do PC gravam o item pela mesma função (mesmas checagens)', () => {
 assert.match(t, /async function gravarItem\(loja, c, body, criadoPor\)/);
 assert.match(t, /'\/romaneios\/itens' && req\.method === 'POST'\)\s*return gravarItem\(loja, await conferencia\(loja, body\.conferencia_id\), body, actor\.id\)/);
});

test('V143: rotas do conector para o bipe do PC (1 unidade, sem lote) e a janelinha', () => {
 assert.match(t, /'\/agente\/romaneios\/bipe'[\s\S]*?gravarItem\(loja, c, \{ codigo:body\?\.codigo, quantidade:1, lote:null \}, null\)/);
 assert.match(t, /'\/agente\/romaneios\/painel'[\s\S]*?itens:await itensDe\(c\.id\)/);
 assert.match(t, /situacao:'in\.\(abrindo,aberta\)'/);
});
