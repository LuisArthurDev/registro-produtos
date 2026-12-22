import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../public/assets/app.css', import.meta.url), 'utf8');

test('V154: no celular o menu mostra o título das abas mesmo recolhido', () => {
 assert.match(css, /@media\(max-width:900px\)\{\s*\.shell\.sidebar-collapsed \.sidebar\{padding-inline:10px\}\s*\.shell\.sidebar-collapsed \.sidebar \.nav-label\{display:block\}/);
});
