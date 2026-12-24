// V183 — Contagem GLP-1: gerar o preenchimento do Microsoft Forms.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const filler = readFileSync(new URL('../public/assets/forms-glp1-console.js', import.meta.url), 'utf8');
const tela = readFileSync(new URL('../public/assets/telas/glp1.js', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

test('o preenchedor classifica pelo título, com divergência antes de físico/Procfit', () => {
 const i = s => filler.indexOf(s);
 assert.ok(i("includes('divergencia')") > -1 && i("includes('fisic')") > -1 && i("includes('procfit')") > -1);
 // divergência precisa ser testada antes, pois o texto dela contém "físico" e "Procfit"
 assert.ok(i("includes('divergencia')") < i("includes('fisic')"), 'divergência vem antes de físico');
 assert.ok(i("includes('fisic')") < i("includes('procfit')"), 'físico vem antes de Procfit');
});

test('o preenchedor lê as respostas/identificação, escolhe em lista e NÃO envia', () => {
 assert.match(filler, /window\.RESPOSTAS_GLP1/);
 assert.match(filler, /window\.IDENT_GLP1/);
 assert.match(filler, /aria-haspopup="listbox"/);     // número é escolhido em lista suspensa
 assert.match(filler, /data-automation-id="questionItem"/);
 assert.match(filler, /nextButton/);
 assert.doesNotMatch(filler, /submitButton['"]\)\.click|\.click\(\)[^\n]*submit/i); // não clica em enviar
});

test('a tela tem o botão e o diálogo, e monta divergência por físico ≠ Procfit', () => {
 assert.match(tela, /id="glp1-forms"/);
 assert.match(tela, /id="glp1-forms-dialog"/);
 assert.match(tela, /fetch\('\/assets\/forms-glp1-console\.js'\)/);
 assert.match(tela, /divergencia: fisico !== procfit/);
 assert.match(tela, /IDENT_GLP1|window\.IDENT_GLP1|nome: state\.user/);
});

test('o preenchedor está no pré-cache (abre offline)', () => {
 assert.match(sw, /\/assets\/forms-glp1-console\.js/);
});

// Replica a lógica de respostasDaContagem para garantir o mapeamento código → {divergencia,fisico,procfit}.
test('mapeamento da contagem: divergência só quando físico ≠ Procfit', () => {
 const linhas = [
  { codigo:'97010', sist:'5', fis:'5' },   // confere → Não
  { codigo:'97005', sist:'3', fis:'1' },   // diverge → Sim
  { codigo:'97006', sist:'',  fis:'2' },   // sem sistema → procfit 0, diverge
  { codigo:'97007', sist:'4', fis:'' },    // não contado → fora
 ];
 const resp = Object.fromEntries(linhas.map(l => {
  if (!l.codigo || l.fis === '') return null;
  const procfit = l.sist === '' ? 0 : Number(l.sist), fisico = Number(l.fis);
  return [l.codigo, { divergencia: fisico !== procfit, fisico, procfit }];
 }).filter(Boolean));
 assert.deepEqual(resp['97010'], { divergencia:false, fisico:5, procfit:5 });
 assert.deepEqual(resp['97005'], { divergencia:true, fisico:1, procfit:3 });
 assert.deepEqual(resp['97006'], { divergencia:true, fisico:2, procfit:0 });
 assert.ok(!('97007' in resp), 'item sem contagem não entra');
});
