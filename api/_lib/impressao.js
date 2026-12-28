/* Estação de impressão (V186): o celular envia a folha de Retirada e a aba aberta no PC (com a impressora no cabo)
 * recebe e imprime. Nada aqui altera mapas, Queima, estoque ou saldo — é só uma fila de folhas por loja. */
import { bad, norm, db, rows, one, urlBase, secret } from './supabase.js';
import { audit } from './acesso.js';
import { randomUUID } from 'node:crypto';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const texto = (v, max = 60) => norm(v).replace(/\s+/g, ' ').slice(0, max);
const BUCKET = 'impressao';
const MAX_PDF = 3 * 1024 * 1024;   // 3 MB: em base64 cabe no limite de corpo da Vercel (~4,5 MB). NF-e e romaneio inverso cabem.

/** V188: chamada ao Storage do Supabase (upload, URL assinada, exclusão) com a chave do servidor. */
async function storage(method, caminhoApi, { body, contentType } = {}){
 if (!urlBase() || !secret()) throw bad('Storage não configurado no servidor.', 503);
 const headers = { apikey:secret(), Authorization:`Bearer ${secret()}` };
 if (contentType) headers['Content-Type'] = contentType;
 if (method === 'POST' && caminhoApi.startsWith('object/') && !caminhoApi.startsWith('object/sign/')) headers['x-upsert'] = 'true';
 let resp;
 try { resp = await fetch(`${urlBase()}/storage/v1/${caminhoApi}`, { method, headers, body, signal:AbortSignal.timeout(26000) }); }
 catch { throw bad('Não foi possível acessar o arquivo no Storage.', 502); }
 const txt = await resp.text();
 if (!resp.ok) throw bad(`Falha no arquivo (${resp.status}).`, resp.status >= 500 ? 502 : resp.status);
 try { return txt ? JSON.parse(txt) : null; } catch { return txt; }
}

/** V186: valida e normaliza a lista enviada (mesmas regras da tela Imprimir Retirada). Nunca confia no cliente. */
export function validarItensImpressao(tipo, itens){
 if (tipo !== 'romaneios' && tipo !== 'malotes') throw bad('Tipo de folha inválido.', 422);
 if (!Array.isArray(itens) || !itens.length) throw bad('Nada para imprimir.', 422);
 if (itens.length > 2000) throw bad('Lista grande demais (máx. 2000).', 422);
 if (tipo === 'romaneios') return itens.map(x => {
  const romaneio = texto(x?.romaneio, 15);
  if (!/^\d{1,15}$/.test(romaneio)) throw bad(`Romaneio inválido: ${romaneio || '(vazio)'}.`, 422);
  const destino = texto(x?.destino);
  if (!destino) throw bad(`Informe o destino do romaneio ${romaneio}.`, 422);
  const volumes = Number(x?.volumes);
  if (!Number.isInteger(volumes) || volumes < 1 || volumes > 9999) throw bad(`Volumes inválidos no romaneio ${romaneio}.`, 422);
  return { romaneio, destino, volumes };
 });
 return itens.map(x => {                                   // malotes
  const cor = texto(x?.cor, 30), lacre = texto(x?.lacre, 30), destino = texto(x?.destino);
  if (!cor || !lacre || !destino) throw bad('Malote precisa de cor, lacre e destino.', 422);
  return { cor, lacre, destino };
 });
}

export async function tratarImpressao(req, actor, pathname, body, query){
 if (!['admin', 'gerente'].includes(actor.perfil) || !actor.loja_id) throw bad('Estação de impressão: acesso do conferente ou do gerente da loja.', 403);
 const loja = actor.loja_id;
 const idDoCorpo = () => { const x = norm(body?.id); if (!UUID.test(x)) throw bad('Identificador inválido.', 422); return x; };

 if (pathname === '/impressao/enviar' && req.method === 'POST'){
  const tipo = norm(body?.tipo), itens = validarItensImpressao(tipo, body?.itens);
  const abertos = await rows('impressao_fila', { loja_id:`eq.${loja}`, situacao:'eq.pendente', select:'id' }, 60, 1);
  if ((abertos?.length || 0) >= 50) throw bad('A fila do PC está cheia (50). Imprima ou cancele as folhas pendentes antes de enviar mais.', 409);
  const r = await db('impressao_fila', { method:'POST', prefer:'return=representation',
   body:{ loja_id:loja, tipo, payload:{ itens }, situacao:'pendente', criado_por:actor.id } });
  await audit(actor, 'impressao_enviar', { tipo, itens:itens.length });
  return { sucesso:true, id:r?.[0]?.id || null, pendentes:(abertos?.length || 0) + 1 };
 }

 if (pathname === '/impressao/fila' && req.method === 'GET'){
  const [pendentes, recentes] = await Promise.all([
   rows('impressao_fila', { loja_id:`eq.${loja}`, situacao:'eq.pendente', order:'criado_em.asc', select:'id,tipo,payload,criado_em,criado_por' }, 60, 1),
   rows('impressao_fila', { loja_id:`eq.${loja}`, situacao:'eq.impresso', order:'concluido_em.desc', select:'id,tipo,payload,criado_em,concluido_em' }, 10, 1)
  ]);
  const autores = [...new Set((pendentes || []).map(x => x.criado_por).filter(x => UUID.test(String(x || ''))))];
  const nomes = autores.length ? await rows('usuarios', { id:`in.(${autores.join(',')})`, select:'id,nome' }, 60, 1).catch(() => []) : [];
  const nomeDe = new Map((nomes || []).map(u => [u.id, u.nome]));
  const resumo = j => ({ id:j.id, tipo:j.tipo, itens:(j.payload?.itens || []).length, nome:j.payload?.arquivo?.nome || null, criado_em:j.criado_em });
  return { sucesso:true,
   pendentes:(pendentes || []).map(j => ({ ...resumo(j), de:nomeDe.get(j.criado_por) || null, payload:j.payload })),
   recentes:(recentes || []).map(j => ({ ...resumo(j), concluido_em:j.concluido_em, payload:j.payload })) };
 }

 if (pathname === '/impressao/documento' && req.method === 'POST'){
  const nome = texto(body?.nome, 120);
  if (!/\.pdf$/i.test(nome)) throw bad('Envie um arquivo PDF.', 422);
  let buf;
  try { buf = Buffer.from(norm(body?.dados).replace(/^data:[^,]*,/, ''), 'base64'); } catch { throw bad('Arquivo inválido.', 422); }
  if (!buf.length) throw bad('Arquivo vazio.', 422);
  if (buf.length > MAX_PDF) throw bad('PDF grande demais (máx. 3 MB).', 413);
  if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') throw bad('O arquivo não é um PDF válido.', 422);
  const abertos = await rows('impressao_fila', { loja_id:`eq.${loja}`, situacao:'eq.pendente', select:'id' }, 60, 1);
  if ((abertos?.length || 0) >= 50) throw bad('A fila do PC está cheia (50). Imprima ou cancele as pendentes antes de enviar mais.', 409);
  const caminho = `${loja}/${randomUUID()}.pdf`;
  await storage('POST', `object/${BUCKET}/${caminho}`, { body:buf, contentType:'application/pdf' });
  const r = await db('impressao_fila', { method:'POST', prefer:'return=representation',
   body:{ loja_id:loja, tipo:'documento', payload:{ arquivo:{ nome, caminho, tamanho:buf.length } }, situacao:'pendente', criado_por:actor.id } });
  await audit(actor, 'impressao_documento', { nome, tamanho:buf.length });
  return { sucesso:true, id:r?.[0]?.id || null, pendentes:(abertos?.length || 0) + 1 };
 }

 if (pathname === '/impressao/arquivo' && req.method === 'GET'){
  const id = norm(query?.get?.('id'));
  if (!UUID.test(id)) throw bad('Identificador inválido.', 422);
  const r = await one('impressao_fila', { id:`eq.${id}`, loja_id:`eq.${loja}`, tipo:'eq.documento', select:'payload' });
  const caminho = r?.payload?.arquivo?.caminho;
  if (!caminho) throw bad('Documento não encontrado.', 404);
  const s = await storage('POST', `object/sign/${BUCKET}/${caminho}`, { body:JSON.stringify({ expiresIn:3600 }), contentType:'application/json' });
  const assinada = s?.signedURL || s?.signedUrl || '';
  const url = /^https?:/.test(assinada) ? assinada : `${urlBase()}/storage/v1${assinada.startsWith('/') ? assinada : '/' + assinada}`;
  return { sucesso:true, url, nome:r.payload?.arquivo?.nome || 'documento.pdf' };
 }

 if (pathname === '/impressao/concluir' && req.method === 'POST'){
  const id = idDoCorpo();
  const r = await db('impressao_fila', { method:'PATCH', prefer:'return=representation',
   params:{ id:`eq.${id}`, loja_id:`eq.${loja}`, situacao:'eq.pendente' },
   body:{ situacao:'impresso', concluido_em:new Date().toISOString(), concluido_por:actor.id } });
  if (!r?.length) throw bad('Folha não está mais pendente. Atualize a estação.', 409);
  return { sucesso:true };
 }

 if (pathname === '/impressao/cancelar' && req.method === 'POST'){
  const id = idDoCorpo();
  const r = await db('impressao_fila', { method:'PATCH', prefer:'return=representation',
   params:{ id:`eq.${id}`, loja_id:`eq.${loja}`, situacao:'eq.pendente' },
   body:{ situacao:'cancelado', concluido_em:new Date().toISOString(), concluido_por:actor.id } });
  const caminho = r?.[0]?.payload?.arquivo?.caminho;              // documento cancelado: apaga o PDF do Storage.
  if (caminho) await storage('DELETE', `object/${BUCKET}/${caminho}`).catch(() => {});
  return { sucesso:true };
 }

 throw bad('Rota de impressão não implementada.', 404);
}
