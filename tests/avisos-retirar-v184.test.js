// V184 — Aviso de 8h conta só "deve ser retirado" + vencidos (prazo do painel: 15 sensível / 60 demais), sem "A vencer".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { elegiveisPorUsuario } from '../api/notificacoes.js';
const src = readFileSync(new URL('../api/notificacoes.js', import.meta.url), 'utf8');
const user = 'cdff1a73-4ba3-4d99-9432-37e4a3d0b8b8';

test('conta vencidos + dentro do prazo de retirada; ignora os "A vencer"', () => {
 const u = [{ id:user, loja_id:'151' }];
 const maps = [
  { funcionario_id:user, loja_id:'151', tipo_mapa:'funcionario', quantidade:1, validade:'2026-11-01', produtos:{ secao:'Perfumaria' } }, // vencido
  { funcionario_id:user, loja_id:'151', tipo_mapa:'funcionario', quantidade:1, validade:'2026-12-29', produtos:{ secao:'Perfumaria' } }, // 50 dias → a retirar (≤60)
  { funcionario_id:user, loja_id:'151', tipo_mapa:'funcionario', quantidade:1, validade:'2027-02-07', produtos:{ secao:'Perfumaria' } }, // 90 dias → a vencer (fora)
  { funcionario_id:user, loja_id:'151', tipo_mapa:'funcionario', quantidade:1, validade:'2026-11-29', produtos:{ secao:'Alimentos' } },  // 20 dias, sensível → a vencer (>15, fora)
  { funcionario_id:user, loja_id:'151', tipo_mapa:'funcionario', quantidade:1, validade:'2026-11-20', produtos:{ secao:'Alimentos' } },  // 11 dias, sensível → a retirar (≤15)
 ];
 const m = elegiveisPorUsuario(maps, u, '2026-11-09').get(user);
 assert.equal(m.vencidos, 1, 'um vencido');
 assert.equal(m.aVencer, 2, 'um não-sensível a 50 dias + um sensível a 11 dias (dentro da retirada)');
 assert.equal(m.contagem, 3, 'total = vencidos + a retirar; os dois "A vencer" ficam de fora');
});

test('o cron usa o prazo de retirada (15/60) e a mensagem fala em retirar/vencidos', () => {
 assert.match(src, /\?15:60/);                                  // limite por seção
 assert.match(src, /para retirar ou j[áa] vencidos/i);          // texto novo
 assert.doesNotMatch(src, /pr[oó]ximos do vencimento/i);        // texto antigo removido
 assert.match(src, /\+60\*864e5/);                              // janela de busca de 60 dias
});

test('V197: a busca de mapas ignora itens já retirados (excluido_em null)', () => {
 // A query de mapa_lancamentos do aviso de 8h deve filtrar só os ativos, para não
 // contar produtos já retirados/baixados e disparar notificação indevida.
 assert.match(src, /mapa_lancamentos'[\s\S]{0,160}excluido_em:'is\.null'/);
});
