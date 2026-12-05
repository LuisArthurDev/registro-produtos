import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { esperadoTransf } from '../api/_lib/transferencia.js';
import { juntarImportado } from '../public/assets/telas/romaneios.js';
import { contagemTransf } from '../public/assets/telas/transferencia.js';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('V141: mesmo produto em linhas diferentes aparece uma vez, com a quantidade somada', () => {
 assert.deepEqual(juntarImportado([{ codigo_interno:'10', quantidade:1 }, { codigo_interno:'0010', quantidade:2, descricao:'X' }, { codigo_interno:'11', quantidade:1 }])
  .map(x => [x.codigo_interno, x.quantidade]), [['10', 3], ['11', 1]]);
 assert.deepEqual(esperadoTransf([{ produto:'10', qtde:1, conf:0 }, { produto:'010', qtde:2, conf:1 }]).map(x => [x.produto, x.qtde, x.conf, x.div]), [['10', 3, 1, -2]]);
 assert.deepEqual(contagemTransf([{ produto:'10', qtde:1 }, { produto:'10', qtde:2 }], [{ codigo_interno:'10', situacao:'lancado' }])
  .map(x => [x.produto, x.qtde, x.bipado]), [['10', 3, 1]]);
});

test('V141: bipagem sem quantidade, mesmo código soma, outro código dá erro, lote em modal e câmera reabre', () => {
 const t = read('public/assets/telas/romaneios.js');
 assert.doesNotMatch(t, /name="quantidade" type="number"[^`]*Bipe aqui/);
 assert.match(t, /Código diferente/);
 assert.match(t, /function modalLote/);
 assert.match(t, /Lote <small class="footer-hint">\(opcional\)/);
 assert.match(t, /\$\('#rom-scan'\)\.click\(\)/);
});
