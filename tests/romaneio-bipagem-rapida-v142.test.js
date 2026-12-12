import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const t = readFileSync(new URL('../public/assets/telas/romaneios.js', import.meta.url), 'utf8');

test('V142: check "Bipagem rápida" salvo no aparelho', () => {
 assert.match(t, /name="rapida"/);
 assert.match(t, /Bipagem rápida/);
 assert.match(t, /localStorage\.setItem\(CHAVE_RAPIDA/);
});

test('V143: bipagem rápida guarda os bipes (somando o mesmo código) e envia tudo de uma vez, uma linha por produto', () => {
 assert.match(t, /rapida\.checked && !montagem\.n\)\{[\s\S]*?g\.n \+= q; salvarGuardados\(id, l\)/);   // V166: soma a Qtd
 assert.match(t, /async function enviarGuardados\(id\)[\s\S]*?quantidade:g\.n,lote:null/);
 assert.match(t, /data-rom-enviar-guardados/);
 // Finalizar manda os guardados antes do pedido de finalização.
 assert.match(t, /botao\.id === 'rom-finalizar' && guardadosDe\(c\.id\)\.length\) await enviarGuardados\(c\.id\)/);
});
