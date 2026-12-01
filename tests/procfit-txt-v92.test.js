import { fonteApp } from './_fonte.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gerarTxtProcfit, prepararItensProcfitTxt, codificarCp1252, limiteValidadeQueima, CAMPOS_PROCFIT_TXT } from '../public/assets/procfit-txt.js';

const app = fonteApp();
const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const HOJE = new Date(2026, 10, 17); // 17/11/2026 → limite 31/05/2027
const item = (n, extra = {}) => ({ tipo_mapa: 'funcionario', mapa_nome: 'Ana', codigoInterno: String(80000 + n), ean: '0789114220561' + (n % 10), lote: 'L' + n, validade: '2027-01-15', quantidade: 2, quantidadeCorrigida: 2, ...extra });
const texto = bytes => new TextDecoder('windows-1252').decode(bytes);

test('limite de 6 meses vai até o último dia do mês, como o Conector v7.33', () => {
  const l = limiteValidadeQueima(HOJE);
  assert.deepEqual([l.getDate(), l.getMonth() + 1, l.getFullYear()], [31, 5, 2027]);
  const ago = limiteValidadeQueima(new Date(2026, 7, 31));
  assert.deepEqual([ago.getDate(), ago.getMonth() + 1, ago.getFullYear()], [28, 2, 2027]);
});

test('TXT: cabeçalho com nomes dos campos do Procfit, TAB, CRLF, ANSI, sem BOM', () => {
  const r = gerarTxtProcfit([item(1, { lote: 'LOTE Ç' })], { hoje: HOJE, corrigido: true });
  assert.equal(r.total, 1); assert.equal(r.compactado, false); assert.match(r.nome, /\.txt$/);
  assert.notEqual(r.bytes[0], 0xEF);
  const t = texto(r.bytes);
  assert.equal(t, `${CAMPOS_PROCFIT_TXT.join('\t')}\r\n07891142205611\t80001\t4\tLOTE Ç\t15/01/2027\t2\r\n`);
  assert.equal(r.bytes.filter(b => b === 0x0A).length, r.bytes.filter(b => b === 0x0D).length);
  assert.ok(r.bytes.includes(0xC7)); // Ç em cp1252
});

test('pula validade após o limite, aspas e caracteres fora do ANSI', () => {
  const p = prepararItensProcfitTxt([
    item(1, { validade: '2027-05-31' }), item(2, { validade: '2027-06-01' }),
    item(3, { lote: 'A"B' }), item(4, { lote: 'L✓' })
  ], { hoje: HOJE });
  assert.equal(p.itens.length, 1);
  assert.equal(p.ignorados.foraDoPrazo, 1);
  assert.equal(p.ignorados.caracteres, 2);
  assert.equal(codificarCp1252('✓'), null);
});

test('divide em partes de 80 dentro de um ZIP; marcação Arquivo único gera um TXT', () => {
  const lista = Array.from({ length: 170 }, (_, i) => item(i + 1));
  const z = gerarTxtProcfit(lista, { hoje: HOJE, corrigido: true });
  assert.equal(z.totalPartes, 3); assert.equal(z.compactado, true); assert.match(z.nome, /_3_PARTES\.zip$/);
  assert.equal([...z.bytes.slice(0, 4)].join(','), '80,75,3,4');
  const u = gerarTxtProcfit(lista, { hoje: HOJE, corrigido: true, arquivoUnico: true });
  assert.equal(u.totalPartes, 1); assert.equal(u.compactado, false); assert.match(u.nome, /_COMPLETO_170ITENS\.txt$/);
  assert.equal(texto(u.bytes).split('\r\n').filter(Boolean).length, 171);
});

test('Fórmulas Especiais e saldo zero continuam fora, como na cópia para o Conector', () => {
  const p = prepararItensProcfitTxt([item(1, { formulaEspecial: true }), item(2, { quantidadeCorrigida: 0 }), item(3)], { hoje: HOJE, corrigido: true });
  assert.equal(p.itens.length, 1); assert.equal(p.ignorados.formulasEspeciais, 1); assert.equal(p.ignorados.zerados, 1);
});

test('abas especiais Termolábil, Psicotrópicos e Antibióticos nunca entram; Estoque entra', () => {
  const p = prepararItensProcfitTxt([
    item(1, { tipo_mapa: 'Termolabil', mapa_nome: 'Termolabil' }),
    item(2, { tipo_mapa: 'Psicotropicos', mapa_nome: 'Psicotropicos' }),
    item(3, { tipo_mapa: 'Antibioticos', mapa_nome: 'Antibióticos' }),
    item(4, { tipo_mapa: 'funcionario', mapa_nome: 'Antibioticos' }), // legado inconsistente
    item(5, { tipo_mapa: 'Estoque', mapa_nome: 'Estoque' }),
    item(6)
  ], { hoje: HOJE, corrigido: true });
  assert.equal(p.ignorados.abasEspeciais, 4);
  assert.deepEqual(p.itens.map(c => c[1]), ['80005', '80006']);
});

test('Fórmula Especial vinda da API (formula_especial) também fica fora, inclusive no Mapa', () => {
  const p = prepararItensProcfitTxt([item(1, { formula_especial: true }), item(2)], { hoje: HOJE, corrigido: false });
  assert.equal(p.itens.length, 1); assert.equal(p.ignorados.formulasEspeciais, 1);
});

test('interface: sem botões XLS; TXT na Conferência e no Mapa com Arquivo único; SW atualizado', () => {
  assert.doesNotMatch(app, /id="compare-xls"|id="map-xls"|gerarConferenciaXls|gerarMapaProcfitEmLotes/);
  assert.match(app, /id="compare-txt"[^>]*>Gerar TXT Procfit/);
  // V93: sem aria-label, icones-acoes.js usava o title longo como texto visível do botão.
  assert.match(app, /id="compare-txt"[^>]*aria-label="Gerar TXT Procfit"/);
  assert.match(app, /id="map-txt"[^>]*aria-label="Gerar TXT Procfit"/);
  assert.match(app, /id="map-txt"[^>]*>Gerar TXT Procfit/);
  assert.match(app, /id="compare-txt-unico"/); assert.match(app, /id="map-txt-unico"/);
  assert.match(app, /request\('\/produtos\/formulas'/);
  assert.match(sw, /\/assets\/procfit-txt\.js/); assert.match(sw, /\/assets\/zip\.js/);
  assert.doesNotMatch(sw, /conferencia-xls|mapa-procfit-xls|mapa-procfit-lotes/);
});
