/* V170 — Contagem GLP-1.
 * O administrador da loja cadastra os produtos (glp1_itens). Todo dia o admin ou o gerente conta o físico; a tela
 * compara com o saldo do sistema (estoque_saldos, da planilha importada em Atualizar Estoque) e o botão Salvar grava a
 * contagem do dia (glp1_contagens) com o sistêmico daquele momento. Rotas em /romaneios/glp1/* (admin e gerente já passam pelo filtro de romaneios). */
import { bad, norm, db, rows } from './supabase.js';
import { hojeSaoPaulo, dataValida } from './regras.js';
import { audit } from './acesso.js';

const agora = () => new Date().toISOString();
const num = v => (v === null || v === undefined || v === '' ? null : Number(v));
const semSql = e => /glp1_/.test(String(e?.message || '')) ? bad('Rode a SQL 074 no Supabase para usar a Contagem GLP-1.', 409) : e;
const soAdmin = actor => { if (actor.perfil !== 'admin') throw bad('Só o administrador da loja altera a lista da Contagem GLP-1.', 403); };

async function itensDaLoja(loja){
 const base = { loja_id:`eq.${loja}`, ativo:'is.true' };
 // V181: ordena pela ordem manual (coluna "ordem", SQL 080). Enquanto a SQL não roda, segue por código.
 let itens;
 try { itens = await rows('glp1_itens', { ...base, select:'id,produto_id,ordem,criado_em,produtos(ean,codigo_interno,descricao)' }, 500, 2); }
 catch (e) { if (/ordem/i.test(String(e?.message)) || e?.upstreamCode === '42703' || e?.upstreamCode === 'PGRST204') itens = await rows('glp1_itens', { ...base, select:'id,produto_id,criado_em,produtos(ean,codigo_interno,descricao)' }, 500, 2); else throw e; }
 if (!itens.length) return [];
 const ids = itens.map(i => i.produto_id);
 const saldos = await db('estoque_saldos', { params:{ loja_id:`eq.${loja}`, produto_id:`in.(${ids.join(',')})`, select:'produto_id,quantidade,atualizado_em' } }) || [];
 const porProduto = new Map(saldos.map(s => [s.produto_id, s]));
 const ordemDe = i => i.ordem === null || i.ordem === undefined ? Infinity : Number(i.ordem);
 return itens.map(i => ({
  id:i.id, produto_id:i.produto_id, ordem:i.ordem ?? null, ean:i.produtos?.ean || '', codigo_interno:i.produtos?.codigo_interno || '', descricao:i.produtos?.descricao || '',
  sistemico:porProduto.has(i.produto_id) ? num(porProduto.get(i.produto_id).quantidade) : null,
  sistemico_em:porProduto.get(i.produto_id)?.atualizado_em || null
 })).sort((a, b) => ordemDe(a) - ordemDe(b) || (Number(a.codigo_interno) || Infinity) - (Number(b.codigo_interno) || Infinity) || a.descricao.localeCompare(b.descricao, 'pt-BR'));
}

// V178: estoque importado em cada dia, só dos produtos da contagem (SQL 079). Falha aqui não desfaz a importação do saldo.
export async function guardarEstoqueGlp1(loja, saldos){
 try {
  const itens = new Set((await rows('glp1_itens', { loja_id:`eq.${loja}`, select:'produto_id' }, 500, 4)).map(i => i.produto_id));
  const body = saldos.filter(s => itens.has(s.produto_id)).map(s => ({ loja_id:loja, data:hojeSaoPaulo(), produto_id:s.produto_id, quantidade:s.quantidade, atualizado_em:s.atualizado_em }));
  if (body.length) await db('glp1_saldos_dia', { method:'POST', params:{ on_conflict:'loja_id,data,produto_id' }, prefer:'resolution=merge-duplicates,return=minimal', body });
 } catch (e) { console.warn('Estoque do dia da Contagem GLP-1 não foi guardado:', e?.message); }
}
/* Situação da contagem salva × o estoque importado naquele dia. "novas" são as linhas em que o estoque do dia mudou. */
async function compararComEstoque(loja, data, contagens){
 let saldos = [];
 if (contagens.length){
  try { saldos = await rows('glp1_saldos_dia', { loja_id:`eq.${loja}`, data:`eq.${data}`, select:'produto_id,quantidade,atualizado_em' }, 500, 4); }
  catch (e) { if (/PGRST205|42P01/.test(String(e?.message)) || /glp1_saldos_dia/.test(String(e?.message))) throw bad('Rode a SQL 079 no Supabase para atualizar a contagem com o estoque do dia.', 409); throw e; }
 }
 const doDia = new Map(saldos.map(s => [s.produto_id, s])), novas = [];
 for (const c of contagens){
  const s = doDia.get(c.produto_id);
  if (!s || c.sistemico_em && Date.parse(c.sistemico_em) === Date.parse(s.atualizado_em)) continue;
  const sistemico = num(s.quantidade);
  novas.push({ ...c, sistemico, sistemico_em:s.atualizado_em, diferenca:Math.round((Number(c.fisico) - sistemico) * 1000) / 1000 });
 }
 return { em:saldos.map(s => s.atualizado_em).sort().pop() || null, novas, sem_estoque:contagens.filter(c => !doDia.has(c.produto_id)).length };
}

export async function glp1Usuario(req, actor, pathname, body, query){
 const loja = actor.loja_id;
 const qv = k => query?.get?.(k) ?? query?.[k];
 try {
  if (pathname === '/romaneios/glp1' && req.method === 'GET'){
   const hoje = hojeSaoPaulo();
   const data = norm(qv('data')) || hoje;
   if (!dataValida(data) || data > hoje) throw bad('Data inválida.', 422);
   const [itens, contagens, dias] = await Promise.all([
    itensDaLoja(loja),
    rows('glp1_contagens', { loja_id:`eq.${loja}`, data:`eq.${data}`, select:'produto_id,sistemico,sistemico_em,fisico,diferenca,salvo_em,usuarios(nome)' }, 500, 2),
    db('glp1_contagens', { params:{ loja_id:`eq.${loja}`, select:'data,diferenca', order:'data.desc', limit:'3000' } })
   ]);
   const est = await compararComEstoque(loja, data, contagens).catch(e => { console.warn('Estoque do dia indisponível:', e?.message); return null; });
   const resumo = new Map();
   for (const c of dias || []){
    const r = resumo.get(c.data) || { data:c.data, itens:0, divergentes:0 };
    r.itens++; if (Number(c.diferenca) !== 0) r.divergentes++; resumo.set(c.data, r);
   }
   return { sucesso:true, data, hoje, estoque:est && { em:est.em, pendentes:est.novas.length, sem_estoque:est.sem_estoque }, itens, contagens:contagens.map(c => ({ ...c, usuario:c.usuarios?.nome || '' })),
    dias:[...resumo.values()].slice(0, 60), pode_editar:actor.perfil === 'admin' };
  }

  if (pathname === '/romaneios/glp1/buscar' && req.method === 'GET'){
   soAdmin(actor);
   const raw = norm(qv('q'));
   if (!raw) throw bad('Digite um código, EAN ou nome.', 422);
   // V170: vários códigos/EANs de uma vez (separados por vírgula, espaço ou ponto-e-vírgula), ou um nome.
   const tokens = raw.split(/[\s,;]+/).filter(Boolean);
   const codigos = [...new Set(tokens.filter(t => /^\d{1,7}$/.test(t)))];
   const eans = [...new Set(tokens.filter(t => /^\d{8,14}$/.test(t)))];
   let achados;
   if (codigos.length || eans.length){
    const ors = [];
    if (codigos.length) ors.push(`codigo_interno.in.(${codigos.join(',')})`);
    if (eans.length) ors.push(`ean.in.(${eans.join(',')})`);
    achados = await db('produtos', { params:{ or:`(${ors.join(',')})`, select:'id,ean,codigo_interno,descricao', limit:'400' } }) || [];
   } else {
    if (raw.length < 3) throw bad('Digite pelo menos 3 letras.', 422);
    achados = await db('produtos', { params:{ descricao:`ilike.*${raw.replace(/[*,()]/g, ' ')}*`, select:'id,ean,codigo_interno,descricao', order:'descricao.asc', limit:'60' } }) || [];
   }
   achados.sort((a, b) => (Number(a.codigo_interno) || Infinity) - (Number(b.codigo_interno) || Infinity));
   const achouCod = new Set(achados.map(p => String(p.codigo_interno)));
   const faltando = codigos.filter(c => !achouCod.has(c));   // códigos digitados que não existem no catálogo
   return { sucesso:true, produtos:achados, faltando };
  }

  if (pathname === '/romaneios/glp1/itens' && req.method === 'POST'){
   soAdmin(actor);
   // V170: um produto (produto_id) ou vários de uma vez (produto_ids).
   const ids = [...new Set((Array.isArray(body.produto_ids) ? body.produto_ids : [body.produto_id]).map(norm).filter(id => /^[0-9a-f-]{36}$/i.test(id)))];
   if (!ids.length) throw bad('Produto inválido.', 422);
   if (ids.length > 300) throw bad('Inclua até 300 produtos por vez.', 422);
   const existem = await db('produtos', { params:{ id:`in.(${ids.join(',')})`, select:'id' } }) || [];
   if (existem.length !== ids.length) throw bad('Há produto(s) que não existem no catálogo.', 404);
   await db('glp1_itens', { method:'POST', params:{ on_conflict:'loja_id,produto_id' }, prefer:'resolution=merge-duplicates,return=minimal',
    body:ids.map(produto_id => ({ loja_id:loja, produto_id, ativo:true, criado_por:actor.id, criado_em:agora() })) });
   await audit(actor, 'glp1_item_incluir', { quantos:ids.length });
   return { sucesso:true, incluidos:ids.length };
  }

  if (pathname === '/romaneios/glp1/itens/remover' && req.method === 'POST'){
   soAdmin(actor);
   const id = norm(body.id);
   if (!/^[0-9a-f-]{36}$/i.test(id)) throw bad('Item inválido.', 422);
   await db('glp1_itens', { method:'PATCH', params:{ id:`eq.${id}`, loja_id:`eq.${loja}` }, body:{ ativo:false }, prefer:'return=minimal' });
   await audit(actor, 'glp1_item_remover', { id });
   return { sucesso:true };
  }

  // V181: ordem manual dos itens (o administrador organiza como quer contar). Guarda a posição de cada produto.
  if (pathname === '/romaneios/glp1/itens/ordem' && req.method === 'POST'){
   soAdmin(actor);
   const ids = [...new Set((Array.isArray(body.produto_ids) ? body.produto_ids : []).map(norm).filter(id => /^[0-9a-f-]{36}$/i.test(id)))];
   if (!ids.length) throw bad('Envie a ordem dos itens.', 422);
   if (ids.length > 1000) throw bad('Lista muito grande.', 422);
   const atuais = new Set((await rows('glp1_itens', { loja_id:`eq.${loja}`, ativo:'is.true', select:'produto_id' }, 500, 2)).map(i => i.produto_id));
   const corpo = ids.filter(id => atuais.has(id)).map((produto_id, n) => ({ loja_id:loja, produto_id, ordem:n }));
   if (corpo.length) await db('glp1_itens', { method:'POST', params:{ on_conflict:'loja_id,produto_id' }, prefer:'resolution=merge-duplicates,return=minimal', body:corpo });
   await audit(actor, 'glp1_item_ordenar', { quantos:corpo.length });
   return { sucesso:true, ordenados:corpo.length };
  }

  // V178: a contagem já salva (de hoje ou de outro dia) passa a usar o estoque importado naquele dia. O físico não muda.
  if (pathname === '/romaneios/glp1/atualizar-estoque' && req.method === 'POST'){
   const hoje = hojeSaoPaulo(), data = norm(body.data) || hoje;
   if (!dataValida(data) || data > hoje) throw bad('Data inválida.', 422);
   const contagens = await rows('glp1_contagens', { loja_id:`eq.${loja}`, data:`eq.${data}`, select:'loja_id,data,produto_id,sistemico,sistemico_em,fisico,diferenca,usuario_id,salvo_em' }, 500, 2);
   if (!contagens.length) throw bad('Não há contagem salva neste dia.', 404);
   const est = await compararComEstoque(loja, data, contagens);
   if (est.novas.length){
    await db('glp1_contagens', { method:'POST', params:{ on_conflict:'loja_id,data,produto_id' }, prefer:'resolution=merge-duplicates,return=minimal', body:est.novas });
    await audit(actor, 'glp1_contagem_atualizar_estoque', { data, itens:est.novas.length, estoque_em:est.em });
   }
   return { sucesso:true, atualizados:est.novas.length, estoque_em:est.em, sem_estoque:est.sem_estoque };
  }

  if (pathname === '/romaneios/glp1/contagem' && req.method === 'POST'){
   const lista = Array.isArray(body.itens) ? body.itens : [];
   if (!lista.length || lista.length > 500) throw bad('Informe a contagem de pelo menos um item.', 422);
   const itens = await itensDaLoja(loja);
   const porProduto = new Map(itens.map(i => [i.produto_id, i]));
   const data = hojeSaoPaulo(), salvo = agora(), gravar = [];
   for (const l of lista){
    const it = porProduto.get(norm(l.produto_id));
    if (!it) throw bad('Há um item que não está na lista da Contagem GLP-1. Recarregue a tela.', 422);
    const fisico = Number(String(l.fisico ?? '').replace(',', '.'));
    if (String(l.fisico ?? '').trim() === '' || !Number.isFinite(fisico) || fisico < 0 || fisico > 1e6) throw bad(`Quantidade física inválida em ${it.descricao}.`, 422);
    gravar.push({ loja_id:loja, data, produto_id:it.produto_id, sistemico:it.sistemico, sistemico_em:it.sistemico_em, fisico,
     diferenca:it.sistemico === null ? null : Math.round((fisico - it.sistemico) * 1000) / 1000, usuario_id:actor.id, salvo_em:salvo });
   }
   await db('glp1_contagens', { method:'POST', params:{ on_conflict:'loja_id,data,produto_id' }, prefer:'resolution=merge-duplicates,return=minimal', body:gravar });
   const divergentes = gravar.filter(g => g.diferenca !== null && g.diferenca !== 0).length;
   await audit(actor, 'glp1_contagem_salvar', { data, itens:gravar.length, divergentes });
   return { sucesso:true, salvos:gravar.length, divergentes };
  }
 } catch (e) { throw semSql(e); }
 throw bad('Rota da Contagem GLP-1 não implementada.', 404);
}
