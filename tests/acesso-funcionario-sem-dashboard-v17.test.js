import { fonteApp } from './_fonte.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const app=fonteApp();
const visual=src('public/assets/visualizacao.js');
const serviceWorker=src('public/sw.js');
const htmlLaunch=src('public/lancamentos.html');
test('funcionário não recebe Dashboard nem Mapa Conferente no menu',()=>{
  assert.match(app,/const items=isGeral\(\)\?menusGeral:menus\.filter\(podeMenu\)/);
  assert.match(app,/state\.user\?\.perfil==='funcionario'/);
  assert.match(app,/state\.user\?\.perfil==='funcionario' \|\| \(mobile && \(fromLogin \|\| !location\.hash\)\)/);
});
test('após login móvel abre Lançamentos mesmo com hash antigo do Dashboard',()=>{
  assert.match(app,/function showApp\(fromLogin=false\)/);
  assert.match(app,/mobile && \(fromLogin \|\| !location\.hash\)/);
  assert.match(app,/location\.replace\(mobile\?'\/lancamentos\.html':'\/visualizacao\.html'\)/);
  assert.match(app,/f\.elements\.pin\.value='';showApp\(true\)/);
});
test('link explícito para o Painel Conferente é exclusivo de administrador',()=>{
  assert.match(app,/\(isAdmin\(\)\|\|isGerente\(\)\)\?\(isGerente\(\)\?'<a class="btn-outline" href="\/#conf-transferencia">← Painel<\/a>':'<a class="btn-outline" href="\/#dashboard">← Painel<\/a>'\):''/);   // V166: gerente vai à Conferência
  assert.match(app,/state\.user\?\.perfil==='funcionario' \|\| \(mobile && \(fromLogin \|\| !location\.hash\)\)/);
  assert.match(htmlLaunch,/id="launch-to-panel"/);
});
test('Visualização não apresenta gráfico de Queima, reservado ao Dashboard',()=>{
  assert.doesNotMatch(visual,/queima-donut|queima-progress|resumoQueima\(/);
  assert.match(app,/async function dashboard\(\)/);
  assert.match(app,/class="queima-donut"/);
  assert.match(visual,/Todas as abas especiais/);
});
test('cache da PWA é atualizado',()=>{
  assert.match(serviceWorker,/registro-validades-v\d+/);
});
