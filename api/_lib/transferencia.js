/* V139 — Conferência de Transferência (Procfit "Conferencia de Transferência na Loja"), SQL 063.
 * Usuário (Painel Conferente, perfil admin): informa o romaneio (e, se quiser, a aba especial), bipa os códigos
 * (EAN ou etiqueta L, 1 bipe = 1 unidade), pede o fim e marca a ocorrência aberta quando há divergência.
 * Programa do PC: acha o Recebimento no Follow Up, abre a conferência, espelha os itens (Divergências Romaneio),
 * lança cada código, lê as divergências, grava (Ctrl+G) e, com aba especial, lê Lote e Validade da F1-Coleta.
 * Nada aqui mexe na Conferência de Romaneio (Checkout). */
import { bad, norm, db, rows, one } from './supabase.js';
import { eanValido, dataValida } from './regras.js';
import { audit } from './acesso.js';
import { comEans, agenteDaLoja, estadoAgente, religarBloqueio } from './romaneios.js';
import { pedirCadastroProcfit } from './cadastroProcfit.js';   // V163   // ciclo de import ok: só é chamado em tempo de execução

export const T_ATIVAS = ['localizar','escolher','aberta','finalizando','erro','importar'];
export const ABAS_ESPECIAIS = ['Estoque','Termolabil','Psicotropicos','Antibioticos'];
export const T_FECHAR_MS = 30 * 60000;
const ETIQUETA_L = /^L\d{10}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id = (v, nome='Identificador') => { const x = norm(v); if (!UUID.test(x)) throw bad(`${nome} inválido.`, 422); return x; };
const agora = () => new Date().toISOString();
const SQL = 'Rode a SQL 063 no Supabase (Conferência de Transferência).';
/** Erro do Supabase por falta das tabelas (SQL 063 não rodada). Erros de regra (bad) não entram aqui. */
const semTabela = e => /transf_(conferencias|itens)/.test(String(e?.message || '')) && /schema cache|does not exist|relation|not find/i.test(String(e?.message || ''));

/** Código bipado: EAN (8 a 14 números), etiqueta L + 10 números ou (V140) código interno digitado (1 a 7 números),
 * usado quando o Procfit não acha o EAN (SQL 065). */
export function codigoTransf(v){
 const c = norm(v).toUpperCase();
 if (ETIQUETA_L.test(c)) return { codigo:c, etiqueta:true };
 if (eanValido(c)) return { codigo:c, etiqueta:false };
 if (/^\d{1,7}$/.test(c) && Number(c) > 0) return { codigo:c.replace(/^0+/, ''), etiqueta:false, interno:true };
 throw bad('Código inválido: bipe o EAN (8 a 14 números), digite o código interno (até 7 números) ou a etiqueta (L + 10 números).', 422);
}
/** Código interno comparável: só dígitos, sem zeros à esquerda. */
export const codInterno = v => { const s = norm(v).replace(/\.0+$/, ''); return /^\d{1,20}$/.test(s) ? s.replace(/^0+(?=\d)/, '') : ''; };

/** Linhas do "Divergências Romaneio" (copiadas pelo PC) → itens do romaneio. */
export function esperadoTransf(lista){
 if (!Array.isArray(lista) || lista.length > 3000) throw bad('Lista do Divergências Romaneio inválida.', 422);
 const linhas = lista.map(x => ({ produto:codInterno(x?.produto) || norm(x?.produto).slice(0, 30), descricao:norm(x?.descricao).slice(0, 200),
  qtde:Number(x?.qtde) || 0, conf:Number(x?.conf) || 0, div:Number.isFinite(Number(x?.div)) ? Number(x.div) : (Number(x?.conf) || 0) - (Number(x?.qtde) || 0) }))
  .filter(x => x.produto);
 // V141: o mesmo produto em mais de uma linha vira uma linha só (quantidades somadas): bipa-se o total.
 const m = new Map();
 for (const x of linhas){
  const ja = m.get(x.produto);
  if (ja){ ja.qtde += x.qtde; ja.conf += x.conf; ja.div += x.div; if (!ja.descricao) ja.descricao = x.descricao; }
  else m.set(x.produto, { ...x });
 }
 return [...m.values()];
}
/** Recebimentos achados no Follow Up (mais de um = a pessoa escolhe). */
function opcoesValidas(lista){
 if (!Array.isArray(lista) || !lista.length || lista.length > 20) throw bad('Lista de Recebimentos inválida.', 422);
 return lista.map(x => ({ recebimento:norm(x?.recebimento).replace(/\D/g, '').slice(0, 20), nf:norm(x?.nf).slice(0, 30),
  status:norm(x?.status).slice(0, 60), data:norm(x?.data).slice(0, 20), registro:norm(x?.registro).slice(0, 20) })).filter(x => x.recebimento);
}
/** "dd/mm/aaaa", "mm/aaaa" (F1-Coleta: último dia do mês) ou ISO → "aaaa-mm-dd"; inválida → null. */
export function dataIso(v){
 const s = norm(v); let m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
 const mes = s.match(/^(\d{2})\/(\d{4})$/);
 if (mes){
  const n = Number(mes[1]); if (n < 1 || n > 12) return null;
  const dia = new Date(Date.UTC(Number(mes[2]), n, 0)).getUTCDate();
  m = [s, String(dia), mes[1], mes[2]];
 }
 const iso = m ? `${m[3]}-${m[2]}-${m[1]}` : (s.match(/^\d{4}-\d{2}-\d{2}/) || [''])[0];
 return iso && dataValida(iso) ? iso : null;
}
/** Linhas da F1-Coleta (EAN, lote, validade) → lançamentos agrupados (mesmo EAN + lote + validade somam). */
export function agruparAba(lidos){
 const m = new Map(), ignorados = [];
 for (const x of Array.isArray(lidos) ? lidos.slice(0, 5000) : []){
  const ean = norm(x?.ean).replace(/\D/g, ''), lote = norm(x?.lote).toUpperCase().slice(0, 100), validade = dataIso(x?.validade);
  const qtd = Math.max(1, Math.round(Number(x?.quantidade) || 1));
  if (!eanValido(ean) || !lote || !validade){ ignorados.push({ ean, lote, validade:norm(x?.validade), motivo:!eanValido(ean) ? 'sem EAN' : !lote ? 'sem lote' : 'sem validade' }); continue; }
  const k = `${ean}|${lote}|${validade}`;
  const a = m.get(k) || { ean, lote, validade, quantidade:0, descricao:norm(x?.descricao).slice(0, 200) };
  a.quantidade += qtd; m.set(k, a);
 }
 return { grupos:[...m.values()], ignorados };
}

async function conf(loja, confId){
 const c = await one('transf_conferencias', { id:`eq.${id(confId,'Conferência')}`, loja_id:`eq.${loja}` });
 if (!c) throw bad('Conferência de transferência não encontrada nesta loja.', 404);
 return c;
}
async function mudar(loja, confId, de, para){
 const r = await db('transf_conferencias', { method:'PATCH', prefer:'return=representation',
  params:{ id:`eq.${confId}`, loja_id:`eq.${loja}`, situacao:`in.(${de.join(',')})` }, body:{ ...para, atualizado_em:agora() } });
 if (!r?.length) throw bad('A conferência mudou de situação. Atualize a tela.', 409);
 return r[0];
}
const COLS_ITEM = 'id,seq,codigo,codigo_interno,descricao,situacao,mensagem,criado_em,processado_em';
const COLS_ETQ = ',lote,validade,etiqueta_num,etiqueta,impressao,impressora';            // V165 (SQL 072)
const semEtq = e => /lote|validade|etiqueta|impress/.test(String(e?.message || '')) && /column|schema cache|does not exist/i.test(String(e?.message || ''));
const SQL072 = 'Rode a SQL 072 no Supabase (etiqueta de Lote e Validade).';
const itensDe = async confId => {
 try { return await rows('transf_itens', { conferencia_id:`eq.${confId}`, order:'seq.asc', select:COLS_ITEM + COLS_ETQ }, 3000, 5); }
 catch (e) { if (!semEtq(e)) throw e; return rows('transf_itens', { conferencia_id:`eq.${confId}`, order:'seq.asc', select:COLS_ITEM }, 3000, 5); }
};
/** V165: lote e validade (MM/AAAA) digitados no site para a etiqueta; sem os dois = item comum. */
export function loteValidade(lote, validade, hoje = new Date()){
 const l = norm(lote).toUpperCase(), v = norm(validade);
 if (!l && !v) return null;
 if (!/^[A-Z0-9][A-Z0-9./ -]{0,29}$/.test(l)) throw bad('Lote inválido: use letras, números, ponto, barra ou traço (até 30).', 422);
 const m = v.match(/^(0[1-9]|1[0-2])\/(\d{4})$/);
 if (!m) throw bad('Validade inválida: digite o mês e o ano (MM/AAAA).', 422);
 const ym = Number(m[2]) * 12 + Number(m[1]), atual = hoje.getFullYear() * 12 + hoje.getMonth() + 1;
 if (ym < atual) throw bad('Validade vencida: confira o mês e o ano.', 422);
 if (Number(m[2]) > hoje.getFullYear() + 15) throw bad('Validade muito distante: confira o ano.', 422);
 return { lote:l, validade:v };
}

/** V166: qual conferência a pessoa vê aberta. "nenhuma" = minimizou tudo (mostra Nova conferência); um id da lista =
 * a que ela abriu; sem escolha = a mais recente dela (as dos outros ficam minimizadas). */
export function escolherAtiva(recebendo, pedida, usuarioId){
 if (pedida === 'nenhuma') return null;
 if (pedida && UUID.test(String(pedida))){ const x = recebendo.find(c => c.id === pedida); if (x) return x; }
 const minhas = recebendo.filter(c => c.criado_por === usuarioId);
 return minhas.length ? minhas[minhas.length - 1] : null;
}
async function nomesDe(ids){
 const lista = [...new Set((ids || []).filter(x => UUID.test(String(x || ''))))];
 if (!lista.length) return new Map();
 const r = await rows('usuarios', { id:`in.(${lista.join(',')})`, select:'id,nome' }, 50, 1).catch(() => []);
 return new Map((r || []).map(u => [u.id, u.nome]));
}

// ------------------------------------------------------------------ usuário (site)
export async function transfUsuario(req, actor, pathname, body, query){
 const loja = actor.loja_id;
 try { return await rotaUsuario(req, actor, loja, pathname, body, query); }
 catch (e) { if (semTabela(e)) throw bad(SQL, 409); throw e; }
}

async function rotaUsuario(req, actor, loja, pathname, body, query){
 if (pathname === '/romaneios/transf' && req.method === 'GET'){
  const lista = await rows('transf_conferencias', { loja_id:`eq.${loja}`, limpo_em:'is.null', order:'criado_em.desc', select:'*' }, 200, 1);
  // V148: depois de Finalizar já se começa outro romaneio: "ativa" é a que recebe códigos; as que pediram a
  // finalização seguem em segundo plano (o PC faz uma de cada vez, a mais antiga primeiro).
  // V166: várias pessoas conferem ao mesmo tempo (opção A: fila). Cada uma vê a sua; as outras ficam minimizadas.
  // O PC lança no Procfit uma de cada vez, na ordem em que foram criadas; os bipes das outras esperam no site.
  const recebendo = lista.filter(c => T_ATIVAS.includes(c.situacao) && !c.finalizar_pedido_em).reverse();   // mais antiga primeiro
  const ativa = escolherAtiva(recebendo, query?.get?.('conferencia_id') ?? query?.conferencia_id, actor.id);
  const finalizando = lista.filter(c => T_ATIVAS.includes(c.situacao) && c.finalizar_pedido_em).reverse();
  // Mesmo estado do programa do PC da aba Romaneios: online, fila offline e pedido de login do Procfit.
  const [itens, ag, nomes] = await Promise.all([ativa ? itensDe(ativa.id) : [], agenteDaLoja(loja).catch(() => null),
   nomesDe(recebendo.map(c => c.criado_por))]);
  const agente = estadoAgente(ag);
  const fila = [...finalizando, ...recebendo].sort((a, b) => String(a.criado_em).localeCompare(String(b.criado_em)));
  const minimizadas = recebendo.filter(c => c.id !== ativa?.id).map(c => ({ id:c.id, romaneio:c.romaneio, situacao:c.situacao,
   criado_em:c.criado_em, criado_por:c.criado_por, criado_por_nome:nomes.get(c.criado_por) || null, minha:c.criado_por === actor.id,
   vez:fila.findIndex(x => x.id === c.id) + 1 }));
  // Ocorrências por abrir ficam no topo até alguém marcar "Ocorrência aberta".
  return { sucesso:true, agente, ativa:ativa ? { ...ativa, itens, vez:fila.findIndex(x => x.id === ativa.id) + 1,
   criado_por_nome:nomes.get(ativa.criado_por) || null } : null, minimizadas, abas:ABAS_ESPECIAIS, finalizando,
   ocorrencias:lista.filter(c => c.situacao === 'ocorrencia'),
   historico:lista.filter(c => !T_ATIVAS.includes(c.situacao)).slice(0, 60) };
 }
 if (pathname === '/romaneios/transf/itens' && req.method === 'GET'){
  const c = await conf(loja, query?.get?.('conferencia_id') ?? query?.conferencia_id);
  return { sucesso:true, conferencia:c, itens:await itensDe(c.id) };
 }
 if (pathname === '/romaneios/transf' && req.method === 'POST'){
  const romaneio = norm(body.romaneio).replace(/\D/g, '');
  if (!/^\d{1,20}$/.test(romaneio)) throw bad('Informe o número do romaneio (somente números).', 422);
  const aba = norm(body.aba_especial) || null;
  if (aba && !ABAS_ESPECIAIS.includes(aba)) throw bad('Aba especial inválida.', 422);
  const ativas = await rows('transf_conferencias', { loja_id:`eq.${loja}`, situacao:`in.(${T_ATIVAS.join(',')})`, select:'romaneio,finalizar_pedido_em' }, 50, 1);
  // V166: várias conferências ao mesmo tempo (uma fila no PC); o mesmo romaneio não entra duas vezes.
  const mesmo = ativas.find(x => String(x.romaneio) === romaneio);
  if (mesmo) throw bad(mesmo.finalizar_pedido_em ? `O romaneio ${romaneio} ainda está sendo finalizado. Espere terminar.`
   : `O romaneio ${romaneio} já está sendo conferido. Abra a conferência dele na lista de minimizadas.`, 409);
  let r;
  try { r = await db('transf_conferencias', { method:'POST', prefer:'return=representation',
   body:{ loja_id:loja, romaneio, aba_especial:aba, criado_por:actor.id, criado_em:agora() } }); }
  catch (e) {
   if (e.status === 409) throw bad(ativas.some(x => !x.finalizar_pedido_em) ? 'Para conferir mais de um romaneio ao mesmo tempo, rode a SQL 073 no Supabase.'
    : ativas.length ? 'Para começar outro romaneio enquanto o anterior finaliza, rode a SQL 070 no Supabase.'
    : 'Já há uma conferência de transferência em andamento nesta loja.', 409);
   throw e;
  }
  await audit(actor, 'transf_iniciar', { romaneio, aba_especial:aba }); await religarBloqueio(loja);
  return { sucesso:true, conferencia:r[0] };
 }
 if (pathname === '/romaneios/transf/escolher' && req.method === 'POST'){   // romaneio com mais de um Recebimento
  const c = await conf(loja, body.id);
  const receb = norm(body.recebimento).replace(/\D/g, '');
  if (c.situacao !== 'escolher') throw bad('Esta conferência não está esperando a escolha do Recebimento.', 409);
  if (!(c.recebimentos || []).some(x => x.recebimento === receb)) throw bad('Recebimento fora da lista do Follow Up.', 422);
  await mudar(loja, c.id, ['escolher'], { situacao:'localizar', recebimento:receb, mensagem:null });
  return { sucesso:true };
 }
 if (pathname === '/romaneios/transf/itens' && req.method === 'POST')
  {   // V168: conferência, produto e número (seq) buscados ao mesmo tempo
   const lv = loteValidade(body.lote, body.validade), confId = id(body.conferencia_id, 'Conferência');
   return gravarTransfItem(loja, conf(loja, confId), body.codigo, actor.id, lv, { confId });
  }
 if (pathname === '/romaneios/transf/impressao' && req.method === 'POST'){   // V165: confirmar a impressão da etiqueta
  const confirmar = body.confirmar === true;
  let r;
  try { r = await db('transf_itens', { method:'PATCH', prefer:'return=representation',
   params:{ id:`eq.${id(body.id,'Item')}`, loja_id:`eq.${loja}`, impressao:'eq.aguardando' },
   body:{ impressao:confirmar ? 'confirmada' : 'cancelada', impressao_em:agora() } }); }
  catch (e) { if (semEtq(e)) throw bad(SQL072, 409); throw e; }
  if (!r?.length) throw bad('Esta etiqueta não está esperando confirmação de impressão.', 409);
  await audit(actor, confirmar ? 'transf_etiqueta_imprimir' : 'transf_etiqueta_cancelar', { item:r[0].id, etiqueta:r[0].etiqueta_num || null });
  return { sucesso:true };
 }
 if (pathname === '/romaneios/transf/itens' && req.method === 'DELETE'){
  const r = await db('transf_itens', { method:'PATCH', prefer:'return=representation',
   params:{ id:`eq.${id(body.id,'Item')}`, loja_id:`eq.${loja}`, situacao:'in.(pendente,erro)' }, body:{ situacao:'cancelado', processado_em:agora() } });
  if (!r?.length) throw bad('Este código já foi lançado no Procfit e não pode ser retirado.', 409);
  return { sucesso:true };
 }
 return rotaUsuario2(req, actor, loja, pathname, body);
}

/** Produto do cadastro do site pelo código interno (com ou sem zeros à esquerda). */
async function produtoPorInterno(ci){
 const codigo = codInterno(ci); if (!codigo) return null;
 const variantes = [codigo, ...Array.from({ length:Math.max(0, 8 - codigo.length) }, (_, n) => codigo.padStart(codigo.length + n + 1, '0'))];
 return (await rows('produtos', { codigo_interno:`in.(${variantes.join(',')})`, select:'codigo_interno,descricao' }, 20, 1))[0] || null;
}

/** Um código bipado (celular ou, V144, leitor do PC pelo conector — criadoPor null) vira uma linha (1 unidade). */
// V168: promessa que nunca fica "rejeitada sem dono" (o Node derruba a função nesse caso); desembrulha com abrir().
const semSusto = p => Promise.resolve(p).then(v => ({ v }), e => ({ e }));
const abrir = async p => { const r = await p; if (r.e) throw r.e; return r.v; };
const ultimoSeqTransf = confId => one('transf_itens', { conferencia_id:`eq.${confId}`, select:'seq', order:'seq.desc' });

/** V168: `c` pode ser a conferência ou a promessa dela; com `confId` a busca do produto e do número (seq) começam
 * junto com a da conferência (antes eram 4 consultas ao banco, uma depois da outra, a cada bipe). */
export async function gravarTransfItem(loja, c, codigoBruto, criadoPor, lv = null, { confId = null } = {}){
  const cP = semSusto(c);
  const { codigo, etiqueta, interno } = codigoTransf(codigoBruto);
  const idConf = confId || c?.id;
  const produtoP = semSusto((async () => {
   if (interno) return produtoPorInterno(codigo);   // V140: código interno digitado
   if (etiqueta){
    // V164: a mesma etiqueta L já lançada nesta conferência: o PC já disse de qual produto ela é.
    const ja = await one('transf_itens', { conferencia_id:`eq.${idConf || (await abrir(cP)).id}`, codigo:`eq.${codigo}`, codigo_interno:'not.is.null',
     select:'codigo_interno,descricao', order:'seq.desc' });
    return ja ? { codigo_interno:ja.codigo_interno, descricao:ja.descricao } : null;
   }
   return (await rows('produtos', { ean:`eq.${codigo}`, select:'codigo_interno,descricao' }, 5, 1))[0] || null;
  })());
  const ultimoP = idConf ? semSusto(ultimoSeqTransf(idConf)) : null;
  c = await abrir(cP);
  if (!['localizar','escolher','aberta','erro'].includes(c.situacao) || c.finalizar_pedido_em)
   throw bad('Esta conferência não recebe mais códigos.', 409);
  if (lv && (etiqueta || interno)) throw bad('Lote e validade só valem para EAN (o PC faz a etiqueta pelo EAN).', 422);
  const produto = await abrir(produtoP);
  const ci = interno ? codigo : codInterno(produto?.codigo_interno);
  // V163: EAN sem cadastro no site → o PC busca no Cadastro de Produtos do Procfit e o site cadastra.
  if (!interno && !etiqueta && !produto) await pedirCadastroProcfit(loja, codigo, 'transferencia');
  for (let t = 0; t < 10; t++){
   const ultimo = t === 0 && ultimoP ? await abrir(ultimoP) : await ultimoSeqTransf(c.id);
   try {
    const r = await db('transf_itens', { method:'POST', prefer:'return=representation', body:{ conferencia_id:c.id, loja_id:loja,
     seq:(ultimo?.seq || 0) + 1, codigo, codigo_interno:ci || null, descricao:produto?.descricao || null, criado_por:criadoPor || null,
     ...(lv ? { lote:lv.lote, validade:lv.validade } : {}) } });
    const lista = Array.isArray(c.esperado) && c.esperado.length ? new Set(c.esperado.map(x => codInterno(x.produto))) : null;
    return { sucesso:true, item:r[0], etiqueta, com_etiqueta:!!lv, cadastrado:!!produto, na_lista:lista && ci ? lista.has(ci) : null };
   } catch (e) {
    if (semEtq(e)) throw bad(SQL072, 409);
    if (e.status !== 409) throw e;
    await new Promise(ok => setTimeout(ok, 20 + Math.random() * (40 + t * 40)));
   }
  }
  throw bad('Muitos códigos chegaram ao mesmo tempo e este não foi gravado. Bipe de novo.', 409);
}

async function rotaUsuario2(req, actor, loja, pathname, body){
 if (pathname === '/romaneios/transf/reenviar' && req.method === 'POST'){
  // V153: depois de pedir a finalização o código com erro fica de fora (não volta para a fila).
  const it = await one('transf_itens', { id:`eq.${id(body.id,'Item')}`, loja_id:`eq.${loja}`, select:'conferencia_id' });
  const cf = it && await one('transf_conferencias', { id:`eq.${it.conferencia_id}`, loja_id:`eq.${loja}`, select:'situacao,finalizar_pedido_em' });
  if (cf && (cf.finalizar_pedido_em || !['localizar','aberta','erro'].includes(cf.situacao)))
   throw bad('A finalização já foi pedida: este código ficou de fora. Se precisar, lance direto no Procfit.', 409);
  const r = await db('transf_itens', { method:'PATCH', prefer:'return=representation',
   params:{ id:`eq.${id(body.id,'Item')}`, loja_id:`eq.${loja}`, situacao:'eq.erro' }, body:{ situacao:'pendente', mensagem:null } });
  if (!r?.length) throw bad('O código não está com erro.', 409);
  return { sucesso:true };
 }
 if (pathname === '/romaneios/transf/finalizar' && req.method === 'POST'){
  const c = await conf(loja, body.id);
  // V151: ainda não aberta no Procfit (fila offline / PC ocupado): fica na fila marcada para gravar. O PC abre,
  // lança os códigos e grava sozinho; e já dá para começar outro romaneio.
  if (c.situacao === 'localizar') await mudar(loja, c.id, ['localizar'], { finalizar_pedido_em:agora(),
   mensagem:'Finalização pedida: na fila. O programa do PC abre no Procfit, lança os códigos e grava (Ctrl+G).' });
  else await mudar(loja, c.id, ['aberta'], { situacao:'finalizando', finalizar_pedido_em:agora(), mensagem:null });
  await audit(actor, 'transf_finalizar', { romaneio:c.romaneio, na_fila:c.situacao === 'localizar' }); await religarBloqueio(loja);
  return { sucesso:true, na_fila:c.situacao === 'localizar' };
 }
 if (pathname === '/romaneios/transf/retomar' && req.method === 'POST'){
  const c = await conf(loja, body.id);
  const volta = !c.procfit_conferencia ? 'localizar' : c.finalizar_pedido_em ? 'finalizando' : 'aberta';
  await mudar(loja, c.id, ['erro'], { situacao:volta, mensagem:null });
  return { sucesso:true, situacao:volta };
 }
 if (pathname === '/romaneios/transf/editar' && req.method === 'POST'){
  // V166: ocorrência por esquecer de bipar — o PC abre a conferência gravada pelo Registro, aperta o lápis e ela volta
  // a receber códigos como uma conferência nova; Finalizar lança, lê o Divergências e grava (Ctrl+G) de novo.
  const c = await conf(loja, body.id);
  if (c.situacao !== 'ocorrencia') throw bad('Só dá para editar uma conferência que está esperando ocorrência.', 409);
  if (!c.procfit_conferencia) throw bad('Esta conferência não tem número no Procfit: não dá para abrir pelo Registro.', 409);
  try {
   await mudar(loja, c.id, ['ocorrencia'], { situacao:'localizar', editar_em:agora(), reler_pedido_em:null, finalizar_pedido_em:null,
    mensagem:`Editando: o programa do PC abre a conferência ${c.procfit_conferencia} pelo Registro e aperta o lápis. Bipe o que faltou e toque em Finalizar.` });
  } catch (e) {
   const txt = String(e?.message || e?.detail || '');
   if (/editar_em/.test(txt)) throw bad('Rode a SQL 073 no Supabase para editar a conferência pelo site.', 409);
   if (e.status === 409 && !/mudou de situação/.test(txt)) throw bad(`O romaneio ${c.romaneio} já tem outra conferência em andamento.`, 409);
   throw e;
  }
  await audit(actor, 'transf_editar', { romaneio:c.romaneio, procfit_conferencia:c.procfit_conferencia });
  await religarBloqueio(loja);
  return { sucesso:true };
 }
 if (pathname === '/romaneios/transf/cancelar' && req.method === 'POST'){
  const c = await conf(loja, body.id);
  if (c.editar_em && T_ATIVAS.includes(c.situacao)){
   // V166: cancelar a edição volta para a ocorrência. Já aberta no Procfit: o PC aperta o X (a conferência fica como
   // estava gravada) e o que foi lançado nesta edição sai do site.
   const aberta = c.situacao !== 'localizar';
   await mudar(loja, c.id, T_ATIVAS, { situacao:'ocorrencia', editar_em:null, fechar_procfit:aberta, finalizar_pedido_em:null,
    mensagem:aberta ? 'Edição cancelada no site. O programa do PC vai apertar o X no Procfit (a conferência fica como estava gravada).' : 'Edição cancelada no site.' });
   await db('transf_itens', { method:'PATCH', params:{ conferencia_id:`eq.${c.id}`, situacao:'in.(pendente,erro)' }, body:{ situacao:'cancelado' } });
   await db('transf_itens', { method:'PATCH', params:{ conferencia_id:`eq.${c.id}`, situacao:'eq.lancado', processado_em:`gte.${c.editar_em}` },
    body:{ situacao:'cancelado', mensagem:'Lançado na edição cancelada (X no Procfit).' } });
   await audit(actor, 'transf_editar_cancelar', { romaneio:c.romaneio, procfit_conferencia:c.procfit_conferencia });
   await religarBloqueio(loja);
   return { sucesso:true };
  }
  // Já aberta no Procfit (tem número): o PC aperta o X e confirma (os dados não gravados são perdidos).
  const noProcfit = !!c.procfit_conferencia && !['ocorrencia','concluida','importar'].includes(c.situacao);   // importar: conferência antiga, já gravada
  await mudar(loja, c.id, T_ATIVAS, { situacao:'cancelada', fechar_procfit:noProcfit,
   mensagem:noProcfit ? 'Cancelada no site. O programa do PC vai apertar o X no Procfit.' : 'Cancelada no site.' });
  await db('transf_itens', { method:'PATCH', params:{ conferencia_id:`eq.${c.id}`, situacao:'in.(pendente,erro)' }, body:{ situacao:'cancelado' } });
  await audit(actor, 'transf_cancelar', { romaneio:c.romaneio, procfit_conferencia:c.procfit_conferencia || null }); await religarBloqueio(loja);
  return { sucesso:true };
 }
 if (pathname === '/romaneios/transf/ocorrencia' && req.method === 'POST'){
  const c = await conf(loja, body.id);
  // V145: o número da ocorrência é obrigatório.
  const numero = norm(body.numero).slice(0, 40);
  if (!numero) throw bad('Informe o número da ocorrência.', 422);
  try { await mudar(loja, c.id, ['ocorrencia'], { situacao:'concluida', ocorrencia_em:agora(), ocorrencia_por:actor.id, ocorrencia_numero:numero }); }
  catch (e) { if (/ocorrencia_numero/.test(String(e?.message || e?.detail || ''))) throw bad('Rode a SQL 067 (número da ocorrência) no Supabase.', 409); throw e; }
  await audit(actor, 'transf_ocorrencia_aberta', { romaneio:c.romaneio, numero });
  return { sucesso:true };
 }
 if (pathname === '/romaneios/transf/reler' && req.method === 'POST'){
  // V148: depois de corrigir à mão no Procfit, o PC lê de novo o Divergências Romaneio desta conferência.
  const c = await conf(loja, body.id);
  if (c.situacao !== 'ocorrencia') throw bad('Esta conferência não está esperando ocorrência.', 409);
  if (!c.procfit_conferencia) throw bad('Esta conferência não tem número no Procfit: não dá para abrir pelo Registro.', 409);
  // Com outra conferência em andamento, o PC lê assim que ela terminar (o pedido vale 30 min).
  try { await mudar(loja, c.id, ['ocorrencia'], { reler_pedido_em:agora(), mensagem:null }); }
  catch (e) { if (/reler_pedido_em/.test(String(e?.message || e?.detail || ''))) throw bad('Rode a SQL 070 (puxar divergência) no Supabase.', 409); throw e; }
  await audit(actor, 'transf_reler_divergencia', { romaneio:c.romaneio, procfit_conferencia:c.procfit_conferencia });
  await religarBloqueio(loja);
  return { sucesso:true };
 }
 if (pathname === '/romaneios/transf/importar' && req.method === 'POST'){   // romaneio já conferido no Procfit
  const c = await conf(loja, body.id);
  if (c.situacao !== 'importar') throw bad('Esta conferência não está esperando a escolha do mapa.', 409);
  const aba = body.aba ? norm(body.aba) : null;
  if (aba && !ABAS_ESPECIAIS.includes(aba)) throw bad('Mapa inválido.', 422);
  const aba_resultado = aba ? await lancarAba(loja, { ...c, aba_especial:aba }, c.aba_lidos || []) : null;
  const divergencias = (c.esperado || []).filter(x => Number(x.div) !== 0);
  await mudar(loja, c.id, ['importar'], { situacao:divergencias.length ? 'ocorrencia' : 'concluida', aba_especial:aba,
   aba_resultado, divergencias, finalizado_em:agora(), mensagem:aba ? null : 'Romaneio já conferido no Procfit: itens salvos só no site.' });
  await audit(actor, 'transf_importar', { romaneio:c.romaneio, aba, procfit_conferencia:c.procfit_conferencia });
  return { sucesso:true, aba:aba_resultado ? { lancados:aba_resultado.lancados.length, recusados:aba_resultado.recusados.length } : null };
 }
 if (pathname === '/romaneios/transf/limpar' && req.method === 'POST'){
  await db('transf_conferencias', { method:'PATCH', params:{ loja_id:`eq.${loja}`, situacao:'in.(concluida,cancelada)', limpo_em:'is.null' }, body:{ limpo_em:agora() } });
  return { sucesso:true };
 }
 throw bad('Rota da Conferência de Transferência não encontrada.', 404);
}

// ------------------------------------------------------------------ programa do PC
/** V144: itens lançados direto no Procfit ("Conferir no PC"): o Divergências Romaneio lido no PC diz o conferido de
 * cada produto; o que passar dos códigos já lançados pelo site vira bipagem "lançado no PC" (1 linha = 1 unidade).
 * Etiquetas L lançadas pelo site não têm código interno no site: descontam do total (do 1º produto com sobra). */
export function itensDoPcTransf(esperado, itens){
 const noSite = new Map(); let semCodigo = 0;
 for (const i of itens || []) if (i.situacao === 'lancado'){
  const k = codInterno(i.codigo_interno);
  if (k) noSite.set(k, (noSite.get(k) || 0) + 1); else semCodigo++;
 }
 const adicionados = [], a_menos = [];
 for (const e of esperado || []){
  const k = codInterno(e.produto); if (!k) continue;
  const dif = Math.round(Number(e.conf || 0) - (noSite.get(k) || 0));
  if (dif > 0) adicionados.push({ codigo_interno:k, descricao:e.descricao || null, quantidade:dif });
  else if (dif < 0) a_menos.push({ codigo_interno:k, quantidade:-dif });
 }
 for (const a of adicionados){ const d = Math.min(a.quantidade, semCodigo); a.quantidade -= d; semCodigo -= d; }
 return { adicionados:adicionados.filter(a => a.quantidade > 0), a_menos };
}

/** Próxima ação da Conferência de Transferência (null = nada dela agora). */
export function proximaTransf(c, itens){
 if (!c) return null;
 const r = proximaTransfAcao(c, itens);
 // V144: o PC precisa saber qual conferência está aberta mesmo sem ação ("Bloquear o PC de novo" → sincronizar).
 return r && { ...r, transf_ativa:{ id:c.id, romaneio:c.romaneio, procfit_conferencia:c.procfit_conferencia || null, situacao:c.situacao } };
}
function proximaTransfAcao(c, itens){
 const t = { id:c.id, romaneio:c.romaneio, recebimento:c.recebimento || null, procfit_conferencia:c.procfit_conferencia || null,
  aba_especial:c.aba_especial || null, loja:c.loja_id || null,   // V165: loja = Centro de Estoque da etiqueta
  // V144: 2+ Recebimentos no Follow Up: bipa no menor (sem romaneio), troca se o item não pertencer, grava no maior.
  recebimentos:(c.recebimentos || []).map(x => x.recebimento).filter(Boolean) };
 if (c.situacao === 'erro') return { acao:'nada', ativa:true, transf:true, pausado:true, mensagem:c.mensagem };
 if (['escolher','importar'].includes(c.situacao)) return null;      // esperando a pessoa: o PC fica livre
 // V166: editar (ocorrência): abre a conferência gravada pelo Registro e aperta o lápis, em vez de Ctrl+I.
 if (c.situacao === 'localizar') return { acao:c.editar_em && c.procfit_conferencia ? 'transf_editar' : 'transf_abrir', ativa:true, transf:t };
 const pend = itens.filter(i => i.situacao === 'pendente').sort((a, b) => a.seq - b.seq)[0];
 // codigo_interno: se o Procfit recusar o EAN (ex.: "produto não está no romaneio"), o PC tenta pelo código interno.
 // V165: com lote e validade o PC faz a etiqueta (Etiquetas de Lote Validade), imprime e lança a etiqueta L.
 if (pend) return { acao:'transf_item', ativa:true, transf:t, item:{ id:pend.id, seq:pend.seq, codigo:pend.codigo, codigo_interno:pend.codigo_interno || null,
  ...(pend.lote ? { lote:pend.lote, validade:pend.validade, etiqueta_num:pend.etiqueta_num || null, impressao:pend.impressao || null } : {}) } };
 // V153: código recusado pelo Procfit (Erro = pulado) não impede a finalização: ele fica de fora e o
 // Divergências Romaneio mostra a diferença.
 if (c.situacao === 'finalizando') return { acao:'transf_finalizar', ativa:true, transf:t };
 return { acao:'nada', ativa:true, transf:true };
}

/** V166 (várias conferências, opção A): a vez do PC. Primeiro a que já ocupa a tela do Procfit (aberta, finalizando ou
 * parada com erro), para nunca descartar uma conferência aberta; senão a mais antiga a abrir. As que esperam a pessoa
 * (escolher o Recebimento, escolher o mapa) não seguram a fila. */
export function vezDoPc(ativas){
 const l = (ativas || []).slice().sort((a, b) => String(a.criado_em).localeCompare(String(b.criado_em)));
 return l.find(c => ['aberta','finalizando'].includes(c.situacao) || (c.situacao === 'erro' && c.procfit_conferencia))
  || l.find(c => !['escolher','importar'].includes(c.situacao))
  || l[0] || null;
}

/** Chamado pelo proximoAgente quando não há Conferência de Romaneio (Checkout) em andamento. */
export async function proximoTransfAgente(loja){
 try {
  const desde = new Date(Date.now() - T_FECHAR_MS).toISOString();
  const f = await one('transf_conferencias', { loja_id:`eq.${loja}`, situacao:'in.(cancelada,ocorrencia)', fechar_procfit:'eq.true',   // V166: ocorrencia = edição cancelada
   atualizado_em:`gte.${desde}`, order:'atualizado_em.asc', select:'id,romaneio,procfit_conferencia' });
  if (f) return { acao:'transf_fechar', ativa:false, transf:f };
  const ativas = await rows('transf_conferencias', { loja_id:`eq.${loja}`, situacao:`in.(${T_ATIVAS.join(',')})`, order:'criado_em.asc' }, 50, 1);
  const c = vezDoPc(ativas);
  if (!c) return releituraPendente(loja, desde);
  const itens = ['aberta','finalizando'].includes(c.situacao) ? await itensDe(c.id) : [];
  return proximaTransf(c, itens);
 } catch (e) { if (semTabela(e)) return null; throw e; }             // antes da SQL 063: só não existe
}

/** V148: "Puxar divergência do Procfit" pedido no site (só com nenhuma conferência em andamento; vale 30 min). */
async function releituraPendente(loja, desde){
 try {
  const c = await one('transf_conferencias', { loja_id:`eq.${loja}`, situacao:'eq.ocorrencia', reler_pedido_em:`gte.${desde}`,
   order:'reler_pedido_em.asc', select:'id,romaneio,recebimento,procfit_conferencia,aba_especial' });
  return c ? { acao:'transf_reler', ativa:false, transf:{ ...c, recebimentos:[] } } : null;
 } catch (e) { if (/reler_pedido_em/.test(String(e?.message || ''))) return null; throw e; }   // antes da SQL 070
}

/** V144: conferência de transferência que recebe códigos agora (a mais antiga ativa). */
async function transfRecebendo(loja){
 // V166: com várias, o leitor do PC vai para a que está aberta no Procfit (a vez do PC).
 const l = await rows('transf_conferencias', { loja_id:`eq.${loja}`, situacao:'in.(localizar,aberta,erro)', finalizar_pedido_em:'is.null', order:'criado_em.asc' }, 50, 1);
 return l.length ? vezDoPc(l) : null;
}
/** V144: janelinha do conector durante a Conferência de Transferência (null = nenhuma ativa). */
export async function transfPainel(loja){
 try {
  // V148: mostra a que recebe códigos; sem ela, a mais antiga finalizando.
  const c = vezDoPc(await rows('transf_conferencias', { loja_id:`eq.${loja}`, situacao:`in.(${T_ATIVAS.join(',')})`, order:'criado_em.asc' }, 50, 1));   // V166
  if (!c) return null;
  return { sucesso:true, tipo:'transf', conferencia:{ id:c.id, romaneio:c.romaneio, situacao:c.situacao, recebimento:c.recebimento || null,
   recebimentos:(c.recebimentos || []).map(x => x.recebimento), procfit_conferencia:c.procfit_conferencia || null,
   aba_especial:c.aba_especial || null, finalizar_pedido:!!c.finalizar_pedido_em, esperado:Array.isArray(c.esperado) ? c.esperado : [] },
   itens:await itensDe(c.id) };
 } catch (e) { if (semTabela(e)) return null; throw e; }
}
/** V145: Ctrl+Enter no teclado do PC = Finalizar a Conferência de Transferência em andamento (null = nenhuma). */
export async function transfFinalizarPc(loja){
 let c;
 // V166: com várias, o Ctrl+Enter do PC finaliza a que está aberta no Procfit (a vez do PC).
 try { c = vezDoPc(await rows('transf_conferencias', { loja_id:`eq.${loja}`, situacao:`in.(${T_ATIVAS.join(',')})`, order:'criado_em.asc' }, 50, 1)); }
 catch (e) { if (semTabela(e)) return null; throw e; }
 if (!c) return null;
 if (c.situacao === 'finalizando') throw bad('A finalização já foi pedida: o programa do PC grava assim que lançar os códigos.', 409);
 if (c.situacao === 'erro') throw bad('A conferência está parada por um erro: toque em Retomar no site antes de finalizar.', 409);
 if (c.situacao !== 'aberta') throw bad('A conferência ainda não está aberta no Procfit.', 409);
 await mudar(loja, c.id, ['aberta'], { situacao:'finalizando', finalizar_pedido_em:agora(), mensagem:null });
 await religarBloqueio(loja);
 return { sucesso:true, tipo:'transf', romaneio:c.romaneio };
}
/** V144: código do leitor do PC (capturado pelo conector com o PC bloqueado) → 1 unidade, como um bipe do celular. */
export async function transfBipe(loja, codigo){
 const c = await transfRecebendo(loja);
 if (!c) throw bad('Nenhuma Conferência de Transferência recebendo códigos agora.', 409);
 return { ...(await gravarTransfItem(loja, c, codigo, null)), conferencia_id:c.id, romaneio:c.romaneio };
}

/** Lança na aba especial o que foi lido na F1-Coleta (como o próprio conferente que abriu a conferência). */
/** Linhas da F1-Coleta trazem o código interno (Produto): o EAN vem do cadastro. Com mais de um EAN no cadastro,
 * vale o que foi bipado nesta conferência; senão o 1º. */
export function eanDaLinha(x, eansCad, bipados){
 const proprio = norm(x?.ean).replace(/\D/g, '');
 if (eanValido(proprio)) return proprio;
 const lista = (eansCad || []).filter(e => eanValido(e));
 return lista.find(e => bipados?.has(e)) || lista[0] || '';
}

/** V166: na edição a F1-Coleta lida no fim tem tudo (o de antes + o que faltou): na aba entra só a diferença. */
export function diferencaAba(novos, antes){
 const tira = new Map((antes || []).map(g => [`${g.ean}|${g.lote}|${g.validade}`, Number(g.quantidade) || 0]));
 return (novos || []).map(g => ({ ...g, quantidade:g.quantidade - (tira.get(`${g.ean}|${g.lote}|${g.validade}`) || 0) })).filter(g => g.quantidade > 0);
}
async function lancarAba(loja, c, lidos, antes = null){
 lidos = Array.isArray(lidos) ? lidos.slice(0, 5000) : [];
 const bip = await rows('transf_itens', { conferencia_id:`eq.${c.id}`, situacao:'eq.lancado', select:'codigo' }, 2000, 3).catch(() => []);
 const bipados = new Set((bip || []).map(x => norm(x.codigo)));
 const agrupar = async l => agruparAba((await comEans(l.map(x => ({ ...x, codigo_interno:x?.produto })))).map(x => ({ ...x, ean:eanDaLinha(x, x.eans, bipados) })));
 let { grupos, ignorados } = await agrupar(lidos);
 if (antes){ grupos = diferencaAba(grupos, (await agrupar(antes.slice(0, 5000))).grupos); ignorados = []; }
 const prefixo = antes ? `transf-${c.id}-ed${Date.parse(c.editar_em) || 0}` : `transf-${c.id}`;
 const hoje = new Date().toLocaleDateString('en-CA', { timeZone:'America/Sao_Paulo' });
 const lancados = [], recusados = [...ignorados];
 for (const [n, g] of grupos.entries()){
  if (g.validade <= hoje){ recusados.push({ ...g, motivo:'validade vencida (hoje ou antes)' }); continue; }
  try {
   const r = await db('rpc/gravar_lancamento', { method:'POST', body:{ p_request_id:`${prefixo}-${n + 1}`, p_usuario_id:c.criado_por,
    p_loja_id:loja, p_mapa_nome:c.aba_especial, p_tipo_mapa:c.aba_especial, p_ean:g.ean, p_lote:g.lote, p_validade:g.validade,
    p_quantidade:g.quantidade, p_confirmar_duplicado:true } });
   if (r?.status === 'saved') lancados.push(g);                    // reenvio com o mesmo request_id não duplica
   else recusados.push({ ...g, motivo:r?.message || r?.status || 'não gravado' });
  } catch (e) { recusados.push({ ...g, motivo:String(e?.message || e).slice(0, 200) }); }
 }
 return { aba:c.aba_especial, lancados, recusados, em:agora() };
}

export async function transfAgente(loja, pathname, body){
 if (pathname !== '/agente/romaneios/transf') throw bad('Rota não encontrada.', 404);
 const etapa = norm(body.etapa), mensagem = norm(body.mensagem).slice(0, 1500) || null;
 const c = await conf(loja, body.id);
 if (etapa === 'recebimentos'){                                     // mais de um Recebimento: a pessoa escolhe no site
  const opcoes = opcoesValidas(body.opcoes);
  await mudar(loja, c.id, ['localizar'], { situacao:'escolher', recebimentos:opcoes,
   mensagem:`O romaneio ${c.romaneio} tem ${opcoes.length} Recebimentos no Follow Up. Escolha qual conferir.` });
  return { sucesso:true };
 }
 if (etapa === 'aberta'){
  const receb = norm(body.recebimento).replace(/\D/g, '').slice(0, 20) || null;
  const num = norm(body.procfit_conferencia).replace(/\D/g, '').slice(0, 20) || null;
  const esperado = body.esperado !== undefined ? esperadoTransf(body.esperado) : null;
  const varios = body.recebimentos !== undefined ? opcoesValidas(body.recebimentos) : null;   // V144
  // V151: finalização já pedida na fila → segue direto para finalizar (lança o que falta e grava).
  await mudar(loja, c.id, ['localizar'], { situacao:c.finalizar_pedido_em ? 'finalizando' : 'aberta', recebimento:receb, procfit_conferencia:num,
   mensagem:varios && varios.length > 1 ? `${varios.length} Recebimentos no Follow Up: o PC bipa no ${receb} (sem o romaneio) e troca de Recebimento se o produto não pertencer; no fim grava no maior com o romaneio.` : null,
   ...(varios ? { recebimentos:varios } : {}), ...(esperado ? { esperado, esperado_em:agora() } : {}) });
  return { sucesso:true };
 }
 if (etapa === 'recebimento'){                                     // V144: o PC trocou o Estoque Recebimento na tela
  const receb = norm(body.recebimento).replace(/\D/g, '').slice(0, 20);
  if (!receb) throw bad('Recebimento inválido.', 422);
  await db('transf_conferencias', { method:'PATCH', params:{ id:`eq.${c.id}`, loja_id:`eq.${loja}` }, body:{ recebimento:receb, atualizado_em:agora() } });
  return { sucesso:true };
 }
 if (etapa === 'ja_conferida'){                                      // o Procfit disse "Romaneio já informado na Conferência:N"
  const receb = norm(body.recebimento).replace(/\D/g, '').slice(0, 20) || null;
  const num = norm(body.procfit_conferencia).replace(/\D/g, '').slice(0, 20) || null;
  const lidos = Array.isArray(body.lidos) ? body.lidos.slice(0, 5000) : [];
  const esperado = body.esperado !== undefined ? esperadoTransf(body.esperado) : null;
  await mudar(loja, c.id, ['localizar'], { situacao:'importar', recebimento:receb, procfit_conferencia:num, aba_lidos:lidos,
   ...(esperado ? { esperado, esperado_em:agora() } : {}),
   mensagem:`O romaneio ${c.romaneio} já foi conferido no Procfit (conferência ${num}). Escolha em qual mapa importar os produtos, ou nenhum.` });
  return { sucesso:true };
 }
 // V165: etiqueta de Lote e Validade — gravada no Procfit, esperando confirmar a impressão, impressa.
 if (['etiqueta_gravada','imprimir','impressao_estado','impresso'].includes(etapa)){
  const itemId = id(body.item_id, 'Item');
  const alvo = { id:`eq.${itemId}`, conferencia_id:`eq.${c.id}` };
  try {
   if (etapa === 'impressao_estado'){
    const it = await one('transf_itens', { ...alvo, select:'situacao,impressao' });
    return { sucesso:true, situacao:it?.situacao || null, impressao:it?.impressao || null };
   }
   const num = norm(body.etiqueta_num).replace(/\D/g, '').slice(0, 20) || null;
   const patch = etapa === 'etiqueta_gravada' ? { etiqueta_num:num, mensagem:`Etiqueta ${num} gravada no Procfit.` }
    : etapa === 'imprimir' ? { impressao:'aguardando', impressao_em:agora(), impressora:norm(body.impressora).slice(0, 120) || null,
       ...(num ? { etiqueta_num:num } : {}), mensagem:`Etiqueta ${num || ''} pronta: confirme a impressão no site.` }
    : { impressao:'impressa', impressao_em:agora(), mensagem:'Etiqueta impressa: lançando a etiqueta L no Procfit.' };
   await db('transf_itens', { method:'PATCH', params:{ ...alvo, situacao:'eq.pendente' }, body:patch });
  } catch (e) { if (semEtq(e)) throw bad(SQL072, 409); throw e; }
  return { sucesso:true };
 }
 if (etapa === 'item'){
  const itemId = id(body.item_id, 'Item');
  const r = await db('transf_itens', { method:'PATCH', prefer:'return=representation',
   params:{ id:`eq.${itemId}`, conferencia_id:`eq.${c.id}`, situacao:'eq.pendente' },
   body:body.sucesso === true ? { situacao:'lancado', processado_em:agora(), mensagem,   // ex.: "lançado pelo código interno"
     ...(norm(body.descricao) ? { descricao:norm(body.descricao).slice(0, 200) } : {}),
     ...(/^L\d{10}$/i.test(norm(body.etiqueta)) ? { etiqueta:norm(body.etiqueta).toUpperCase() } : {}),            // V165
     ...(/^L\d{10}$/i.test(norm(body.etiqueta)) && codInterno(body.codigo_interno) ? { codigo_interno:codInterno(body.codigo_interno) } : {}) }
    : { situacao:'erro', processado_em:agora(), mensagem:mensagem || 'O Procfit não aceitou o código.' } });
  if (!r?.length) return { sucesso:true, ignorado:'o código mudou de situação (retirado no site?)' };
  // V164: etiqueta L lançada — o PC leu na F1-Coleta de qual produto ela é: a unidade passa a contar no produto
  // (inclusive as outras bipagens da mesma etiqueta nesta conferência).
  const ciL = body.sucesso === true && ETIQUETA_L.test(norm(r[0].codigo)) ? codInterno(body.codigo_interno) : '';
  if (ciL){
   const cad = await produtoPorInterno(ciL).catch(() => null);
   await db('transf_itens', { method:'PATCH', params:{ conferencia_id:`eq.${c.id}`, codigo:`eq.${r[0].codigo}`, codigo_interno:'is.null' },
    body:{ codigo_interno:ciL, ...(cad?.descricao && !norm(body.descricao) ? { descricao:cad.descricao } : {}) } });
  }
  return { sucesso:true, ...(ciL ? { codigo_interno:ciL } : {}) };
 }
 if (etapa === 'sincronizar'){                                       // V144: lançados direto no Procfit → bipagens no site
  if (!['aberta','finalizando'].includes(c.situacao)) return { sucesso:true, adicionados:0, ignorado:'conferência não está aberta' };
  const esperado = esperadoTransf(body.esperado);
  const { adicionados, a_menos } = itensDoPcTransf(esperado, await itensDe(c.id));
  const total = adicionados.reduce((s, a) => s + a.quantidade, 0);
  if (total > 2000) throw bad('Itens lançados no PC demais para copiar ao site.', 422);
  for (let t = 0; total && t < 10; t++){                             // uma gravação só (todas as linhas ou nenhuma)
   const ultimo = await one('transf_itens', { conferencia_id:`eq.${c.id}`, select:'seq', order:'seq.desc' });
   let seq = ultimo?.seq || 0; const em = agora();
   const linhas = adicionados.flatMap(a => Array.from({ length:a.quantidade }, () => ({ conferencia_id:c.id, loja_id:loja, seq:++seq,
    codigo:a.codigo_interno.padStart(8, '0'), codigo_interno:a.codigo_interno, descricao:a.descricao, situacao:'lancado',
    mensagem:'Lançado direto no PC (Procfit).', processado_em:em })));
   try { await db('transf_itens', { method:'POST', prefer:'return=minimal', body:linhas }); break; }
   catch (e) {                                                        // um bipe chegou junto: pega o seq novo e tenta de novo
    if (e.status !== 409) throw e;
    if (t === 9) throw bad('Chegaram códigos ao mesmo tempo; o PC tenta de novo.', 409);
    await new Promise(ok => setTimeout(ok, 30 + Math.random() * (50 + t * 50)));
   }
  }
  await db('transf_conferencias', { method:'PATCH', params:{ id:`eq.${c.id}`, loja_id:`eq.${loja}` },
   body:{ esperado, esperado_em:agora(), atualizado_em:agora() } });
  const menos = a_menos.slice(0, 10).map(x => `${x.codigo_interno} (-${x.quantidade})`).join(', ');
  return { sucesso:true, adicionados:total, produtos:adicionados.length, a_menos,
   ...(menos ? { aviso:`No Procfit há menos que no site: ${menos}.` } : {}) };
 }
 if (etapa === 'esperado'){
  await db('transf_conferencias', { method:'PATCH', params:{ id:`eq.${c.id}`, loja_id:`eq.${loja}` },
   body:{ esperado:esperadoTransf(body.esperado), esperado_em:agora(), atualizado_em:agora() } });
  return { sucesso:true };
 }
 if (etapa === 'fim'){                                              // Divergências lidas e Ctrl+G feito
  const esperado = body.esperado !== undefined ? esperadoTransf(body.esperado) : (c.esperado || []);
  const divergencias = esperado.filter(x => Number(x.div) !== 0);
  let aba_resultado = null;
  // V166: na edição, só o que faltou entra na aba; o resultado soma ao da gravação anterior.
  const antes = c.editar_em && Array.isArray(c.aba_lidos) ? c.aba_lidos : null;
  if (c.aba_especial && Array.isArray(body.lidos)){
   aba_resultado = await lancarAba(loja, c, body.lidos, antes);
   if (antes && c.aba_resultado) aba_resultado = { ...aba_resultado, lancados:[...(c.aba_resultado.lancados || []), ...aba_resultado.lancados],
    recusados:[...(c.aba_resultado.recusados || []), ...aba_resultado.recusados] };
  }
  else if (c.aba_especial) aba_resultado = { aba:c.aba_especial, lancados:[], recusados:[], erro:mensagem || 'O PC não leu Lote e Validade da F1-Coleta.', em:agora() };
  const recebFim = norm(body.recebimento).replace(/\D/g, '').slice(0, 20);   // V144: o maior, quando eram vários
  await mudar(loja, c.id, ['finalizando'], { situacao:divergencias.length ? 'ocorrencia' : 'concluida', finalizado_em:agora(),
   ...(recebFim ? { recebimento:recebFim } : {}),
   esperado, esperado_em:agora(), divergencias, mensagem:null,
   ...(c.editar_em ? { editar_em:null } : {}),                        // V166: edição gravada
   ...(c.aba_especial ? { aba_lidos:Array.isArray(body.lidos) ? body.lidos.slice(0, 5000) : null, aba_resultado } : {}) });
  return { sucesso:true, divergencias:divergencias.length, aba:aba_resultado ? { lancados:aba_resultado.lancados.length, recusados:aba_resultado.recusados.length } : null };
 }
 if (etapa === 'relida'){                                           // V148: Divergências Romaneio lido de novo
  if (c.situacao !== 'ocorrencia') return { sucesso:true, ignorado:'a conferência não espera mais ocorrência' };
  if (body.sucesso !== true){
   await mudar(loja, c.id, ['ocorrencia'], { reler_pedido_em:null,
    mensagem:`Não consegui puxar a divergência do Procfit: ${mensagem || 'motivo não informado'}` });
   return { sucesso:true };
  }
  const esperado = esperadoTransf(body.esperado);
  const divergencias = esperado.filter(x => Number(x.div) !== 0);
  await mudar(loja, c.id, ['ocorrencia'], { situacao:divergencias.length ? 'ocorrencia' : 'concluida', reler_pedido_em:null, relido_em:agora(),
   esperado, esperado_em:agora(), divergencias,
   mensagem:divergencias.length ? null : `Divergência corrigida no Procfit: lida de novo e zerada, sem ocorrência (antes: ${(c.divergencias || []).length} produto(s) com diferença: `
    + `${(c.divergencias || []).slice(0, 15).map(x => `${x.produto} ${Number(x.div) > 0 ? '+' : ''}${x.div}`).join(', ')}).` });
  return { sucesso:true, divergencias:divergencias.length };
 }
 if (etapa === 'erro'){
  await mudar(loja, c.id, ['localizar','aberta','finalizando'], { situacao:'erro', mensagem:mensagem || 'O programa do PC parou sem detalhar o motivo.' });
  return { sucesso:true };
 }
 if (etapa === 'fechado'){                                          // X do cancelamento apertado (ou não)
  const ed = c.situacao === 'ocorrencia', o = ed ? 'Edição cancelada no site' : 'Cancelada no site';   // V166
  await db('transf_conferencias', { method:'PATCH', params:{ id:`eq.${c.id}`, loja_id:`eq.${loja}`, situacao:'in.(cancelada,ocorrencia)', fechar_procfit:'eq.true' },
   body:{ fechar_procfit:false, atualizado_em:agora(), mensagem:body.sucesso === true ? `${o}; X apertado no Procfit.${mensagem ? ' ' + mensagem : ''}`
    : `${o}, mas o programa do PC não apertou o X: ${mensagem || 'motivo não informado'}. Confira o Procfit.` } });
  return { sucesso:true };
 }
 throw bad('Etapa inválida.', 422);
}
