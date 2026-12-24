/* Retiradas (V172): importar romaneios com a lista de produtos, bipar os itens e finalizar no próprio site.
 * Não depende de nenhum programa no PC: a comparação com a lista é feita aqui e o TXT sai da tela.
 * V185: ao finalizar, os itens com lote e validade abatem a quantidade do mapa de validade
 * (casando por EAN + lote + validade); linha que zera sai do mapa como retirada. É a única baixa de mapa
 * feita aqui, uma vez por conferência (mapa_baixado_em). Nada mais daqui altera Queima, estoque ou saldo. */
import { bad, norm, db, rows, one } from './supabase.js';
import { eanValido, dataValida } from './regras.js';
import { audit } from './acesso.js';
import { glp1Usuario } from './glp1.js';   // V170

/* Conferência aberta. As novas usam sempre "fila": é a única situação aberta que o banco deixa repetir na mesma loja
 * (índice uq_romaneio_conferencia_ativa, SQL 048), então várias pessoas conferem ao mesmo tempo sem SQL nova.
 * As outras são de conferências começadas antes da V172, que continuam podendo ser terminadas. */
export const ABERTA = 'fila';
const ABERTAS = [ABERTA,'abrindo','aberta','finalizando','erro'];
const FEITAS = ['finalizada','divergencia'];
const ITEM_FORA = ['cancelado','apagar','apagado'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ITEM_TENTATIVAS = 10;

const id = (v, nome='Identificador') => { const x = norm(v); if (!UUID.test(x)) throw bad(`${nome} inválido.`, 422); return x; };
const agora = () => new Date().toISOString();
const temLista = c => Array.isArray(c?.importado) && c.importado.length > 0;

/** EAN (8 a 14 números) ou código interno digitado (até 7 números). */
export function lerCodigo(codigo){
 const c = norm(codigo);
 if (eanValido(c)) return { codigo:c, interno:false };
 if (/^\d{1,7}$/.test(c) && Number(c) > 0) return { codigo:c, interno:true };
 throw bad('Código inválido: bipe o EAN (8 a 14 números) ou digite o código interno (até 7 números).', 422);
}

/** Código interno comparável: só dígitos, sem zeros à esquerda ("00078724" = "78724"). */
export function codigoInterno(v){
 const s = norm(v).replace(/\.0+$/, '');
 return /^\d{1,20}$/.test(s) ? s.replace(/^0+(?=\d)/, '') : '';
}
/** O cadastro pode guardar o código com zeros à esquerda ("078724"); a lista importada guarda sem ("78724"). */
const comZeros = c => [c, ...Array.from({ length:Math.max(0, 8 - c.length) }, (_, n) => c.padStart(c.length + n + 1, '0'))];

async function conferencia(loja, conferenciaId){
 const c = await one('romaneio_conferencias', { id:`eq.${id(conferenciaId,'Conferência')}`, loja_id:`eq.${loja}` });
 if (!c) throw bad('Conferência não encontrada nesta loja.', 404);
 return c;
}
async function mudar(loja, conferenciaId, de, para){
 const r = await db('romaneio_conferencias', { method:'PATCH', params:{ id:`eq.${conferenciaId}`, loja_id:`eq.${loja}`, situacao:`in.(${de.join(',')})` },
  body:{ ...para, atualizado_em:agora() }, prefer:'return=representation' });
 if (!r?.length) throw bad('A conferência mudou de situação. Atualize a tela.', 409);
 return r[0];
}
/** Itens bipados que valem (os retirados não aparecem). */
async function itensDe(conferenciaId){
 return rows('romaneio_itens', { conferencia_id:`eq.${conferenciaId}`, situacao:`not.in.(${ITEM_FORA.join(',')})`, order:'seq.asc',
  select:'id,seq,modo,codigo,quantidade,lote,validade,codigo_interno,descricao,criado_em' }, 1000, 5);
}
async function jaAberta(loja, romaneio, exceto){
 const r = await one('romaneio_conferencias', { loja_id:`eq.${loja}`, romaneio:`eq.${romaneio}`, situacao:`in.(${ABERTAS.join(',')})`,
  id:`neq.${exceto}`, select:'id' });
 if (r) throw bad(`O romaneio ${romaneio} já está em conferência.`, 409);
}

/** V114: completa a lista importada com o(s) EAN(s) do cadastro de produtos do site, pelo código interno. */
export async function comEans(importado){
 if (!Array.isArray(importado) || !importado.length) return importado || null;
 const codigos = [...new Set(importado.map(x => codigoInterno(x?.codigo_interno)).filter(Boolean))];
 const variantes = [...new Set(codigos.flatMap(comZeros))];
 const eans = new Map();
 for (let i = 0; i < variantes.length; i += 65){
  const achados = await rows('produtos', { codigo_interno:`in.(${variantes.slice(i, i + 65).join(',')})`, select:'ean,codigo_interno' }, 300, 5);
  for (const p of achados || []){
   const k = codigoInterno(p.codigo_interno), e = norm(p.ean);
   if (!k || !e) continue;
   if (!eans.has(k)) eans.set(k, []);
   if (!eans.get(k).includes(e)) eans.get(k).push(e);
  }
 }
 return importado.map(x => ({ ...x, eans:eans.get(codigoInterno(x?.codigo_interno)) || [] }));
}

/** V106: valida a lista de um romaneio importado. Produto repetido soma a quantidade. */
export function itensImportados(lista){
 if (!Array.isArray(lista) || !lista.length) throw bad('Romaneio sem produtos.', 422);
 if (lista.length > 2000) throw bad('Romaneio com produtos demais (máx. 2000).', 422);
 const m = new Map();
 for (const x of lista){
  const codigo = codigoInterno(x?.codigo_interno);
  if (!codigo) throw bad(`Código interno inválido: ${String(x?.codigo_interno ?? '').slice(0, 30)}.`, 422);
  const quantidade = Number(x?.quantidade);
  if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 999999) throw bad(`Quantidade inválida no produto ${codigo}.`, 422);
  const validade = norm(x?.validade) || null;
  if (validade && !dataValida(validade)) throw bad(`Validade inválida no produto ${codigo}.`, 422);
  const ja = m.get(codigo);
  if (ja){ ja.quantidade += quantidade; ja.validade = ja.validade || validade; }
  else m.set(codigo, { codigo_interno:codigo, descricao:norm(x?.descricao).slice(0, 200), validade, quantidade });
 }
 return [...m.values()];
}

async function importarRomaneios(actor, loja, body){
 const arquivo = norm(body?.arquivo).slice(0, 120) || null, lista = body?.romaneios;
 if (!Array.isArray(lista) || !lista.length) throw bad('Nenhum romaneio para importar.', 422);
 if (lista.length > 1000) throw bad('Mais de 1000 romaneios de uma vez. Divida a planilha.', 422);
 const ignorados = [], porNumero = new Map();
 for (const r of lista){
  const romaneio = codigoInterno(r?.romaneio);
  if (!romaneio) throw bad(`Número de romaneio inválido: ${String(r?.romaneio ?? '').slice(0, 30)}.`, 422);
  const filial = codigoInterno(r?.filial);
  if (filial && filial !== codigoInterno(loja)){ ignorados.push({ romaneio, motivo:`filial ${filial} (esta loja é ${loja})` }); continue; }
  // V172: só entra romaneio com a lista de produtos (sem ela a conferência ficaria vazia).
  if (!Array.isArray(r?.itens) || !r.itens.length){ ignorados.push({ romaneio, motivo:'sem produtos na planilha' }); continue; }
  const itens = itensImportados(r.itens), ant = porNumero.get(romaneio);
  porNumero.set(romaneio, ant ? itensImportados([...ant, ...itens]) : itens);
 }
 const numeros = [...porNumero.keys()], existentes = [];
 for (let i = 0; i < numeros.length; i += 150)
  existentes.push(...await rows('romaneio_conferencias', { loja_id:`eq.${loja}`, romaneio:`in.(${numeros.slice(i, i + 150).join(',')})`,
   limpo_em:'is.null', situacao:'neq.cancelada', select:'id,romaneio,situacao' }, 1000, 2));
 const quando = agora(), novos = [];
 let atualizados = 0;
 for (const [romaneio, itens] of porNumero){
  const ja = existentes.filter(x => x.romaneio === romaneio);
  const pendente = ja.find(x => x.situacao === 'pendente');
  if (pendente){
   await db('romaneio_conferencias', { method:'PATCH', params:{ id:`eq.${pendente.id}`, situacao:'eq.pendente' },
    body:{ importado:itens, importado_em:quando, importado_arquivo:arquivo, mensagem:null, atualizado_em:quando } });
   atualizados++; continue;
  }
  if (ja.length){ ignorados.push({ romaneio, motivo:ABERTAS.includes(ja[0].situacao) ? 'em conferência' : 'já finalizado (limpe a lista para importar de novo)' }); continue; }
  novos.push({ loja_id:loja, romaneio, volumes:1, situacao:'pendente', criado_por:actor.id, importado:itens, importado_em:quando, importado_arquivo:arquivo });
 }
 for (let i = 0; i < novos.length; i += 200)
  await db('romaneio_conferencias', { method:'POST', body:novos.slice(i, i + 200), prefer:'return=minimal' });
 await audit(actor, 'romaneio_importar', { arquivo, criados:novos.length, atualizados, ignorados:ignorados.length });
 return { sucesso:true, criados:novos.length, atualizados, ignorados };
}

/** V143: produto do cadastro (achados pelo EAN) que está na lista do romaneio: pelo código interno ou, se o cadastro
 * tiver o EAN num código diferente do da lista, pela descrição igual. Devolve o item da lista ou null. */
export function itemDaLista(achados, importado){
 const lista = new Map(importado.map(x => [codigoInterno(x.codigo_interno), x]));
 const porCodigo = achados.find(x => lista.has(codigoInterno(x.codigo_interno)));
 if (porCodigo) return lista.get(codigoInterno(porCodigo.codigo_interno));
 const chave = s => norm(s).toUpperCase().replace(/\s+/g, ' ');
 const descs = new Set(achados.map(x => chave(x.descricao)).filter(Boolean));
 return importado.find(x => descs.has(chave(x.descricao))) || null;
}

/** Produto de um EAN ou código interno: o que o cadastro sabe e o item correspondente na lista do romaneio. */
async function acharProduto(codigo, interno, importado){
 const lista = Array.isArray(importado) ? importado : [];
 const achados = interno
  ? await rows('produtos', { codigo_interno:`in.(${comZeros(codigoInterno(codigo)).join(',')})`, select:'codigo_interno,descricao' }, 20, 1)
  : await rows('produtos', { ean:`eq.${codigo}`, select:'codigo_interno,descricao' }, 20, 1);
 const daLista = interno ? lista.find(x => codigoInterno(x.codigo_interno) === codigoInterno(codigo)) || null : itemDaLista(achados, lista);
 const cad = achados[0] || null;
 return { cadastrado:!!cad, daLista, codigo_interno:daLista?.codigo_interno || cad?.codigo_interno || null,
  descricao:cad?.descricao || daLista?.descricao || null };
}

async function validarItem(c, body){
 const { codigo, interno } = lerCodigo(body.codigo);
 const quantidade = Number(body.quantidade);
 if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 999999) throw bad('Quantidade: informe um número inteiro de 1 a 999999.', 422);
 const lote = norm(body.lote) || null;
 if (lote && lote.length > 100) throw bad('Lote: até 100 caracteres.', 422);
 if (lote && /[\t\r\n"]/.test(lote)) throw bad('Lote não pode ter aspas, TAB ou quebra de linha.', 422);
 let validade = norm(body.validade) || null;
 if (validade && !dataValida(validade)) throw bad('Validade inválida.', 422);
 const p = await acharProduto(codigo, interno, c.importado);
 // Código digitado à mão: número errado não pode entrar como outro produto.
 if (interno && temLista(c) && !p.daLista) throw bad(`${p.descricao || 'Produto'} (cód. interno ${codigoInterno(codigo)}) não é do romaneio ${c.romaneio}. Nada foi lançado.`, 422);
 if (interno && !p.daLista && !p.cadastrado) throw bad(`Código interno ${codigoInterno(codigo)} não está no cadastro do site. Confira o número (ou bipe o EAN).`, 422);
 validade = validade || p.daLista?.validade || null;      // sem validade digitada: vale a da planilha
 return { codigo, quantidade, lote, validade, codigo_interno:p.codigo_interno, descricao:p.descricao };
}

async function gravarItem(loja, c, body, actor){
 if (!ABERTAS.includes(c.situacao)) throw bad('Esta conferência não recebe mais itens.', 409);
 const item = await validarItem(c, body);
 // V118: vários celulares bipando juntos disputam o próximo número (seq): tenta de novo com uma espera curta.
 for (let tentativa = 0; tentativa < ITEM_TENTATIVAS; tentativa++){
  const ultimo = await one('romaneio_itens', { conferencia_id:`eq.${c.id}`, select:'seq', order:'seq.desc' });
  try {
   const r = await db('romaneio_itens', { method:'POST', prefer:'return=representation', body:{
    conferencia_id:c.id, loja_id:loja, seq:(ultimo?.seq || 0) + 1, modo:'F2', ...item, situacao:'lancado', processado_em:agora(), criado_por:actor.id } });
   return { sucesso:true, item:r[0], semCadastro:!item.descricao };
  } catch (e) {
   if (e.status !== 409) throw e;
   await new Promise(ok => setTimeout(ok, 20 + Math.random() * (40 + tentativa * 40)));
  }
 }
 throw bad('Muitos itens chegaram ao mesmo tempo e este não foi gravado. Bipe de novo.', 409);
}

/** Lista do romaneio × itens bipados. Devolve só os produtos com diferença (falta, sobra ou fora da lista). */
export function diferencas(importado, itens){
 const m = new Map();
 for (const x of importado || []){
  const k = codigoInterno(x.codigo_interno), ja = m.get(k);
  if (ja) ja.qtde += Number(x.quantidade || 0);
  else m.set(k, { produto:k, descricao:x.descricao || '', qtde:Number(x.quantidade || 0), conf:0 });
 }
 for (const i of itens || []){
  const k = codigoInterno(i.codigo_interno) || `ean:${i.codigo}`;
  if (!m.has(k)) m.set(k, { produto:codigoInterno(i.codigo_interno) || i.codigo, descricao:i.descricao || '', qtde:0, conf:0 });
  m.get(k).conf += Number(i.quantidade || 0);
 }
 return [...m.values()].filter(x => x.qtde !== x.conf);
}

/** V185: EAN único de um item bipado, para casar com o mapa. Prioriza o EAN bipado; senão o único do cadastro.
 *  Sem EAN ou com código interno ambíguo (mais de um EAN no cadastro) devolve null: não abate, para não errar o lote. */
export function eanDoItemRetirada(item, eanPorInterno){
 const cod = norm(item?.codigo);
 if (eanValido(cod)) return cod;
 const set = eanPorInterno.get(codigoInterno(item?.codigo_interno));
 return set && set.size === 1 ? [...set][0] : null;
}

/** V185: soma a quantidade a abater por EAN + lote + validade, só dos itens que têm lote e validade. */
export function planejarBaixaMapa(itens, eanPorInterno){
 const pedido = new Map(), semEan = [];
 for (const i of itens || []){
  const lote = norm(i?.lote), validade = norm(i?.validade).slice(0, 10), qtd = Number(i?.quantidade) || 0;
  if (!lote || !validade || qtd <= 0) continue;
  const ean = eanDoItemRetirada(i, eanPorInterno);
  if (!ean){ semEan.push({ codigo_interno:codigoInterno(i?.codigo_interno), lote, validade, quantidade:qtd }); continue; }
  const chave = `${ean}\t${lote.toUpperCase()}\t${validade}`, ja = pedido.get(chave);
  if (ja) ja.quantidade += qtd; else pedido.set(chave, { ean, lote, validade, quantidade:qtd });
 }
 return { pedido:[...pedido.values()], semEan };
}

/** V185: distribui a baixa entre as linhas ativas do mapa (as de menor saldo primeiro). */
export function distribuirBaixaMapa(linhas, quantidade){
 const ordenadas = [...linhas].sort((a, b) => (Number(a.quantidade) || 0) - (Number(b.quantidade) || 0) || String(a.id).localeCompare(String(b.id)));
 const updates = []; let resta = quantidade, unidades = 0;
 for (const l of ordenadas){
  if (resta <= 0) break;
  const atual = Number(l.quantidade) || 0;
  if (atual <= 0) continue;
  const tira = Math.min(atual, resta); resta -= tira; unidades += tira;
  const novo = atual - tira;
  updates.push({ id:l.id, quantidade:novo, remover:novo <= 0 });
 }
 return { updates, unidades, resta };
}

/** V185: abate do mapa de validade os itens retirados, uma única vez por conferência. */
async function baixarMapaRetirada(loja, c, itens, actor){
 if (c?.mapa_baixado_em) return { jaFeito:true, retirados:0, abatidos:0, unidades:0 };
 const comLoteValidade = (itens || []).filter(i => norm(i.lote) && norm(i.validade) && (Number(i.quantidade) || 0) > 0);
 const internos = [...new Set(comLoteValidade.map(i => codigoInterno(i.codigo_interno)).filter(Boolean))];
 const variantes = [...new Set(internos.flatMap(comZeros))];
 const eanPorInterno = new Map();
 for (let i = 0; i < variantes.length; i += 65){
  const achados = await rows('produtos', { codigo_interno:`in.(${variantes.slice(i, i + 65).join(',')})`, select:'ean,codigo_interno' }, 300, 5);
  for (const p of achados || []){
   const k = codigoInterno(p.codigo_interno), e = norm(p.ean);
   if (!k || !eanValido(e)) continue;
   if (!eanPorInterno.has(k)) eanPorInterno.set(k, new Set());
   eanPorInterno.get(k).add(e);
  }
 }
 const { pedido } = planejarBaixaMapa(comLoteValidade, eanPorInterno);
 const quando = agora();
 let abatidos = 0, retirados = 0, unidades = 0;
 for (const p of pedido){
  const ativas = await rows('mapa_lancamentos', { loja_id:`eq.${loja}`, ean:`eq.${p.ean}`, validade:`eq.${p.validade}`,
   excluido_em:'is.null', select:'id,lote,quantidade' }, 200, 3);
  const doLote = (ativas || []).filter(l => norm(l.lote).toUpperCase() === p.lote.toUpperCase() && (Number(l.quantidade) || 0) > 0);
  if (!doLote.length) continue;
  const { updates, unidades:u } = distribuirBaixaMapa(doLote, p.quantidade);
  unidades += u;
  for (const up of updates){
   const base = { method:'PATCH', prefer:'return=minimal', params:{ id:`eq.${up.id}`, loja_id:`eq.${loja}`, excluido_em:'is.null' } };
   if (up.remover){
    await db('mapa_lancamentos', { ...base, body:{ quantidade:0, excluido_em:quando, excluido_por:actor.id,
     retirada_loja_em:quando, retirada_loja_por:actor.id, motivo_exclusao:'retirada_romaneio', atualizado_em:quando } });
    retirados++;
   } else {
    await db('mapa_lancamentos', { ...base, body:{ quantidade:up.quantidade, atualizado_em:quando } });
   }
   abatidos++;
  }
 }
 await db('romaneio_conferencias', { method:'PATCH', params:{ id:`eq.${c.id}`, loja_id:`eq.${loja}` }, body:{ mapa_baixado_em:quando }, prefer:'return=minimal' });
 if (abatidos) await audit(actor, 'romaneio_baixar_mapa', { romaneio:c.romaneio, abatidos, retirados, unidades });
 return { retirados, abatidos, unidades };
}

export async function romaneiosUsuario(req, actor, pathname, body, query){
 if (!['admin','gerente'].includes(actor.perfil) || !actor.loja_id) throw bad('Retiradas: acesso do conferente ou do gerente da loja.', 403);   // V166: gerente também
 const loja = actor.loja_id, qv = k => query?.get?.(k) ?? query?.[k];
 // V170: Contagem GLP-1.
 if (pathname === '/romaneios/glp1' || pathname.startsWith('/romaneios/glp1/')) return glp1Usuario(req, actor, pathname, body, query);

 if (pathname === '/romaneios' && req.method === 'GET'){
  const lista = await rows('romaneio_conferencias', { loja_id:`eq.${loja}`, limpo_em:'is.null', situacao:'neq.cancelada', order:'criado_em.desc',
   select:'id,romaneio,situacao,criado_em,criado_por,finalizado_em,importado,importado_em' }, 1000, 2);
  const abertas = lista.filter(c => ABERTAS.includes(c.situacao)).reverse(), feitas = lista.filter(c => FEITAS.includes(c.situacao));
  const autores = [...new Set(abertas.map(c => c.criado_por).filter(x => UUID.test(String(x || ''))))];
  const [andamento, contagem, nomes] = await Promise.all([
   Promise.all(abertas.map(async c => ({ ...c, importado:await comEans(c.importado), itens:await itensDe(c.id) }))),
   (async () => {
    const soma = {};
    for (let i = 0; i < feitas.length; i += 150)
     for (const x of await rows('romaneio_itens', { conferencia_id:`in.(${feitas.slice(i, i + 150).map(c => c.id).join(',')})`,
      situacao:`not.in.(${ITEM_FORA.join(',')})`, select:'conferencia_id,quantidade' }, 1000, 10))
      soma[x.conferencia_id] = (soma[x.conferencia_id] || 0) + Number(x.quantidade || 0);
    return soma;
   })(),
   autores.length ? rows('usuarios', { id:`in.(${autores.join(',')})`, select:'id,nome' }, 50, 1).catch(() => []) : []
  ]);
  const nomeDe = new Map(nomes.map(u => [u.id, u.nome]));
  // V110: pendentes com produto com validade vêm primeiro (validade mais próxima no topo).
  const resumo = c => { const l = temLista(c) ? c.importado : [], v = l.map(x => x.validade).filter(Boolean).sort();
   return { importado_itens:l.length, importado_unidades:l.reduce((s, x) => s + Number(x.quantidade || 0), 0), com_validade:v.length, validade_mais_proxima:v[0] || null }; };
  return { sucesso:true,
   andamento:andamento.map(c => ({ ...c, criado_por_nome:nomeDe.get(c.criado_por) || null, minha:c.criado_por === actor.id })),
   pendentes:lista.filter(c => c.situacao === 'pendente').map(c => ({ id:c.id, romaneio:c.romaneio, importado_em:c.importado_em, ...resumo(c) }))
    .sort((a, b) => (a.validade_mais_proxima ? 0 : 1) - (b.validade_mais_proxima ? 0 : 1)
     || String(a.validade_mais_proxima || '').localeCompare(String(b.validade_mais_proxima || ''))),
   feitos:feitas.map(c => ({ id:c.id, romaneio:c.romaneio, situacao:c.situacao, criado_em:c.criado_em, finalizado_em:c.finalizado_em,
    unidades:contagem[c.id] || 0, ...resumo(c) })) };
 }

 // Descrição e validade da planilha enquanto a pessoa ainda está bipando.
 if (pathname === '/romaneios/produto' && req.method === 'GET'){
  const { codigo, interno } = lerCodigo(qv('codigo'));
  const c = await conferencia(loja, qv('conferencia_id')), p = await acharProduto(codigo, interno, c.importado);
  return { sucesso:true, codigo, cadastrado:p.cadastrado, descricao:p.descricao, codigo_interno:p.codigo_interno,
   na_lista:temLista(c) ? !!p.daLista : null, validade:p.daLista?.validade || null };
 }

 if (pathname === '/romaneios/importar' && req.method === 'POST') return importarRomaneios(actor, loja, body);

 if (pathname === '/romaneios/abrir' && req.method === 'POST'){
  const c = await conferencia(loja, body.conferencia_id);
  if (c.situacao !== 'pendente') throw bad('Este romaneio não está mais pendente. Atualize a tela.', 409);
  if (!temLista(c)) throw bad('Este romaneio está sem produtos. Importe a planilha que tem os produtos dele.', 409);
  await jaAberta(loja, c.romaneio, c.id);
  const r = await mudar(loja, c.id, ['pendente'], { situacao:ABERTA, mensagem:null, criado_em:agora(), criado_por:actor.id });
  await audit(actor, 'romaneio_iniciar', { romaneio:c.romaneio });
  return { sucesso:true, conferencia:r };
 }

 if (pathname === '/romaneios/itens' && req.method === 'GET'){         // V105: ver os itens de qualquer romaneio da loja
  const c = await conferencia(loja, qv('conferencia_id'));
  const [importado, itens] = await Promise.all([comEans(c.importado), itensDe(c.id)]);
  return { sucesso:true, conferencia:{ id:c.id, romaneio:c.romaneio, situacao:c.situacao, finalizado_em:c.finalizado_em || null, importado }, itens };
 }
 if (pathname === '/romaneios/itens' && req.method === 'POST') return gravarItem(loja, await conferencia(loja, body.conferencia_id), body, actor);
 if (pathname === '/romaneios/itens' && req.method === 'DELETE'){
  const itemId = id(body.id, 'Item');
  const it = await one('romaneio_itens', { id:`eq.${itemId}`, loja_id:`eq.${loja}`, select:'id,conferencia_id' });
  if (!it) throw bad('Item não encontrado nesta loja.', 404);
  const c = await conferencia(loja, it.conferencia_id);
  if (!ABERTAS.includes(c.situacao)) throw bad('Este romaneio já foi finalizado. Toque em Reabrir para corrigir.', 409);
  await db('romaneio_itens', { method:'PATCH', params:{ id:`eq.${itemId}`, loja_id:`eq.${loja}` }, body:{ situacao:'cancelado' }, prefer:'return=minimal' });
  return { sucesso:true };
 }

 if (pathname === '/romaneios/finalizar' && req.method === 'POST'){
  const c = await conferencia(loja, body.conferencia_id);
  if (!ABERTAS.includes(c.situacao)) throw bad('Este romaneio não está em conferência. Atualize a tela.', 409);
  const itens = await itensDe(c.id);
  if (!itens.length) throw bad('Bipe pelo menos um item antes de finalizar.', 422);
  const difs = temLista(c) ? diferencas(c.importado, itens) : [], quando = agora();
  const r = await mudar(loja, c.id, ABERTAS, { situacao:difs.length ? 'divergencia' : 'finalizada', esperado:difs.length ? difs : null,
   esperado_em:quando, finalizado_em:quando, mensagem:null });
  await audit(actor, 'romaneio_finalizar', { romaneio:c.romaneio, itens:itens.length, divergencias:difs.length });
  // V185: abate do mapa de validade os itens com lote e validade. Não falha o fim do romaneio se a baixa der erro.
  let mapa = null;
  try { mapa = await baixarMapaRetirada(loja, c, itens, actor); }
  catch (e) { mapa = { erro:String(e?.message || e).slice(0, 160) }; }
  return { sucesso:true, conferencia:{ id:r.id, romaneio:r.romaneio, situacao:r.situacao }, diferencas:difs, itens, mapa };
 }

 // Corrigir um romaneio finalizado (faltou bipar, lote errado): volta para a conferência com os itens dele.
 if (pathname === '/romaneios/reabrir' && req.method === 'POST'){
  const c = await conferencia(loja, body.conferencia_id);
  if (!FEITAS.includes(c.situacao)) throw bad('Só dá para reabrir um romaneio finalizado.', 409);
  await jaAberta(loja, c.romaneio, c.id);
  const r = await mudar(loja, c.id, FEITAS, { situacao:ABERTA, finalizado_em:null, finalizar_pedido_em:null, esperado:null, esperado_em:null, criado_por:actor.id });
  await audit(actor, 'romaneio_reabrir', { romaneio:c.romaneio });
  return { sucesso:true, conferencia:r };
 }

 if (pathname === '/romaneios/cancelar' && req.method === 'POST'){
  const c = await conferencia(loja, body.conferencia_id);
  if (c.situacao === 'pendente'){                 // V106: tirar um importado da lista de pendentes
   await mudar(loja, c.id, ['pendente'], { situacao:'cancelada', mensagem:'Pendente cancelado no site.' });
   await audit(actor, 'romaneio_cancelar_pendente', { romaneio:c.romaneio });
   return { sucesso:true };
  }
  if (!ABERTAS.includes(c.situacao)) throw bad('Esta conferência já terminou.', 409);
  // V115: volta para os pendentes com a lista importada e sem os itens bipados.
  await mudar(loja, c.id, ABERTAS, { situacao:'cancelada', mensagem:'Conferência cancelada no site.', limpo_em:agora() });
  try {
   await db('romaneio_conferencias', { method:'POST', prefer:'return=minimal', body:{ loja_id:loja, romaneio:c.romaneio, volumes:c.volumes || 1,
    situacao:'pendente', criado_por:actor.id, importado:c.importado || null, importado_em:c.importado_em || null, importado_arquivo:c.importado_arquivo || null } });
  } catch (e) { if (e.status !== 409) throw e; }   // 409: já há um pendente deste romaneio
  await audit(actor, 'romaneio_cancelar', { romaneio:c.romaneio });
  return { sucesso:true };
 }

 if (pathname === '/romaneios/limpar' && req.method === 'POST'){
  const pendentes = norm(body?.situacao) === 'pendente';
  const r = await db('romaneio_conferencias', { method:'PATCH', params:{ loja_id:`eq.${loja}`, situacao:pendentes ? 'eq.pendente' : `in.(${FEITAS.join(',')})`, limpo_em:'is.null' },
   body:{ limpo_em:agora() }, prefer:'return=representation' });
  await audit(actor, 'romaneio_limpar', { quantidade:r?.length || 0, situacao:pendentes ? 'pendente' : 'feitos' });
  return { sucesso:true, limpos:r?.length || 0 };
 }

 throw bad('Rota de romaneio não implementada.', 404);
}
