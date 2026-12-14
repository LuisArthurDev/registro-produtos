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

// V168: o lote saiu do modal (campo Lote na tela), outro código lança o anterior sozinho e a câmera fica aberta (contínua).
test('V141/V168: mesmo código soma, outro código lança o anterior, lote na tela e câmera contínua', () => {
 const t = read('public/assets/telas/romaneios.js');
 assert.doesNotMatch(t, /name="quantidade" type="number"[^`]*Bipe aqui/);
 assert.doesNotMatch(t, /Código diferente/);
 assert.doesNotMatch(t, /function modalLote/);
 assert.match(t, /if \(montagem\.n && cod !== montagem\.codigo\) lancarMontagem\(rapida\.checked\);/);
 assert.match(t, /Lote <small class="footer-hint">\(opcional\)<\/small><input name="lote"/);
 assert.match(t, /continuo:true,onDetected:ean=>\{ bipar\(ean\); \}/);
});
