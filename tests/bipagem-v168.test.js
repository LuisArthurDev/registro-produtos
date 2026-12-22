import test from 'node:test';
import assert from 'node:assert/strict';
import { aindaNoMesmoCodigo, SAIR_DO_CODIGO_MS } from '../public/assets/scanner.js';

test('V168: câmera contínua — o mesmo código só conta de novo depois de a câmera sair dele', () => {
 const s = { ultimoLido:'7891000100103', ultimoLidoVisto:1000 };
 assert.equal(aindaNoMesmoCodigo(s, '7891000100103', 1500), true);            // ainda apontando
 assert.equal(aindaNoMesmoCodigo(s, '7891000100103', 1500 + SAIR_DO_CODIGO_MS - 1), true);   // visto de novo: renova
 assert.equal(aindaNoMesmoCodigo(s, '7891000100103', 1500 + 2 * SAIR_DO_CODIGO_MS + 5), false); // saiu e voltou: conta
 assert.equal(aindaNoMesmoCodigo(s, '7891000100110', 1600), false);           // outro código: conta
 assert.equal(aindaNoMesmoCodigo({ ultimoLido:'', ultimoLidoVisto:0 }, '7891000100103', 10), false);
});

