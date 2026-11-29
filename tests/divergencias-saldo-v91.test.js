import test from 'node:test';import assert from 'node:assert/strict';
import {compararMapaSaldo} from '../public/assets/divergencias-saldo.js';
test('compara somente mapas de funcionários e não soma aba Estoque',()=>{
 const m=[{ean:'7891234567890',tipo_mapa:'funcionario',quantidade:3},{ean:'7891234567890',tipo_mapa:'funcionario',quantidade:2},
 {ean:'7891234567890',tipo_mapa:'Estoque',quantidade:8},{ean:'7891234567890',tipo_mapa:'funcionario',quantidade:50,excluido_em:'2026-01-01'}];
 const x=compararMapaSaldo(m,[{ean:'7891234567890',quantidade:4}]);
 assert.equal(x[0].quantidade_mapa,5);assert.equal(x[0].diferenca,-1);assert.equal(x[0].situacao,'Mapa acima do saldo');
});
test('ausência de saldo não equivale a saldo zero',()=>{
 const x=compararMapaSaldo([{ean:'7891234567890',tipo_mapa:'funcionario',quantidade:2}],[]);
 assert.equal(x[0].saldo_procfit,null);assert.equal(x[0].situacao,'Sem saldo importado');
});
