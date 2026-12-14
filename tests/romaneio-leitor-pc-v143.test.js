import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { itemDaLista } from '../api/_lib/romaneios.js';

const t = readFileSync(new URL('../api/_lib/romaneios.js', import.meta.url), 'utf8');

test('V143: celular e leitor do PC gravam o item pela mesma função (mesmas checagens)', () => {
 assert.match(t, /async function gravarItem\(loja, c, body, criadoPor, \{ envioFinal=false, ultimoP=null \} = \{\}\)/);
 assert.match(t, /'\/romaneios\/itens' && req\.method === 'POST'\)\{[\s\S]{0,300}?return gravarItem\(loja, await conferencia\(loja, confId\), body, actor\.id, \{ ultimoP \}\)/);
});

test('V143: rotas do conector — conferir sem gravar, envio final com quantidade e a janelinha', () => {
 assert.match(t, /'\/agente\/romaneios\/bipe'[\s\S]*?body\?\.conferir === true[\s\S]*?validarItem\(c,/);
 assert.match(t, /gravarItem\(loja, c, \{ codigo:body\?\.codigo, quantidade, lote:null \}, null, \{ envioFinal \}\)/);
 assert.match(t, /'\/agente\/romaneios\/painel'[\s\S]*?itens:await itensDe\(c\.id\)/);
 // finalizar sem itens no site é aceito se o PC estiver online (bipes guardados no conector)
 assert.match(t, /!agenteOnline\(await agenteDaLoja\(loja\)\)/);
});

test('V143: EAN com código diferente no cadastro do site acha o produto da lista pela descrição', () => {
 const lista = [{ codigo_interno:'91985', descricao:'BASE LIQ MAYBELLINE FIT ME FPS-22 361 30ML', quantidade:2 }];
 assert.deepEqual(itemDaLista([{ codigo_interno:'86078', descricao:'BASE LIQ MAYBELLINE FIT ME FPS-22  361 30ML' }], lista),
  { codigo_interno:'91985', descricao:'BASE LIQ MAYBELLINE FIT ME FPS-22 361 30ML' });
 assert.equal(itemDaLista([{ codigo_interno:'1', descricao:'OUTRO' }], lista), null);
 assert.equal(itemDaLista([{ codigo_interno:'091985', descricao:'X' }], lista).codigo_interno, '091985');
 // fora da lista não é mais recusado no site: vai com o código do cadastro e o Procfit confere
 assert.match(t, /if \(certo\)\{ codigo_interno = certo\.codigo_interno; descricao = certo\.descricao \|\| descricao; \}\s*\}/);
 assert.doesNotMatch(t, /else codigo_interno = null;/);
});
