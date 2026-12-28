// V188 — Fila de impressão aceita PDFs (NF-e, romaneio inverso) por upload, do celular ou do PC.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { banco } from './_banco.js';
const raiz = new URL('../', import.meta.url), ler = p => readFileSync(new URL(p, raiz), 'utf8');

const pdfB64 = (txt = '%PDF-1.4\n%fake\n') => Buffer.from(txt).toString('base64');

test('documento: enviar PDF → fila → arquivo assinado → concluir', async () => {
  const b = banco(); try {
    const env = await b.call('impressao/documento', 'POST', { nome:'nfe 123.pdf', tamanho:20, dados:pdfB64() });
    assert.equal(env.statusCode, 200); assert.ok(env.data.id);
    const linha = b.dados.impressao_fila[0];
    assert.equal(linha.tipo, 'documento');
    assert.equal(linha.payload.arquivo.nome, 'nfe 123.pdf');
    assert.match(linha.payload.arquivo.caminho, /^151\/[0-9a-f-]+\.pdf$/);

    const fila = (await b.call('impressao/fila')).data;
    assert.equal(fila.pendentes.length, 1);
    assert.deepEqual([fila.pendentes[0].tipo, fila.pendentes[0].nome], ['documento', 'nfe 123.pdf']);

    const arq = await b.call('impressao/arquivo&id=' + env.data.id);     // mock: route=path&id=
    assert.equal(arq.statusCode, 200); assert.match(arq.data.url, /object\/sign\/impressao\/151\//);

    assert.equal((await b.call('impressao/concluir', 'POST', { id:env.data.id })).statusCode, 200);
    const fila2 = (await b.call('impressao/fila')).data;
    assert.deepEqual([fila2.pendentes.length, fila2.recentes.length], [0, 1]);
    assert.equal(fila2.recentes[0].tipo, 'documento');
  } finally { b.close(); }
});

test('documento: validações (extensão, conteúdo, tamanho) e cancelar', async () => {
  const b = banco(); try {
    assert.equal((await b.call('impressao/documento', 'POST', { nome:'nota.txt', dados:pdfB64() })).statusCode, 422, 'só PDF');
    assert.equal((await b.call('impressao/documento', 'POST', { nome:'x.pdf', dados:Buffer.from('oi').toString('base64') })).statusCode, 422, 'conteúdo não é PDF');
    const grande = Buffer.alloc(4 * 1024 * 1024 + 1, 0x41); Buffer.from('%PDF-').copy(grande);
    assert.equal((await b.call('impressao/documento', 'POST', { nome:'g.pdf', dados:grande.toString('base64') })).statusCode, 413, 'máx. 4 MB');

    const env = await b.call('impressao/documento', 'POST', { nome:'y.pdf', dados:pdfB64() });
    assert.equal((await b.call('impressao/cancelar', 'POST', { id:env.data.id })).statusCode, 200);
    assert.equal((await b.call('impressao/fila')).data.pendentes.length, 0, 'documento cancelado sai da fila');
  } finally { b.close(); }
});

test('documento: funcionário não envia', async () => {
  const f = banco({ perfil:'funcionario' }); try {
    assert.equal((await f.call('impressao/documento', 'POST', { nome:'x.pdf', dados:pdfB64() })).statusCode, 403);
  } finally { f.close(); }
});

test('código: Estação com abas Retirada/Fila, upload de PDF e impressão de documento', () => {
  const est = ler('public/assets/telas/estacao-impressao.js');
  assert.match(est, /data-tab="fila"/); assert.match(est, /data-tab="retirada"/);
  assert.match(est, /\/impressao\/documento/); assert.match(est, /\/impressao\/arquivo/);
  assert.match(est, /readAsDataURL/); assert.match(est, /imprimirDocumento/);
});
