import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { aindaNoMesmoCodigo, SAIR_DO_CODIGO_MS } from '../public/assets/scanner.js';

const ler = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('V168: câmera contínua — o mesmo código só conta de novo depois de a câmera sair dele', () => {
 const s = { ultimoLido:'7891000100103', ultimoLidoVisto:1000 };
 assert.equal(aindaNoMesmoCodigo(s, '7891000100103', 1500), true);            // ainda apontando
 assert.equal(aindaNoMesmoCodigo(s, '7891000100103', 1500 + SAIR_DO_CODIGO_MS - 1), true);   // visto de novo: renova
 assert.equal(aindaNoMesmoCodigo(s, '7891000100103', 1500 + 2 * SAIR_DO_CODIGO_MS + 5), false); // saiu e voltou: conta
 assert.equal(aindaNoMesmoCodigo(s, '7891000100110', 1600), false);           // outro código: conta
 assert.equal(aindaNoMesmoCodigo({ ultimoLido:'', ultimoLidoVisto:0 }, '7891000100103', 10), false);
});

test('V168: as duas telas abrem a câmera contínua; a contínua não conta com outra janela aberta', () => {
 assert.match(ler('public/assets/telas/romaneios.js'), /abrirScannerEAN\(\{input:codigo,descrever,etiquetas:true,continuo:true/);
 assert.match(ler('public/assets/telas/transferencia.js'), /abrirScannerEAN\(\{ input:cod, descrever, etiquetas:true, continuo:true/);
 const sc = ler('public/assets/scanner.js');
 assert.match(sc, /if\(session\.continuo&&outraJanelaAberta\(\)\)return;/);
 assert.match(sc, /LEITURAS_MINIMAS = 4/);                                     // a confirmação por várias leituras continua
});

test('V168: Romaneio — fila de envio guardada no aparelho, Finalizar espera a fila, Cancelar limpa', () => {
 const t = ler('public/assets/telas/romaneios.js');
 assert.match(t, /const chaveFila = id => `rom-fila-\$\{id\}`;/);
 assert.match(t, /break;\s+\/\/ mantém a ordem/);
 assert.match(t, /antesDeFinalizar\?\.\(\);\s+await enviarFila\(c\.id\); await enviarFila\(c\.id\);/);
 assert.match(t, /ainda não chegaram ao site/);
 assert.match(t, /salvarGuardados\(c\.id, \[\]\); salvarFila\(c\.id, \[\]\);/);
 assert.match(t, /i\.tentando \? \{ \.\.\.i, tentando:false, motivo:SEM_RESPOSTA, auto:false \}/);   // não reenvia o que pode ter entrado
});

test('V168: servidor busca conferência, produto e seq ao mesmo tempo, sem rejeição solta', () => {
 const tr = ler('api/_lib/transferencia.js'), rom = ler('api/_lib/romaneios.js');
 assert.match(tr, /const cP = semSusto\(c\);/);
 assert.match(tr, /const ultimoP = idConf \? semSusto\(ultimoSeqTransf\(idConf\)\) : null;/);
 assert.match(rom, /const ultimoP = ultimoSeqItem\(confId\)\.then\(v => \(\{ v \}\), e => \(\{ e \}\)\);/);
});
