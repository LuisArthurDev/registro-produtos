import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const org = readFileSync(new URL('../public/assets/organizacao-secoes.js', import.meta.url), 'utf8');

test('V97: contador de ocultas fica FORA do botão (o decorador de ícones apagava e quebrava o Salvar)', () => {
  assert.doesNotMatch(org, /<button[^>]*id="org-manage-toggle"[^>]*>[^<]*<span id="org-inactive-count"/);
  assert.match(org, /id="org-manage-toggle"[^>]*data-icon-keep-label[^>]*>Gerenciar ocultas e excluídas<\/button><span id="org-inactive-count"/);
  assert.match(org, /const contador=content\.querySelector\('#org-inactive-count'\);if\(contador\)/);
});

test('V97: nenhum elemento com id fica dentro de um <button> nesta tela', () => {
  for (const m of org.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g))
    assert.doesNotMatch(m[1].replace(/\$\{[^}]*\}/g, ''), /\bid="/, 'id dentro de botão: ' + m[0].slice(0, 80));
});
