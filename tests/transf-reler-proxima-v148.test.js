import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const api = readFileSync(new URL('../api/_lib/transferencia.js', import.meta.url), 'utf8');
const tela = readFileSync(new URL('../public/assets/telas/transferencia.js', import.meta.url), 'utf8');
const sql = readFileSync(new URL('../supabase/070_transf_reler_e_proxima_v148.sql', import.meta.url), 'utf8');

test('V148: Puxar divergência — rota do site só para ocorrência com número no Procfit', () => {
 assert.match(api, /pathname === '\/romaneios\/transf\/reler'/);
 assert.match(api, /if \(c\.situacao !== 'ocorrencia'\) throw bad/);
 assert.match(api, /reler_pedido_em:agora\(\)/);
 assert.match(api, /Rode a SQL 070/);
});

test('V148: o PC só relê sem conferência em andamento; zerou → concluída sem ocorrência', () => {
 assert.match(api, /if \(!c\) return releituraPendente\(loja, desde\)/);
 assert.match(api, /acao:'transf_reler'/);
 assert.match(api, /etapa === 'relida'/);
 assert.match(api, /situacao:divergencias\.length \? 'ocorrencia' : 'concluida', reler_pedido_em:null, relido_em:agora\(\)/);
 assert.match(tela, /data-tr-reler=/);
});

test('V149: câmera reabre sempre depois da leitura (sem checkbox), só se não foi fechada pelo botão', () => {
 const scanner = readFileSync(new URL('../public/assets/scanner.js', import.meta.url), 'utf8');
 assert.doesNotMatch(tela, /tr-continuo/);
 assert.match(tela, /if \(motivo !== 'leitura'\) cameraViva = false/);
 assert.match(tela, /if \(!scannerLivre\(\) \|\| document\.querySelector\('dialog\[open\]'\)\) return;/);
 assert.match(scanner, /export const scannerLivre=/);
 assert.match(scanner, /session\.porLeitura\?'leitura':'usuario'/);
 assert.match(scanner, /if\(active\|\|dialog\(\)\?\.open\)return false;/);
});

test('V148: depois de Finalizar dá para começar outro romaneio (índice só para a que recebe códigos)', () => {
 assert.match(sql, /finalizar_pedido_em is null/);
 assert.match(sql, /add column if not exists reler_pedido_em/);
 assert.match(api, /const ja = ativas\.find\(x => !x\.finalizar_pedido_em\)/);
 assert.match(api, /ainda está sendo finalizado/);
 assert.match(api, /T_ATIVAS\.includes\(c\.situacao\) && !c\.finalizar_pedido_em/);
 assert.match(tela, /function desenharFinalizando\(\)/);
 assert.match(tela, /data-tr-retomar-id=/);
});
