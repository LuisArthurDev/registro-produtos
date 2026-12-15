/* V170 — Contagem GLP-1.
 * O administrador da loja cadastra os produtos (glp1_itens). Todo dia o admin ou o gerente conta o físico; a tela
 * compara com o saldo do sistema (estoque_saldos, que o Conector manda do Procfit) e o botão Salvar grava a contagem
 * do dia (glp1_contagens) com o sistêmico daquele momento. "Atualizar saldo agora" pede ao Conector uma leitura nova
 * (estoque_pedidos). Rotas em /romaneios/glp1/* (admin e gerente já passam pelo filtro de romaneios). */
import { bad, norm, db, rows, one } from './supabase.js';
import { hojeSaoPaulo, dataValida } from './regras.js';
import { audit } from './acesso.js';

const agora = () => new Date().toISOString();
const num = v => (v === null || v === undefined || v === '' ? null : Number(v));
const semSql = e => /glp1_|estoque_pedidos/.test(String(e?.message || '')) ? bad('Rode a SQL 074 no Supabase para usar a Contagem GLP-1.', 409) : e;
const soAdmin = actor => { if (actor.perfil !== 'admin') throw bad('Só o administrador da loja altera a lista da Contagem GLP-1.', 403); };

async function itensDaLoja(loja){
 const itens = await rows('glp1_itens', { loja_id:`eq.${loja}`, ativo:'is.true', select:'id,produto_id,criado_em,produtos(ean,codigo_interno,descricao)' }, 500, 2);
 if (!itens.length) return [];
 const ids = itens.map(i => i.produto_id);
 const saldos = await db('estoque_saldos', { params:{ loja_id:`eq.${loja}`, produto_id:`in.(${ids.join(',')})`, select:'produto_id,quantidade,atualizado_em' } }) || [];
 const porProduto = new Map(saldos.map(s => [s.produto_id, s]));
 return itens.map(i => ({
  id:i.id, produto_id:i.produto_id, ean:i.produtos?.ean || '', codigo_interno:i.produtos?.codigo_interno || '', descricao:i.produtos?.descricao || '',
  sistemico:porProduto.has(i.produto_id) ? num(porProduto.get(i.produto_id).quantidade) : null,
  sistemico_em:porProduto.get(i.produto_id)?.atualizado_em || null
 })).sort((a, b) => (Number(a.codigo_interno) || Infinity) - (Number(b.codigo_interno) || Infinity) || a.descricao.localeCompare(b.descricao, 'pt-BR'));
}   // V170: ordem por código interno (a mesma em que o Conector lê as faixas: 92780 … 92783)

export async function glp1Usuario(req, actor, pathname, body, query){
 const loja = actor.loja_id;
 const qv = k => query?.get?.(k) ?? query?.[k];
 try {
  if (pathname === '/romaneios/glp1' && req.method === 'GET'){
   const hoje = hojeSaoPaulo();
   const data = norm(qv('data')) || hoje;
   if (!dataValida(data) || data > hoje) throw bad('Data inválida.', 422);
   const [itens, contagens, pedido, agente, dias] = await Promise.all([
    itensDaLoja(loja),
    rows('glp1_contagens', { loja_id:`eq.${loja}`, data:`eq.${data}`, select:'produto_id,sistemico,sistemico_em,fisico,diferenca,salvo_em,usuarios(nome)' }, 500, 2),
    one('estoque_pedidos', { loja_id:`eq.${loja}`, select:'pedido_em,atendido_em,mensagem' }),
    one('romaneio_agentes', { loja_id:`eq.${loja}`, select:'ultimo_contato,versao' }).catch(() => null),
    db('glp1_contagens', { params:{ loja_id:`eq.${loja}`, select:'data,diferenca', order:'data.desc', limit:'3000' } })
   ]);
   const resumo = new Map();
   for (const c of dias || []){
    const r = resumo.get(c.data) || { data:c.data, itens:0, divergentes:0 };
    r.itens++; if (Number(c.diferenca) !== 0) r.divergentes++; resumo.set(c.data, r);
   }
   const online = !!agente?.ultimo_contato && Date.now() - Date.parse(agente.ultimo_contato) < 90000;
   return { sucesso:true, data, hoje, itens, contagens:contagens.map(c => ({ ...c, usuario:c.usuarios?.nome || '' })),
    pedido:pedido || null, conector_online:online, dias:[...resumo.values()].slice(0, 60), pode_editar:actor.perfil === 'admin' };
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

  if (pathname === '/romaneios/glp1/atualizar' && req.method === 'POST'){
   const atual = await one('estoque_pedidos', { loja_id:`eq.${loja}`, select:'pedido_em,atendido_em' });
   if (atual?.pedido_em && !atual.atendido_em && Date.now() - Date.parse(atual.pedido_em) < 15 * 60000)
    return { sucesso:true, pedido:atual, aviso:'Já há um pedido aguardando o Conector.' };
   // V170: o Conector lê só os produtos da contagem. Manda os códigos internos; sem nenhum, lê o estoque todo.
   const itens = await rows('glp1_itens', { loja_id:`eq.${loja}`, ativo:'is.true', select:'produtos(codigo_interno)' }, 500, 2);
   const codigos = [...new Set(itens.map(i => i.produtos?.codigo_interno).filter(c => /^\d+$/.test(c || '')))];
   const pedido = { loja_id:loja, pedido_em:agora(), pedido_por:actor.id, atendido_em:null, mensagem:null, codigos:codigos.length ? codigos : null };
   await db('estoque_pedidos', { method:'POST', params:{ on_conflict:'loja_id' }, prefer:'resolution=merge-duplicates,return=minimal', body:pedido });
   await audit(actor, 'estoque_pedir_leitura', { origem:'glp1' });
   return { sucesso:true, pedido };
  }
 } catch (e) { throw semSql(e); }
 throw bad('Rota da Contagem GLP-1 não implementada.', 404);
}

/** Conector: há pedido de leitura do estoque? (GET) / leitura do pedido terminou (POST {mensagem}). */
export async function pedidoEstoqueAgente(req, loja, body){
 let p;
 try { p = await one('estoque_pedidos', { loja_id:`eq.${loja}`, select:'pedido_em,atendido_em,codigos' }); }
 catch (e) { if (/estoque_pedidos/.test(String(e?.message))) return { sucesso:true, pedido:false }; throw e; }
 if (req.method === 'GET') return { sucesso:true, pedido:!!(p?.pedido_em && !p.atendido_em), pedido_em:p?.pedido_em || null,
  codigos:(p?.pedido_em && !p.atendido_em && Array.isArray(p.codigos)) ? p.codigos : null };
 if (!p?.pedido_em || p.atendido_em) return { sucesso:true };
 const mensagem = norm(body?.mensagem).slice(0, 300) || null;
 await db('estoque_pedidos', { method:'PATCH', params:{ loja_id:`eq.${loja}`, atendido_em:'is.null' }, body:{ atendido_em:agora(), mensagem }, prefer:'return=minimal' });
 return { sucesso:true };
}
