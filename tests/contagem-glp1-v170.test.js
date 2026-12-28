// V170 — Contagem GLP-1 e categorias do menu.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const ler = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('V170: SQL 074 cria as tabelas e a coluna codigos do pedido', () => {
 const sql = ler('supabase/074_contagem_glp1_chaves_v170.sql');
 for (const t of ['agente_chaves', 'glp1_itens', 'glp1_contagens', 'estoque_pedidos'])
  assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${t}`), t);
 assert.match(sql, /ADD COLUMN IF NOT EXISTS codigos jsonb/);
 assert.match(sql, /UNIQUE \(loja_id, data, produto_id\)/);   // uma contagem por produto por dia
});

test('V170: menu em categorias Rotina / Operação / Cadastros / Configurações', () => {
 const app = ler('public/assets/app.js');
 assert.match(app, /romaneios:'Rotina','imprimir-retirada':'Rotina','estacao-impressao':'Rotina','contagem-glp1':'Rotina'/);
 assert.match(app, /auditoria:'Configurações',notificacoes:'Configurações'/);
 assert.match(app, /\['contagem-glp1','syringe','Contagem GLP-1'\]/);
 // gerente também usa a Contagem GLP-1 e a Estação de impressão (V186).
 assert.match(app, /gerenteMenuIds=new Set\(\['romaneios','imprimir-retirada','estacao-impressao','contagem-glp1'\]\)/);
});

