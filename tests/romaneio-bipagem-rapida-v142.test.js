import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const t = readFileSync(new URL('../public/assets/telas/romaneios.js', import.meta.url), 'utf8');

test('V142: check "Bipagem rápida" salvo no aparelho', () => {
 assert.match(t, /name="rapida"/);
 assert.match(t, /Bipagem rápida/);
 assert.match(t, /localStorage\.setItem\(CHAVE_RAPIDA/);
});

test('V142: na bipagem rápida cada bipe lança 1 unidade direto, sem o modal de Lote, em fila', () => {
 assert.match(t, /rapida\.checked && !montagem\.n\)\{[\s\S]*?filaRapida = filaRapida\.then\(\(\) => enviarItem\(cod, 1, null\)\)/);
 const submit = t.slice(t.indexOf('item.onsubmit'), t.indexOf('modalLote({'));
 assert.match(submit, /if \(rapida\.checked\)\{[\s\S]*enviarItem\(cod, n, null\)/);
});
