import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { listaSiga, volumesSiga, volumeMin1, SIGA_DESTINO_PADRAO } from '../api/_lib/romaneios.js';

const api = readFileSync(new URL('../api/_lib/romaneios.js', import.meta.url), 'utf8');
const tela = readFileSync(new URL('../public/assets/telas/romaneios.js', import.meta.url), 'utf8');
const sql = readFileSync(new URL('../supabase/069_siga_um_deposito_v147.sql', import.meta.url), 'utf8');

test('V147: volume do Siga no mínimo 1, nunca 0', () => {
 assert.throws(() => listaSiga({ romaneios:[{ romaneio:'1', volumes:0 }] }), /de 1 a 9999/);
 assert.deepEqual(listaSiga({ romaneios:[{ romaneio:'1', volumes:'' }] }), [{ romaneio:'1', volumes:1 }]);
 assert.equal(volumeMin1(0), 1); assert.equal(volumeMin1(null), 1); assert.equal(volumeMin1(4), 4);
 assert.match(api, /volumes:volumeMin1\(vol\.get\(String\(r\)\)\)/);              // Procfit também
 assert.match(tela, /mínimo 1/);
});

test('V147: romaneios do Siga enviados juntos viram um Depósito com destino 2010', () => {
 assert.deepEqual(volumesSiga({ romaneios:['10','11','12'], volumes_siga_lista:[3,0,null] }).map(x => x.volumes), [3,1,1]);
 assert.deepEqual(volumesSiga({ romaneios:['10'], volumes_siga:0 }), [{ romaneio:'10', volumes:1 }]);
 assert.equal(SIGA_DESTINO_PADRAO, '2010');
 assert.match(api, /romaneios:lista\.map\(x => x\.romaneio\),\s*destino:destinoBruto/);
 assert.match(tela, /name="destino" inputmode="numeric" maxlength="10" value="2010"/);
 assert.match(sql, /SET destino = '2010'/);
 assert.match(sql, /PARTITION BY loja_id, criado_por, criado_em/);
 assert.match(sql, /DELETE FROM public\.romaneio_notas n USING public\.siga_juntar_v147 j/);
 assert.doesNotMatch(sql, /CREATE TEMP TABLE/);
});
