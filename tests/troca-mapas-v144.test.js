import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { classesTroca, resumoTroca } from '../public/assets/telas/usuarios.js';

const sql = readFileSync(new URL('../supabase/066_troca_mapas_v144.sql', import.meta.url), 'utf8');
const api = readFileSync(new URL('../api/index.js', import.meta.url), 'utf8');

const regs = [
 { dono:'a', secao:'HIGIENE', grupo:'SHAMPOO', quantidade:3 },
 { dono:'a', secao:'Medicamentos ', grupo:'GENERICO', quantidade:2 },
 { dono:'b', secao:'higiene', grupo:'SABONETE', quantidade:5 },
 { dono:'b', secao:'BELEZA', grupo:'SHAMPOO', quantidade:1 },
];

test('V144: seções e grupos presentes nos dois mapas (mesma chave do SQL: sem diferenciar maiúsculas/espaços)', () => {
 const { secoes, grupos } = classesTroca(regs);
 assert.deepEqual(secoes.map(s => s.nome), ['BELEZA', 'HIGIENE', 'Medicamentos']);
 const hig = secoes.find(s => s.nome === 'HIGIENE');
 assert.deepEqual([hig.a, hig.b], [{ itens:1, un:3 }, { itens:1, un:5 }]);
 assert.deepEqual(grupos.find(g => g.nome === 'SHAMPOO').b, { itens:1, un:1 });
});

test('V144: mapa inteiro troca tudo; por partes entra o item com a seção OU o grupo marcado', () => {
 assert.deepEqual(resumoTroca(regs, { todo:true }), { deA:2, deB:2, unA:5, unB:6 });
 assert.deepEqual(resumoTroca(regs, { todo:false, secoes:['Higiene'] }), { deA:1, deB:1, unA:3, unB:5 });
 assert.deepEqual(resumoTroca(regs, { todo:false, secoes:['medicamentos'], grupos:['shampoo'] }), { deA:2, deB:1, unA:5, unB:1 });
 assert.deepEqual(resumoTroca(regs, { todo:false }), { deA:0, deB:0, unA:0, unB:0 });
});

test('V144: SQL 066 troca os dois lados numa transação só, com o quadro e auditoria', () => {
 assert.match(sql, /CREATE OR REPLACE FUNCTION public\.trocar_mapas_v144/);
 assert.match(sql, /SET funcionario_id=CASE WHEN c\.dono='a' THEN b\.id ELSE a\.id END/);
 assert.match(sql, /UPDATE public\.organizacao_grupos/);
 assert.match(sql, /'trocar_mapas'/);
 assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.trocar_mapas_v144\(uuid,text,uuid,uuid,boolean,text\[\],text\[\],boolean\) TO service_role/);
 assert.match(api, /pathname==='\/usuarios\/trocar-mapas'&&req\.method==='POST'\)return trocarMapas\(actor,body\)/);
 assert.match(api, /if\(actor\.perfil!=='admin'\)throw bad\('Somente o administrador da loja pode trocar mapas\.',403\)/);
});
