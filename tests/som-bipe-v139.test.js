import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pareceLeitor } from '../public/assets/som.js';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('V139: ritmo de leitor físico (8+ teclas rápidas) toca o bipe; digitação de pessoa não', () => {
 assert.equal(pareceLeitor([0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120]), true);   // EAN pelo leitor
 assert.equal(pareceLeitor([0, 150, 320, 480, 600, 790, 900, 1100]), false);                 // pessoa digitando
 assert.equal(pareceLeitor([0, 10, 20]), false);                                              // curto demais
 assert.equal(pareceLeitor([0, 300, 310, 320, 330, 340, 350, 360, 370]), true);              // só os 8 últimos contam
});

test('V139: bipe ligado na câmera e no site inteiro', () => {
 assert.match(read('public/assets/scanner.js'), /import \{ tocarBipe \} from '\.\/som\.js'/);
 assert.match(read('public/assets/scanner.js'), /tocarBipe\(\);\s*\n\s*try\{navigator\.vibrate/);
 assert.match(read('public/assets/app.js'), /iniciarSomBipe\(\);/);
 assert.match(read('public/sw.js'), /'\/assets\/som\.js'/);
});
