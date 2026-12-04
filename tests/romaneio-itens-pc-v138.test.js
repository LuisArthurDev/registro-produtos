import test from 'node:test';
import assert from 'node:assert/strict';
import { itensDoPc, proximaAcao } from '../api/_lib/romaneios.js';

test('V138: o que o Diverg. tem a mais que o site vira item "lançado no PC"', () => {
  const esperado = [
    { produto:'90095', descricao:'BOMBOM', qtde:11, conf:11 },
    { produto:'00078724', descricao:'ESMALTE', qtde:2, conf:2 },
    { produto:'555', descricao:'SÓ NO SITE', qtde:3, conf:1 },
    { produto:'777', descricao:'NADA', qtde:1, conf:0 },
  ];
  const itens = [
    { codigo_interno:'90095', quantidade:1, situacao:'lancado' },
    { codigo_interno:'90095', quantidade:10, situacao:'pendente' },   // ainda não foi ao Procfit: não conta
    { codigo_interno:'78724', quantidade:2, situacao:'lancado' },      // zeros à esquerda: mesmo produto
    { codigo_interno:'555', quantidade:3, situacao:'lancado' },
    { codigo_interno:'777', quantidade:1, situacao:'cancelado' },
  ];
  const r = itensDoPc(esperado, itens);
  assert.deepEqual(r.adicionados, [{ codigo_interno:'90095', descricao:'BOMBOM', quantidade:10 }]);
  assert.deepEqual(r.a_menos, [{ codigo_interno:'555', quantidade:2 }]);
});

test('V138: conferência aberta sem item também informa a conferencia_ativa ao PC (proximaAcao sem item = nada)', () => {
  assert.deepEqual(proximaAcao({ id:'c', situacao:'aberta', romaneio:'1', volumes:1 }, []), { acao:'nada' });
});
