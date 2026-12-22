import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { passaSituacao } from '../public/assets/telas/mapas.js';

const hoje = '2026-12-22';
const linhas = [['Vencido', '2026-12-21'], ['Vencido', '2026-12-22'], ['Vencido', '2027-01-10'], ['A vencer', '2027-04-01'], ['Vendável', '2028-01-01'], ['Sem validade', '']];
const filtrar = f => linhas.filter(([s, v]) => passaSituacao(f, s, v, hoje)).map(l => l[1]);

test('Retirar e Vencido filtram separados, sem repetir nem perder item', () => {
 assert.deepEqual(filtrar('so-vencido'), ['2026-12-21']);
 assert.deepEqual(filtrar('so-retirar'), ['2026-12-22', '2027-01-10'], 'vence hoje ainda é Retirar');
 assert.deepEqual(filtrar('Vencido'), ['2026-12-21', '2026-12-22', '2027-01-10'], 'Estoque: os dois juntos');
 assert.deepEqual(filtrar('A vencer'), ['2027-04-01']);
 assert.equal(filtrar('').length, linhas.length);
});

test('a opção conjunta só existe no Estoque', () => {
 const fonte = readFileSync(new URL('../public/assets/telas/mapas.js', import.meta.url), 'utf8');
 assert.match(fonte, /\$\{isStock\?'<option value="Vencido">Retirar e vencido<\/option>':''\}<option value="so-retirar">Retirar<\/option><option value="so-vencido">Vencido<\/option>/);
});
