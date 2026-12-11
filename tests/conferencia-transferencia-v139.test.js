import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { codigoTransf, esperadoTransf, agruparAba, proximaTransf, dataIso, ABAS_ESPECIAIS, eanDaLinha } from '../api/_lib/transferencia.js';
import { contagemTransf } from '../public/assets/telas/transferencia.js';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('V139: código bipado aceita EAN e etiqueta L; recusa o resto', () => {
 assert.deepEqual(codigoTransf(' 7897383900163 '), { codigo:'7897383900163', etiqueta:false });
 assert.deepEqual(codigoTransf('l0001561463'), { codigo:'L0001561463', etiqueta:true });
 assert.throws(() => codigoTransf('L123'), /Código inválido/);
 assert.throws(() => codigoTransf('0'), /Código inválido/);
 assert.throws(() => codigoTransf('ABC'), /Código inválido/);
});

test('V140: código interno digitado (até 7 números) é aceito na Transferência', () => {
 assert.deepEqual(codigoTransf('12345'), { codigo:'12345', etiqueta:false, interno:true });
 assert.deepEqual(codigoTransf('0087055'), { codigo:'87055', etiqueta:false, interno:true });
 assert.match(read('supabase/065_transf_codigo_interno_v140.sql'), /transf_itens_codigo_check CHECK \(length\(codigo\) BETWEEN 1 AND 20\)/);
});

test('V139: Divergências Romaneio vira a lista do romaneio (código sem zeros, divergência calculada)', () => {
 const l = esperadoTransf([{ produto:'0087055', descricao:'DERCOS', qtde:'2', conf:'1', div:'-1' }, { produto:'82435', qtde:1, conf:1 }, { produto:'' }]);
 assert.deepEqual(l, [{ produto:'87055', descricao:'DERCOS', qtde:2, conf:1, div:-1 }, { produto:'82435', descricao:'', qtde:1, conf:1, div:0 }]);
});

test('V139: aba especial — F1-Coleta agrupada por EAN + lote + validade; sem lote/validade fica de fora', () => {
 const { grupos, ignorados } = agruparAba([
  { ean:'7897383900163', lote:'ab1', validade:'10/05/2027' }, { ean:'7897383900163', lote:'AB1', validade:'10/05/2027' },
  { ean:'7897383900163', lote:'AB2', validade:'2027-06-01' }, { ean:'7897383900163', lote:'', validade:'10/05/2027' },
  { ean:'7897383900163', lote:'X', validade:'  /  /    ' }]);
 assert.deepEqual(grupos.map(g => [g.lote, g.validade, g.quantidade]), [['AB1','2027-05-10',2], ['AB2','2027-06-01',1]]);
 assert.deepEqual(ignorados.map(i => i.motivo), ['sem lote', 'sem validade']);
 assert.equal(dataIso('31/02/2027'), null);
 assert.equal(dataIso('06/2028'), '2028-06-30'); assert.equal(dataIso('02/2028'), '2028-02-29'); assert.equal(dataIso('13/2028'), null);
 assert.equal(eanDaLinha({ produto:'87055' }, ['7898617525152', '7899706254373'], new Set(['7899706254373'])), '7899706254373');
 assert.equal(eanDaLinha({ produto:'87055' }, ['7898617525152', '7899706254373'], new Set()), '7898617525152');
 assert.equal(eanDaLinha({ produto:'1' }, [], new Set()), '');
 assert.deepEqual(ABAS_ESPECIAIS, ['Estoque','Termolabil','Psicotropicos','Antibioticos']);
});

test('V139: próxima ação do PC — localizar → códigos pendentes → finalizar; escolher deixa o PC livre', () => {
 const base = { id:'c1', romaneio:'23047269', aba_especial:null };
 assert.equal(proximaTransf({ ...base, situacao:'localizar' }, []).acao, 'transf_abrir');
 assert.equal(proximaTransf({ ...base, situacao:'escolher' }, []), null);
 assert.equal(proximaTransf({ ...base, situacao:'importar' }, []), null);          // já conferido: espera escolher o mapa
 const itens = [{ id:'i2', seq:2, codigo:'L0001561463', situacao:'pendente' }, { id:'i1', seq:1, codigo:'7897383900163', situacao:'lancado' }];
 const r = proximaTransf({ ...base, situacao:'aberta', procfit_conferencia:'3149733' }, itens);
 assert.equal(r.acao, 'transf_item'); assert.equal(r.item.codigo, 'L0001561463'); assert.equal(r.transf.procfit_conferencia, '3149733');
 assert.equal(proximaTransf({ ...base, situacao:'finalizando' }, itens).acao, 'transf_item');   // pendentes antes do fim
 assert.equal(proximaTransf({ ...base, situacao:'finalizando' }, [itens[1]]).acao, 'transf_finalizar');
 // V153: código com erro (pulado pelo Procfit) não impede mais a finalização.
 assert.equal(proximaTransf({ ...base, situacao:'finalizando' }, [{ ...itens[0], situacao:'erro' }]).acao, 'transf_finalizar');
 assert.equal(proximaTransf({ ...base, situacao:'erro', mensagem:'x' }, []).pausado, true);
});

test('V139: tela conta bipados por código interno contra a lista do romaneio', () => {
 const l = contagemTransf([{ produto:'87055', qtde:2 }, { produto:'82435', qtde:1 }],
  [{ codigo_interno:'0087055', situacao:'lancado' }, { codigo_interno:'87055', situacao:'pendente' }, { codigo_interno:'82435', situacao:'cancelado' }]);
 assert.deepEqual(l.map(x => x.bipado), [2, 0]);
});

test('V139: rotas, menu e SQL da Conferência de Transferência', () => {
 const rom = read('api/_lib/romaneios.js'), app = read('public/assets/app.js'), sql = read('supabase/063_conferencia_transferencia_v139.sql');
 assert.match(rom, /pathname\.startsWith\('\/romaneios\/transf\/'\)\) return transfUsuario/);
 assert.match(rom, /proximoTransfAgente\(loja\)/);
 assert.match(app, /\['conf-transferencia','box-check','Conferência'\]/);   // V155: nome curto e ícone próprio
 assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.transf_conferencias/);
 assert.match(sql, /aba_especial text CHECK \(aba_especial IS NULL OR/);
 assert.match(sql, /ADD CONSTRAINT transf_conferencias_situacao_check[\s\S]*'importar'/);
 assert.match(read('api/_lib/transferencia.js'), /etapa === 'ja_conferida'/);
 assert.match(read('api/_lib/transferencia.js'), /'\/romaneios\/transf\/importar'/);
 assert.match(read('public/assets/telas/transferencia.js'), /data-tr-fila="pausar"/);
 assert.match(read('supabase/064_romaneio_codigo_interno_v139.sql'), /CHECK \(length\(codigo\) BETWEEN 1 AND 20\)/);
});
