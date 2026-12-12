import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { itensDoPcTransf, proximaTransf } from '../api/_lib/transferencia.js';

const api = readFileSync(new URL('../api/_lib/transferencia.js', import.meta.url), 'utf8');
const tela = readFileSync(new URL('../public/assets/telas/transferencia.js', import.meta.url), 'utf8');

test('V144: o que foi lançado direto no Procfit vira bipagem (1 linha = 1 unidade), descontando o que o site já lançou', () => {
 const esperado = [{ produto:'86078', descricao:'DIPIRONA', qtde:5, conf:4 }, { produto:'123', descricao:'X', qtde:2, conf:1 }, { produto:'9', qtde:1, conf:0 }];
 const itens = [{ situacao:'lancado', codigo_interno:'00086078' }, { situacao:'pendente', codigo_interno:'86078' },
  { situacao:'cancelado', codigo_interno:'123' }, { situacao:'lancado', codigo_interno:'123' }, { situacao:'lancado', codigo_interno:'123' }];
 const r = itensDoPcTransf(esperado, itens);
 assert.deepEqual(r.adicionados, [{ codigo_interno:'86078', descricao:'DIPIRONA', quantidade:3 }]);
 assert.deepEqual(r.a_menos, [{ codigo_interno:'123', quantidade:1 }]);
});

test('V144: etiqueta L lançada pelo site (sem código interno) desconta do que veio do PC', () => {
 const r = itensDoPcTransf([{ produto:'86078', conf:3 }], [{ situacao:'lancado', codigo:'L0000000001', codigo_interno:null }]);
 assert.deepEqual(r.adicionados, [{ codigo_interno:'86078', descricao:null, quantidade:2 }]);
 assert.deepEqual(itensDoPcTransf([{ produto:'1', conf:1 }], [{ situacao:'lancado', codigo_interno:null }]).adicionados, []);
});

test('V144: o PC recebe transf_ativa para sincronizar mesmo sem ação', () => {
 const c = { id:'a', romaneio:'23047269', situacao:'aberta', procfit_conferencia:'3149717' };
 const r = proximaTransf(c, []);
 assert.equal(r.acao, 'nada');
 assert.deepEqual(r.transf_ativa, { id:'a', romaneio:'23047269', procfit_conferencia:'3149717', situacao:'aberta' });
 assert.equal(proximaTransf({ ...c, situacao:'importar' }, []), null);
});

test('V144: vários Recebimentos vão ao PC na ação (bipa no menor, grava no maior)', () => {
 const c = { id:'a', romaneio:'1', situacao:'aberta', recebimento:'100', recebimentos:[{ recebimento:'100' }, { recebimento:'250' }] };
 const r = proximaTransf(c, [{ id:'i', seq:1, codigo:'7891234567895', situacao:'pendente' }]);
 assert.equal(r.acao, 'transf_item');
 assert.deepEqual(r.transf.recebimentos, ['100', '250']);
 assert.match(api, /etapa === 'recebimento'/);
 assert.match(api, /recebimento:recebFim/);
});

test('V144: leitor do PC e janelinha também na Conferência de Transferência', () => {
 const rom = readFileSync(new URL('../api/_lib/romaneios.js', import.meta.url), 'utf8');
 assert.match(rom, /'\/agente\/romaneios\/transf-bipe' && req\.method === 'POST'\) return transfBipe\(loja, body\?\.codigo\)/);
 assert.match(rom, /if \(!c\) return \(await transfPainel\(loja\)\)/);
 assert.match(api, /export async function gravarTransfItem\(loja, c, codigoBruto, criadoPor(, lv = null)?\)/);
 assert.match(api, /return gravarTransfItem\(loja, await conf\(loja, body\.conferencia_id\), body\.codigo, actor\.id(, loteValidade\(body\.lote, body\.validade\))?\)/);
});

test('V145: "Conferir no PC" religa sozinho ao começar, pedir a finalização ou cancelar uma conferência', () => {
 const rom = readFileSync(new URL('../api/_lib/romaneios.js', import.meta.url), 'utf8');
 assert.match(rom, /export async function religarBloqueio\(loja\)/);
 assert.equal((rom.match(/await religarBloqueio\(loja\);/g) || []).length, 6);
 assert.equal((api.match(/await religarBloqueio\(loja\);/g) || []).length, 7);   // + Ctrl+Enter no PC (V145) + Puxar divergência (V148) + Editar e cancelar a edição (V166)
});

test('V145: ocorrência da transferência exige e guarda o número (SQL 067)', () => {
 assert.match(api, /if \(!numero\) throw bad\('Informe o número da ocorrência\.', 422\)/);
 assert.match(api, /ocorrencia_numero:numero/);
 const sql = readFileSync(new URL('../supabase/067_transf_ocorrencia_numero_v145.sql', import.meta.url), 'utf8');
 assert.match(sql, /add column if not exists ocorrencia_numero text/);
 const tela = readFileSync(new URL('../public/assets/telas/transferencia.js', import.meta.url), 'utf8');
 assert.match(tela, /data-tr-oc-numero=/);
 assert.match(tela, /\{id:oc\.dataset\.trOcorrencia, numero\}/);
});

test('V145: Ctrl+Enter no PC pede a finalização pela mesma regra do celular', () => {
 const rom = readFileSync(new URL('../api/_lib/romaneios.js', import.meta.url), 'utf8');
 assert.match(rom, /'\/romaneios\/finalizar' && req\.method === 'POST'\)\s*return pedirFinalizacao\(loja, await conferencia\(loja, body\.conferencia_id\), actor\)/);
 assert.match(rom, /'\/agente\/romaneios\/finalizar-pc' && req\.method === 'POST'/);
 assert.match(rom, /return \{ \.\.\.\(await pedirFinalizacao\(loja, c, null\)\), tipo:'romaneio'/);
 assert.match(api, /export async function transfFinalizarPc\(loja\)/);
});

test('V144: etapa sincronizar no agente e botão "Conferir no PC" na tela', () => {
 assert.match(api, /etapa === 'sincronizar'/);
 assert.match(tela, /id="tr-bloqueio"/);
 assert.match(tela, /'\/romaneios\/bloqueio', \{ bloquear:!desligar \}/);
});
