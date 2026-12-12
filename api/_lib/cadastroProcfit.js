/* V163 — Produto bipado que não está no cadastro do site → o programa do PC busca no Procfit e o site cadastra.
 * Fila: tabela produto_cadastro_procfit (SQL 071). O PC abre "Cadastro de Produtos (Completo)" (aba Funções →
 * "Produtos."), digita o EAN no campo "Registro..." e devolve Produto (código interno), Descrição, Seção e Grupo.
 * Antes da SQL 071 tudo aqui fica quieto (nunca atrapalha a bipagem). */
import { bad, norm, db, rows, one } from './supabase.js';
import { eanValido } from './regras.js';

export const CADASTRO_TENTATIVAS = 3;
export const CADASTRO_REPETIR_MS = 10 * 60000;          // erro → tenta de novo depois de 10 min (até 3 vezes)
const semTabela = e => [400, 404].includes(e?.status) || /produto_cadastro_procfit|PGRST20[45]|42P01/.test(String(e?.message || ''));
const agora = () => new Date().toISOString();
const codInterno = v => { const s = norm(v).replace(/\.0+$/, ''); return /^\d{1,20}$/.test(s) ? s.replace(/^0+(?=\d)/, '') : ''; };

/** Põe o EAN na fila (uma vez por loja). Nunca lança erro: a bipagem continua mesmo se a fila falhar. */
export async function pedirCadastroProcfit(loja, ean, origem){
 try {
  const e = norm(ean);
  if (!loja || !/^\d{8,14}$/.test(e) || !eanValido(e)) return false;
  await db('produto_cadastro_procfit', { method:'POST', params:{ on_conflict:'loja_id,ean' }, prefer:'resolution=ignore-duplicates,return=minimal',
   body:{ loja_id:loja, ean:e, situacao:'pendente', origem:norm(origem).slice(0, 40) || null } });
  return true;
 } catch { return false; }
}

/** Próximo EAN para o PC buscar no Procfit (ou null). */
export async function proximoCadastro(loja){
 try {
  const antes = new Date(Date.now() - CADASTRO_REPETIR_MS).toISOString();
  return await one('produto_cadastro_procfit', { loja_id:`eq.${loja}`,
   or:`(situacao.eq.pendente,and(situacao.eq.erro,tentativas.lt.${CADASTRO_TENTATIVAS},atualizado_em.lt.${antes}))`,
   order:'criado_em.asc', select:'id,ean' });
 } catch (e) { if (semTabela(e)) return null; throw e; }
}

/** Resposta do PC: {id, ean, produto:{codigo_interno, descricao, secao, grupo}} | {id, ean, nao_encontrado:true} | {id, ean, erro}. */
export async function respostaCadastro(loja, body){
 const id = norm(body?.id), ean = norm(body?.ean);
 if (!/^[0-9a-f-]{36}$/i.test(id) || !/^\d{8,14}$/.test(ean)) throw bad('Consulta de produto inválida.', 422);
 const fila = await one('produto_cadastro_procfit', { id:`eq.${id}`, loja_id:`eq.${loja}`, select:'id,ean,situacao,tentativas' });
 if (!fila || fila.ean !== ean) throw bad('Consulta de produto não encontrada.', 404);
 const marcar = corpo => db('produto_cadastro_procfit', { method:'PATCH', params:{ id:`eq.${id}`, loja_id:`eq.${loja}` },
  body:{ ...corpo, atualizado_em:agora() }, prefer:'return=minimal' });
 if (body?.erro){
  await marcar({ situacao:'erro', tentativas:(fila.tentativas || 0) + 1, mensagem:norm(body.erro).slice(0, 300) });
  return { sucesso:true, situacao:'erro' };
 }
 const p = body?.produto;
 if (body?.nao_encontrado || !p){
  await marcar({ situacao:'nao_encontrado', mensagem:'EAN não encontrado no Cadastro de Produtos do Procfit.' });
  return { sucesso:true, situacao:'nao_encontrado' };
 }
 const codigo = codInterno(p.codigo_interno), descricao = norm(p.descricao).slice(0, 200);
 const secao = norm(p.secao).slice(0, 120), grupo = norm(p.grupo).slice(0, 120);
 if (!codigo || codigo.length > 10 || !descricao) throw bad('O Procfit não devolveu o código interno e a descrição do produto.', 422);
 // Upsert pelo EAN (só estas colunas: Fórmula especial e outras ficam como estão).
 await db('produtos', { method:'POST', params:{ on_conflict:'ean' }, prefer:'resolution=merge-duplicates,return=minimal',
  body:{ ean, codigo_interno:codigo, descricao, secao, grupo, atualizado_em:agora() } });
 // Completa os itens já bipados com este EAN (sem código interno): o site mostra a descrição e o PC usa o código.
 let itens = 0;
 for (const tabela of ['romaneio_itens', 'transf_itens']){
  try {
   const r = await db(tabela, { method:'PATCH', params:{ codigo:`eq.${ean}`, codigo_interno:'is.null' }, body:{ codigo_interno:codigo, descricao }, prefer:'return=representation' });
   itens += r?.length || 0;
  } catch { /* uma tabela sem a coluna não impede o cadastro */ }
 }
 await marcar({ situacao:'cadastrado', codigo_interno:codigo, descricao, mensagem:null });
 return { sucesso:true, situacao:'cadastrado', codigo_interno:codigo, itens };
}

/** Lista para a tela (últimos 50 da loja). */
export async function listaCadastros(loja){
 try {
  return await rows('produto_cadastro_procfit', { loja_id:`eq.${loja}`, order:'atualizado_em.desc',
   select:'id,ean,situacao,tentativas,mensagem,origem,codigo_interno,descricao,criado_em,atualizado_em' }, 50, 1);
 } catch (e) { if (semTabela(e)) return []; throw e; }
}
