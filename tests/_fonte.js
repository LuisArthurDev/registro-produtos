// Fonte da API para testes que conferem TEXTO do código.
// Desde a V93 a API está dividida em api/index.js + api/_lib/*.js; estes testes
// leem o conjunto, para continuarem válidos independentemente do arquivo onde a regra está.
import { readFileSync, readdirSync } from 'node:fs';

const raiz = new URL('../', import.meta.url);
// Idem para o front-end: desde a V93 as telas ficam em public/assets/telas/*.js.
export function fonteApp() {
  const telas = readdirSync(new URL('public/assets/telas/', raiz)).filter(f => f.endsWith('.js')).sort();
  return ['public/assets/app.js', ...telas.map(f => 'public/assets/telas/' + f)].map(p => readFileSync(new URL(p, raiz), 'utf8')).join('\n');
}
export function fonteApi() {
  const lib = readdirSync(new URL('api/_lib/', raiz)).filter(f => f.endsWith('.js')).sort();
  return ['api/index.js', ...lib.map(f => 'api/_lib/' + f)].map(p => readFileSync(new URL(p, raiz), 'utf8')).join('\n');
}
