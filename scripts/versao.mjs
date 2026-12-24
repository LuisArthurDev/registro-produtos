#!/usr/bin/env node
/* Versão do app (PWA) em um único comando.
 *
 *   npm run versao -- 93 descricao-curta   → aplica a versão 93
 *   npm run versao                          → apenas confere (falha se houver inconsistência)
 *
 * Atualiza:
 *  - ?v= do app.js e do app.css nos três HTML;
 *  - nome do cache no public/sw.js (registro-validades-vNN-descricao);
 *  - lista STATIC do public/sw.js, GERADA a partir dos HTML e dos imports dos módulos.
 *    Assim nenhum módulo importado fica fora do cache offline (bug corrigido na V92).
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, posix } from 'node:path';

export const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
export const PAGINAS = ['index.html', 'lancamentos.html', 'visualizacao.html'];
const FIXOS = ['/', ...PAGINAS.map(p => '/' + p), '/icon-192.png', '/manifest.webmanifest', '/assets/forms-glp1-console.js'];
const ler = (rel, base) => readFileSync(join(base, rel), 'utf8');
const gravar = (rel, txt, base) => writeFileSync(join(base, rel), txt, 'utf8');
const semQuery = url => url.split('?')[0];

/** Recursos locais referenciados pelos HTML e, recursivamente, pelos imports dos módulos. */
export function coletarRecursos(base = PUBLIC) {
  const achados = new Set(), fila = [];
  const add = url => {
    if (achados.has(url)) return;
    achados.add(url);
    if (semQuery(url).endsWith('.js')) fila.push(url);
  };
  for (const p of PAGINAS)
    for (const m of ler(p, base).matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="(\/assets\/[^"]+)"/g)) add(m[1]);
  while (fila.length) {
    const arquivo = semQuery(fila.shift());
    const txt = ler(arquivo.slice(1), base);
    for (const m of txt.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"](\.{1,2}\/[^'"]+)['"]/g))
      add(posix.join(posix.dirname(arquivo), m[1]));
  }
  return [...achados].sort();
}

export function lerEstado(base = PUBLIC) {
  const sw = ler('sw.js', base);
  const nome = /const NAME='(registro-validades-v(\d+)[^']*)'/.exec(sw);
  const statico = /const STATIC=\[([^\]]*)\]/.exec(sw);
  const paginas = Object.fromEntries(PAGINAS.map(p => {
    const html = ler(p, base);
    return [p, { js: /\/assets\/app\.js\?v=(\d+)/.exec(html)?.[1] || null, css: /\/assets\/app\.css\?v=(\d+)/.exec(html)?.[1] || null }];
  }));
  return {
    sw, nomeCache: nome?.[1] || null, versaoCache: nome ? Number(nome[2]) : null,
    STATIC: statico ? [...statico[1].matchAll(/'([^']+)'/g)].map(m => m[1]) : null, paginas
  };
}

/** Lista de problemas (vazia = tudo consistente). */
export function conferir(base = PUBLIC) {
  const e = lerEstado(base), problemas = [];
  if (!e.nomeCache) problemas.push('sw.js: NAME fora do padrão registro-validades-vNN-…');
  if (!e.STATIC) { problemas.push('sw.js: lista STATIC não encontrada'); return problemas; }
  const versoes = new Set();
  for (const [p, v] of Object.entries(e.paginas)) {
    if (!v.js || !v.css) problemas.push(`${p}: app.js?v= ou app.css?v= ausente`);
    versoes.add(v.js); versoes.add(v.css);
  }
  if (versoes.size > 1) problemas.push(`HTML com versões diferentes de app.js/app.css: ${[...versoes].join(', ')}`);
  const v = [...versoes][0];
  if (v && e.versaoCache !== Number(v)) problemas.push(`cache do sw.js é v${e.versaoCache}, mas os HTML usam ?v=${v}`);
  for (const url of coletarRecursos(base))
    if (!e.STATIC.includes(url)) problemas.push(`fora do pré-cache (app não abre offline): ${url}`);
  for (const url of e.STATIC) {
    const caminho = semQuery(url) === '/' ? 'index.html' : semQuery(url).slice(1);
    if (!existsSync(join(base, caminho))) problemas.push(`pré-cache aponta para arquivo inexistente: ${url}`);
  }
  return problemas;
}

export function aplicarVersao(versao, descricao, base = PUBLIC) {
  if (!Number.isInteger(versao) || versao < 1) throw new Error('Informe a versão como número inteiro, ex.: 93');
  const desc = String(descricao || 'atualizacao').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'atualizacao';
  for (const p of PAGINAS) {
    const html = ler(p, base);
    gravar(p, html.replace(/(\/assets\/app\.(?:js|css)\?v=)\d+/g, `$1${versao}`), base);
  }
  const recursos = [...FIXOS, ...coletarRecursos(base)];
  const lista = recursos.map(r => `'${r}'`).join(',');
  let sw = ler('sw.js', base);
  sw = sw.replace(/const NAME='[^']*'/, `const NAME='registro-validades-v${versao}-${desc}'`)
         .replace(/const STATIC=\[[^\]]*\]/, `const STATIC=[${lista}]`);
  gravar('sw.js', sw, base);
  return { nomeCache: `registro-validades-v${versao}-${desc}`, recursos: recursos.length };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [v, ...desc] = process.argv.slice(2);
  if (v) {
    const r = aplicarVersao(Number(v), desc.join(' '));
    console.log(`Versão aplicada: ${r.nomeCache} (${r.recursos} recursos no pré-cache).`);
  }
  const problemas = conferir();
  if (problemas.length) { console.error('Inconsistências:\n - ' + problemas.join('\n - ')); process.exitCode = 1; }
  else console.log('Versão e pré-cache consistentes.');
}
