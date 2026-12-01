import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { conferir, coletarRecursos, aplicarVersao, lerEstado, PUBLIC } from '../scripts/versao.mjs';

const copia = () => { const d = mkdtempSync(join(tmpdir(), 'rv-versao-')); cpSync(PUBLIC, d, { recursive: true }); return d; };

test('repositório: versão dos HTML, cache do SW e pré-cache estão consistentes', () => {
  assert.deepEqual(conferir(), []);
});

test('pré-cache cobre todos os módulos importados (inclusive imports indiretos)', () => {
  const r = coletarRecursos();
  for (const m of ['/assets/app.js', '/assets/procfit-txt.js', '/assets/zip.js', '/assets/filtro-conferencia-procfit.js', '/assets/download.js'])
    assert.ok(r.some(u => u.startsWith(m)), m);
});

test('verificador acusa módulo fora do cache, arquivo inexistente e versões divergentes', () => {
  const d = copia();
  try {
    const sw = readFileSync(join(d, 'sw.js'), 'utf8');
    assert.match(sw, /'\/assets\/zip\.js'/);
    writeFileSync(join(d, 'sw.js'), sw.replace("'/assets/zip.js'", "'/assets/nao-existe.js'"));
    const html = readFileSync(join(d, 'index.html'), 'utf8');
    writeFileSync(join(d, 'index.html'), html.replace(/app\.js\?v=\d+/, 'app.js?v=1'));
    const p = conferir(d).join('\n');
    assert.match(p, /fora do pré-cache.*zip\.js/);
    assert.match(p, /arquivo inexistente: \/assets\/nao-existe\.js/);
    assert.match(p, /versões diferentes/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('npm run versao aplica número, nome do cache e regenera o pré-cache', () => {
  const d = copia();
  try {
    const r = aplicarVersao(999, 'Teste Automático', d);
    assert.equal(r.nomeCache, 'registro-validades-v999-teste-automatico');
    const e = lerEstado(d);
    assert.equal(e.versaoCache, 999);
    for (const v of Object.values(e.paginas)) assert.deepEqual(v, { js: '999', css: '999' });
    assert.ok(e.STATIC.includes('/assets/app.js?v=999') && e.STATIC.includes('/assets/app.css?v=999'));
    assert.deepEqual(conferir(d), []);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
