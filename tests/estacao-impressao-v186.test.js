// V186 — Estação de impressão: o celular envia a folha e a aba do PC imprime da fila da loja.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { banco } from './_banco.js';
import { validarItensImpressao } from '../api/_lib/impressao.js';
const raiz = new URL('../', import.meta.url), ler = p => readFileSync(new URL(p, raiz), 'utf8');

const ROMANEIOS = [{ romaneio:'22728627', destino:'805', volumes:3 }, { romaneio:'10', destino:'2010', volumes:1 }];
const MALOTES = [{ cor:'Azul', lacre:'X10', destino:'Loja 2010' }];

test('validarItensImpressao normaliza e recusa listas inválidas', () => {
  assert.deepEqual(validarItensImpressao('romaneios', [{ romaneio:' 123 ', destino:' 805 ', volumes:2 }]), [{ romaneio:'123', destino:'805', volumes:2 }]);
  assert.deepEqual(validarItensImpressao('malotes', [{ cor:'Azul', lacre:'X1', destino:'805' }]), [{ cor:'Azul', lacre:'X1', destino:'805' }]);
  assert.throws(() => validarItensImpressao('romaneios', []), /Nada para imprimir/);
  assert.throws(() => validarItensImpressao('romaneios', [{ romaneio:'12a', destino:'x', volumes:1 }]), /Romaneio inválido/);
  assert.throws(() => validarItensImpressao('romaneios', [{ romaneio:'1', destino:'x', volumes:0 }]), /Volumes/);
  assert.throws(() => validarItensImpressao('malotes', [{ cor:'Azul', lacre:'', destino:'805' }]), /cor, lacre e destino/);
  assert.throws(() => validarItensImpressao('outro', [{}]), /Tipo de folha/);
});

test('fluxo: enviar do celular → fila → concluir e cancelar', async () => {
  const b = banco(); try {
    const env = await b.call('impressao/enviar', 'POST', { tipo:'romaneios', itens:ROMANEIOS });
    assert.equal(env.statusCode, 200); assert.equal(env.data.pendentes, 1);
    const id = env.data.id; assert.ok(id);
    assert.equal(b.dados.impressao_fila[0].situacao, 'pendente');

    let fila = (await b.call('impressao/fila')).data;
    assert.equal(fila.pendentes.length, 1);
    assert.deepEqual([fila.pendentes[0].tipo, fila.pendentes[0].itens, fila.pendentes[0].de], ['romaneios', 2, 'Conferente']);
    assert.deepEqual(fila.pendentes[0].payload.itens, ROMANEIOS);
    assert.equal(fila.recentes.length, 0);

    assert.equal((await b.call('impressao/concluir', 'POST', { id })).statusCode, 200);
    assert.equal((await b.call('impressao/concluir', 'POST', { id })).statusCode, 409, 'não conclui duas vezes');
    fila = (await b.call('impressao/fila')).data;
    assert.deepEqual([fila.pendentes.length, fila.recentes.length], [0, 1]);

    const env2 = await b.call('impressao/enviar', 'POST', { tipo:'malotes', itens:MALOTES });
    assert.equal((await b.call('impressao/cancelar', 'POST', { id:env2.data.id })).statusCode, 200);
    assert.equal((await b.call('impressao/fila')).data.pendentes.length, 0, 'cancelada não fica pendente');
  } finally { b.close(); }
});

test('acesso: funcionário não usa a estação; romaneio inválido é recusado', async () => {
  const f = banco({ perfil:'funcionario' }); try {
    assert.equal((await f.call('impressao/enviar', 'POST', { tipo:'romaneios', itens:ROMANEIOS })).statusCode, 403);
  } finally { f.close(); }
  const b = banco(); try {
    assert.equal((await b.call('impressao/enviar', 'POST', { tipo:'romaneios', itens:[{ romaneio:'x', destino:'1', volumes:1 }] })).statusCode, 422);
  } finally { b.close(); }
});

test('código: botão "Enviar para o PC", estação no menu e rota, imprimirFolha reaproveitada', () => {
  const ret = ler('public/assets/telas/retirada.js'), app = ler('public/assets/app.js'), est = ler('public/assets/telas/estacao-impressao.js');
  assert.match(ret, /data-ret-enviar/); assert.match(ret, /export function imprimirFolha/);
  assert.match(ret, /\/impressao\/enviar/);
  assert.match(app, /\['estacao-impressao','printer','Estação de impressão'\]/);
  assert.match(app, /case 'estacao-impressao':/);
  assert.match(est, /from '\.\/retirada\.js'/); assert.match(est, /\/impressao\/fila/);
});
