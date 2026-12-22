import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prazoInsuficienteParaQueima } from '../public/assets/queima-xls.js';

const app = readFileSync(new URL('../public/assets/app.js', import.meta.url), 'utf8');
const trecho = app.slice(app.indexOf('function motivoBloqueioQueima'), app.indexOf('function mapsTable'));
const botao = new Function('prazoInsuficienteParaQueima', 'nowBrISO', 'H', trecho + ';return botaoLancarQueima;')(prazoInsuficienteParaQueima, () => '2026-12-22', String);
const item = extra => ({ id: 'm1', validade: '2027-06-01', tipo_mapa: 'funcionario', mapa_nome: 'Ana', ...extra });

test('Lançar na Queima fica desabilitado, com o motivo, só quando a regra impede', () => {
 assert.doesNotMatch(botao(item()), /disabled/);
 assert.match(botao(item({ validade: '2026-12-26' })), /disabled .*menos de 7 dias/);
 assert.match(botao(item({ formula_especial: true })), /disabled .*Fórmula Especial/);
 assert.match(botao(item({ tipo_mapa: 'Termolabil' })), /disabled .*aba bloqueada/);
 assert.match(botao(item({ mapa_nome: 'Antibioticos' })), /disabled .*aba bloqueada/);
});

test('o texto "Queima bloqueada" saiu da lista', () => assert.doesNotMatch(app, /Queima bloqueada/));
