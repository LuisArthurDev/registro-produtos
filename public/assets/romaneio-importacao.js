/* V106 — Importação de romaneios pendentes (XLS ou ODS), lida no navegador.
 * Aceita, por exemplo:
 *   "V151 TTV QUEIMA.xls"     Filial | Código | Descriçao | Validade | Qntd | Curva | Destino | Romaneio
 *   "Romaneios Pendentes.ods" Produto (código) | Produto (descrição) | Quantidade | Romaneio
 * O Romaneio costuma estar em célula mesclada: linha sem romaneio pertence ao romaneio de cima.
 * Validade e Filial são opcionais. O servidor confere tudo de novo. */
import { lerCelulasXls, dataSerialExcel } from './queima-xls.js';
import { lerODS } from './ods.js';

export const LIMITE_ROMANEIOS = 1000, LIMITE_LINHAS = 10000;
const norm = v => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[.:]/g, ' ').replace(/\s+/g, ' ').trim();
const digitos = v => { const s = String(v ?? '').trim().replace(/\.0+$/, ''); return /^\d+$/.test(s) ? s.replace(/^0+(?=\d)/, '') : ''; };

/** Validade em ISO (aaaa-mm-dd) ou null: número serial do Excel, dd/mm/aaaa, aaaa-mm-dd ou mm/aaaa (último dia do mês). */
export function validadeImportada(v){
 if (v === null || v === undefined || v === '') return null;
 if (typeof v === 'number' || /^\d{5}(\.0+)?$/.test(String(v).trim())) {
  const n = Number(v); if (n > 20000 && n < 80000) { try { return dataSerialExcel(n); } catch { return null; } } return null;
 }
 const s = String(v).trim(); let m;
 const iso = (a, me, d) => { const dt = new Date(Date.UTC(a, me - 1, d)); return dt.getUTCFullYear() === a && dt.getUTCMonth() === me - 1 && dt.getUTCDate() === d ? dt.toISOString().slice(0, 10) : null; };
 if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(s))) return iso(m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]), Number(m[2]), Number(m[1]));
 if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
 if ((m = /^(\d{1,2})\/(\d{4})$/.exec(s))) { const a = Number(m[2]), me = Number(m[1]); return me >= 1 && me <= 12 ? iso(a, me, new Date(Date.UTC(a, me, 0)).getUTCDate()) : null; }
 return null;
}

/** Descobre as colunas pelo cabeçalho. Devolve índices ou lança erro claro. */
export function colunasRomaneio(cabecalho){
 const h = cabecalho.map(norm), achar = nomes => h.findIndex(x => nomes.includes(x));
 const produtos = h.map((x, i) => x === 'produto' ? i : -1).filter(i => i >= 0);
 const c = {
  romaneio: achar(['romaneio', 'romaneios', 'n romaneio', 'numero romaneio']),
  quantidade: achar(['qntd', 'qtd', 'qtde', 'quantidade', 'quant', 'qnt']),
  validade: achar(['validade', 'vencimento', 'venc']),
  filial: achar(['filial', 'loja']),
  codigo: achar(['codigo', 'cod', 'cod interno', 'codigo interno', 'cod produto', 'codigo produto']),
  descricao: achar(['descricao', 'descricao produto', 'descr', 'nome', 'produto descricao'])
 };
 if (c.codigo < 0 && produtos.length) c.codigo = produtos[0];
 if (c.descricao < 0) c.descricao = produtos.find(i => i !== c.codigo) ?? -1;
 if (c.romaneio < 0) throw new Error('A planilha não tem a coluna: Romaneio.');
 // V152: sem Código e sem Quantidade = só a lista de romaneios (ex.: "Romaneios A fazer.ods": Registro | Movimento | Romaneio | Origem | Destino…).
 c.soLista = c.codigo < 0 && c.quantidade < 0;
 const faltam = c.soLista ? [] : [['codigo', 'Código (cód. interno)'], ['quantidade', 'Quantidade']].filter(([k]) => c[k] < 0).map(([, n]) => n);
 if (faltam.length) throw new Error(`A planilha não tem a(s) coluna(s): ${faltam.join(', ')}.`);
 return c;
}

/** V152: só a lista de números de romaneio (sem produtos). Repetidos viram um só. */
function montarListaRomaneios(linhas, topo, col){
 const vistos = new Set(), avisos = [];
 for (let i = topo + 1; i < linhas.length; i++) {
  const r = linhas[i] || [];
  if (!r.some(x => String(x ?? '').trim() !== '')) continue;
  const rom = digitos(r[col.romaneio]);
  if (!rom) { avisos.push(`Linha ${i + 1}: sem número de romaneio; ignorada.`); continue; }
  vistos.add(rom);
 }
 if (!vistos.size) throw new Error('Nenhum número de romaneio foi encontrado na planilha.');
 if (vistos.size > LIMITE_ROMANEIOS) throw new Error(`Mais de ${LIMITE_ROMANEIOS} romaneios no arquivo. Divida a planilha.`);
 return { romaneios: [...vistos].map(romaneio => ({ romaneio, filial: null, itens: [] })), avisos, produtos: 0, temValidade: false, soLista: true };
}

/** Linhas (arrays) → romaneios agrupados. Produto repetido no mesmo romaneio soma a quantidade.
 * V152: planilha só com a coluna Romaneio (sem produtos) → lista de romaneios sem itens. */
export function montarRomaneios(linhas){
 const topo = linhas.slice(0, 15).findIndex(r => r.some(x => norm(x) === 'romaneio' || norm(x) === 'romaneios'));
 if (topo < 0) throw new Error('Não achei o cabeçalho com a coluna "Romaneio" nas primeiras linhas da planilha.');
 const col = colunasRomaneio(linhas[topo]);
 if (col.soLista) return montarListaRomaneios(linhas, topo, col);
 const mapa = new Map(), avisos = []; let atual = null, filialAtual = null, lidas = 0;
 for (let i = topo + 1; i < linhas.length; i++) {
  const r = linhas[i] || [];
  if (!r.some(x => String(x ?? '').trim() !== '')) continue;
  const n = i + 1, rom = digitos(r[col.romaneio]);
  if (rom) { atual = rom; if (col.filial >= 0) filialAtual = digitos(r[col.filial]) || filialAtual; }
  const codigo = digitos(r[col.codigo]);
  if (!codigo) { avisos.push(`Linha ${n}: sem código interno numérico; ignorada.`); continue; }
  if (!atual) { avisos.push(`Linha ${n}: produto ${codigo} sem romaneio acima; ignorada.`); continue; }
  const q = Number(String(r[col.quantidade] ?? '').replace(',', '.'));
  if (!Number.isInteger(q) || q < 1 || q > 999999) { avisos.push(`Linha ${n}: quantidade inválida (${r[col.quantidade] ?? 'vazia'}); ignorada.`); continue; }
  if (++lidas > LIMITE_LINHAS) throw new Error(`Planilha com mais de ${LIMITE_LINHAS} produtos. Divida o arquivo.`);
  const validade = col.validade >= 0 ? validadeImportada(r[col.validade]) : null;
  if (col.validade >= 0 && String(r[col.validade] ?? '').trim() && !validade) avisos.push(`Linha ${n}: validade "${r[col.validade]}" não reconhecida; importada sem validade.`);
  if (!mapa.has(atual)) mapa.set(atual, { romaneio: atual, filial: col.filial >= 0 ? filialAtual : null, itens: new Map() });
  const g = mapa.get(atual).itens, ja = g.get(codigo);
  if (ja) { ja.quantidade += q; if (!ja.validade && validade) ja.validade = validade; }
  else g.set(codigo, { codigo_interno: codigo, descricao: String(r[col.descricao] ?? '').trim().slice(0, 200), validade, quantidade: q });
 }
 const romaneios = [...mapa.values()].map(x => ({ ...x, itens: [...x.itens.values()] }));
 if (!romaneios.length) throw new Error('Nenhum produto com romaneio foi encontrado na planilha.');
 if (romaneios.length > LIMITE_ROMANEIOS) throw new Error(`Mais de ${LIMITE_ROMANEIOS} romaneios no arquivo. Divida a planilha.`);
 return { romaneios, avisos, produtos: lidas, temValidade: col.validade >= 0, soLista: false };
}

/** Arquivo escolhido no navegador (.xls ou .ods) → romaneios. */
export async function lerArquivoRomaneios(file){
 const nome = String(file?.name || '').toLowerCase();
 let linhas;
 if (nome.endsWith('.ods')) linhas = await lerODS(file);
 else if (nome.endsWith('.xls')) {
  const celulas = lerCelulasXls(await file.arrayBuffer());
  const max = Math.max(-1, ...celulas.keys());
  linhas = Array.from({ length: max + 1 }, (_, i) => { const r = celulas.get(i) || {}; const ncol = Math.max(-1, ...Object.keys(r).map(Number)); return Array.from({ length: ncol + 1 }, (_, c) => r[c] ?? ''); });
 } else throw new Error('Escolha um arquivo .xls ou .ods.');
 return { arquivo: String(file.name).slice(0, 120), ...montarRomaneios(linhas) };
}
