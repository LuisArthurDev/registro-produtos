import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { listaSiga, ehSiga, retiradaPronta, nfePronta } from '../api/_lib/romaneios.js';

const api = readFileSync(new URL('../api/_lib/romaneios.js', import.meta.url), 'utf8');
const tela = readFileSync(new URL('../public/assets/telas/romaneios.js', import.meta.url), 'utf8');

test('V146: vários romaneios do Siga de uma vez, sem nº da nota', () => {
 assert.deepEqual(listaSiga({ romaneios:[{ romaneio:'23069530', volumes:'3' }, { romaneio:'23069531', volumes:'' }] }),
  [{ romaneio:'23069530', volumes:3 }, { romaneio:'23069531', volumes:1 }]);
 assert.deepEqual(listaSiga({ romaneio:'123', volumes:2 }), [{ romaneio:'123', volumes:2 }]);
 assert.throws(() => listaSiga({ romaneios:[] }), /Digite o número do romaneio/);
 assert.throws(() => listaSiga({ romaneios:[{ romaneio:'1' }, { romaneio:'1' }] }), /mais de uma vez/);
 assert.throws(() => listaSiga({ romaneios:[{ romaneio:'1', volumes:-1 }] }), /Volumes do romaneio 1/);
});

test('V146: Siga entra na Retirada e nos documentos (só Romaneio Inverso), nunca no Verificar NF-e', () => {
 const siga = { origem:'siga', situacao:'concluida', nfe_situacao:null };
 assert.equal(ehSiga(siga), true);
 assert.equal(retiradaPronta(siga), true);
 assert.equal(nfePronta(siga), false);
 assert.equal(retiradaPronta({ situacao:'concluida', nfe_situacao:'standby' }), false);
 assert.match(api, /const ruim = notas\.find\(n => !ehSiga\(n\) && !nfePronta\(n\)\);/);          // Imprimir documentos
 assert.match(api, /\.\.\.\(ehSiga\(n\) \? \{ siga:true \} : \{\}\)/);                            // PC: só Romaneio Inverso
 assert.match(api, /if \(ehSiga\(n\)\) throw bad\('Romaneio do Siga: a nota já foi gerada/);     // Verificar NF-e
 assert.match(api, /documentos:retiradaPronta\(n\)/);
 assert.match(api, /notasDaLoja\(loja, \{\}, 30\)\.then\(l => l\.filter\(n => !ehSiga\(n\)\)/);   // fora da aba Conferência
});

test('V146: rota confere a senha de login, exige romaneio novo e usa a data da inserção', () => {
 assert.match(api, /'\/romaneios\/siga' && req\.method === 'POST'\) return romaneioSiga/);
 assert.match(api, /await confirmarSenha\(actor, body\?\.senha\);/);
 assert.match(api, /O do Siga tem de ser um romaneio novo/);
 assert.match(api, /situacao:'concluida', origem:'siga', volumes_siga:volumes\.reduce/);
 assert.doesNotMatch(api, /nota_numero/);
 const sql = readFileSync(new URL('../supabase/068_romaneio_siga_v146.sql', import.meta.url), 'utf8');
 assert.match(sql, /ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'procfit'/);
 assert.match(tela, /id="rom-ret-siga"/);
 assert.match(tela, /name="senha" type="password"/);
 assert.match(tela, /Siga · inserido \$\{dtBR\(n\.criado_em\)\}/);
 assert.match(tela, /id="ret-siga-mais"/);
 assert.doesNotMatch(tela, /name="nota"/);
});
