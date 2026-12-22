import test from 'node:test';
import assert from 'node:assert/strict';
import {montarListaProcfit, dataProcfit, CABECALHO_PROCFIT} from '../public/assets/procfit.js';
const map = (overrides={})=>({codigoInterno:'97362',ean:'07898962711477',lote:'ABC123',validade:'2026-11-30',quantidade:2,...overrides});

test('Gera cabeçalho e colunas exatamente na ordem do TXT do Procfit',()=>{
 const r=montarListaProcfit([map(),map({codigoInterno:'',ean:'07891234567890',lote:'LOTE02',validade:'2026-12-15',quantidade:1})]);
 assert.equal(r.texto, 'Código Interno\tEAN\tLote\tValidade\tQuantidade\r\n97362\t07898962711477\tABC123\t30/11/2026\t2\r\n\t07891234567890\tLOTE02\t15/12/2026\t1');
 assert.equal(r.total,2);
 assert.deepEqual(CABECALHO_PROCFIT,['Código Interno','EAN','Lote','Validade','Quantidade']);
});
test('Não converte EAN para número, mesmo quando começa com zero',()=>{
 const r=montarListaProcfit([map({ean:'00007898962711477',codigoInterno:''})]);
 assert.match(r.texto,/\r\n\t00007898962711477\t/);
});
test('Formata datas válidas ISO e brasileiras; rejeita datas impossíveis',()=>{
 assert.equal(dataProcfit('2028-02-29'),'29/02/2028');
 assert.equal(dataProcfit('29/2/2028'),'29/02/2028');
 assert.equal(dataProcfit('2027-02-29'),'');
 assert.equal(dataProcfit('2026-13-01'),'');
 assert.equal(dataProcfit('2026-11-30T00:00:00.000Z'),'30/11/2026');
});
test('Quantidade corrigida é preferida em conferência; não substitui saldo ausente por mapa',()=>{
 const r=montarListaProcfit([
  map({quantidadeMapa:9,quantidadeCorrigida:3,quantidade:9}),
  map({ean:'07890000000001',quantidadeCorrigida:0}),
  map({ean:'07890000000002',quantidadeCorrigida:null}),
 ],{corrigido:true});
 assert.equal(r.total,1);assert.match(r.texto,/ABC123\t30\/11\/2026\t3/);
 assert.deepEqual(r.ignorados,{zerados:1,semSaldo:1,invalidos:0,formulasEspeciais:0,duplicados:0});
});
test('Registros com quantidade zero, inválida ou dados obrigatórios ausentes não são copiados',()=>{
 const r=montarListaProcfit([
  map({quantidade:0}),map({quantidade:-1}),map({lote:''}),map({validade:'2026-02-31'}),map({ean:'',codigoInterno:''}),map({quantidade:'1.5'}),map({quantidade:2})
 ]);
 assert.equal(r.total,1);assert.deepEqual(r.ignorados,{zerados:1,semSaldo:0,invalidos:5,formulasEspeciais:0,duplicados:0});
});
test('Sanitiza tabulações e quebras de linha nos dados sem desalinhar o formato do Procfit',()=>{
 const r=montarListaProcfit([map({lote:'LOTE\tX\nY'})]);
 assert.equal(r.texto.split('\r\n')[1].split('\t').length,5);
 assert.match(r.texto,/LOTE X Y/);
});
