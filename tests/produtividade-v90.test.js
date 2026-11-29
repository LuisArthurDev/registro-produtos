import test from 'node:test';import assert from 'node:assert/strict';
import {resumoLancamentosPorFuncionario} from '../public/assets/produtividade.js';
test('resumo contabiliza apenas mapas de funcionários com quantidade ativa, sem dados de outras abas',()=>{
 const resumo=resumoLancamentosPorFuncionario([
 {mapa_nome:'Ana',tipo_mapa:'funcionario',quantidade:3},
 {mapa_nome:'ANA',tipo_mapa:'funcionario',quantidade:2},
 {mapa_nome:'Carlos',tipo_mapa:'funcionario',quantidade:1},
 {mapa_nome:'Estoque',tipo_mapa:'Estoque',quantidade:100},
 {mapa_nome:'Ana',tipo_mapa:'funcionario',quantidade:2,excluido_em:'2026-11-29'},
 {mapa_nome:'Ana',tipo_mapa:'funcionario',quantidade:0},
 ]);
 assert.equal(resumo.length,2);assert.equal(resumo[0].funcionario,'Ana');assert.equal(resumo[0].registros,2);assert.equal(resumo[0].unidades,5);
});
