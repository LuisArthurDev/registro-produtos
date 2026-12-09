import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { notaSiga, ehSiga, retiradaPronta, nfePronta } from '../api/_lib/romaneios.js';

const api = readFileSync(new URL('../api/_lib/romaneios.js', import.meta.url), 'utf8');
const tela = readFileSync(new URL('../public/assets/telas/romaneios.js', import.meta.url), 'utf8');

test('V146: nº da nota do Siga no formato 000.000.000', () => {
 assert.equal(notaSiga('123.456.789'), '123.456.789');
 assert.equal(notaSiga('123456789'), '123.456.789');
 assert.equal(notaSiga('12.345.678'), null);
 assert.equal(notaSiga(''), null);
});

test('V146: romaneio do Siga entra na Retirada sem NF-e, mas nunca nos documentos', () => {
 const siga = { origem:'siga', situacao:'concluida', nfe_situacao:null };
 assert.equal(ehSiga(siga), true);
 assert.equal(retiradaPronta(siga), true);
 assert.equal(nfePronta(siga), false);
 assert.equal(retiradaPronta({ situacao:'concluida', nfe_situacao:'standby' }), false);
 assert.equal(retiradaPronta({ situacao:'concluida', nfe_situacao:'processada' }), true);
 assert.match(api, /const siga = notas\.find\(ehSiga\);\n if \(siga\) throw bad\(/);            // Imprimir documentos
 assert.match(api, /if \(ehSiga\(n\)\) throw bad\('Romaneio do Siga: a nota já foi gerada/);   // Verificar NF-e
 assert.match(api, /documentos:!ehSiga\(n\) && nfePronta\(n\)/);
 assert.match(api, /notasDaLoja\(loja, \{\}, 30\)\.then\(l => l\.filter\(n => !ehSiga\(n\)\)/);  // fora da aba Conferência
});

test('V146: rota confere a senha de login e exige romaneio novo', () => {
 assert.match(api, /'\/romaneios\/siga' && req\.method === 'POST'\) return romaneioSiga/);
 assert.match(api, /await confirmarSenha\(actor, body\?\.senha\);/);
 assert.match(api, /O do Siga tem de ser um romaneio novo/);
 assert.match(api, /situacao:'concluida', origem:'siga', nota_numero:nota/);
 const sql = readFileSync(new URL('../supabase/068_romaneio_siga_v146.sql', import.meta.url), 'utf8');
 assert.match(sql, /ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'procfit'/);
 assert.match(sql, /\^\[0-9\]\{3\}\\\.\[0-9\]\{3\}\\\.\[0-9\]\{3\}\$/);
 assert.match(tela, /id="rom-ret-siga"/);
 assert.match(tela, /name="senha" type="password"/);
 assert.match(tela, /\$\{n\.documentos \? `<button type="button" class="btn-outline" data-ret-docs=/);
});
