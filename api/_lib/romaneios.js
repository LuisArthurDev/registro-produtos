/* V100 — Conferência de Romaneio ao vivo (SQL 048).
 * Usuário (Painel Conferente, perfil admin): abre a conferência, registra itens, pede a finalização e limpa a lista.
 * Programa ponte (PC da loja, chave própria em X-Agente-Token): busca a próxima ação, lança no Procfit e devolve o resultado.
 * Nenhuma rota daqui altera mapas, Queima, estoque ou saldo. */
import { randomBytes, createCipheriv, createDecipheriv, createHash } from 'node:crypto';
import { bad, norm, sha, db, rows, one, urlBase, secret } from './supabase.js';
import { eanValido, dataValida } from './regras.js';
import { audit, confirmarSenha } from './acesso.js';
import { transfUsuario, transfAgente, proximoTransfAgente, transfPainel, transfBipe, transfFinalizarPc } from './transferencia.js';   // V139
import { pedirCadastroProcfit, proximoCadastro, respostaCadastro } from './cadastroProcfit.js';   // V163
import { glp1Usuario } from './glp1.js';   // V170

export const ATIVAS = ['abrindo','aberta','finalizando','erro'];
const FEITAS = ['finalizada','divergencia','cancelada'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const AGENTE_ONLINE_MS = 20000;
export const ETIQUETA_F1 = /^L\d{10}$/i;

/** F1 (etiqueta "L" + 10 dígitos, lida só pelo Procfit) ou F2 (EAN). */
export function modoDoCodigo(codigo){
 const c = norm(codigo).toUpperCase();
 if (ETIQUETA_F1.test(c)) return { modo:'F1', codigo:c };
 if (eanValido(c)) return { modo:'F2', codigo:c };
 // V135: produto sem EAN → digita o código interno (até 7 números); o Procfit aceita na coluna "EAN/Produto".
 if (/^\d{1,7}$/.test(c) && Number(c) > 0) return { modo:'F2', codigo:c, interno:true };
 throw bad('Código inválido: bipe o EAN (8 a 14 números), digite o código interno (até 7 números) ou a etiqueta (L + 10 números).', 422);
}
const id = (v, nome='Identificador') => { const x = norm(v); if (!UUID.test(x)) throw bad(`${nome} inválido.`, 422); return x; };
const agora = () => new Date().toISOString();
/* V110: cancelado no site depois de ir ao Procfit → o programa do PC aperta o X (Cancelar) da barra do Procfit.
 * Sem coluna nova: a mensagem marca o pedido, e só vale por FECHAR_MS (um cancelamento antigo não aperta X depois). */
export const FECHAR_MSG = 'Cancelado no site. O programa do PC vai apertar o X no Procfit.';
export const FECHAR_MS = 30 * 60000;
const desde = () => new Date(Date.now() - FECHAR_MS).toISOString();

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
/* V161: romaneio INVALIDADO (pendente com problema, anotado na hora). Sem SQL nova: fica "cancelada" com a mensagem
 * começando por INVALIDO e um JSON {obs, por, em}. Some do Histórico e do "Limpar"; Apagar (depois de mandar por
 * e-mail) marca limpo_em. Enquanto estiver na lista, a importação não o traz de volta aos pendentes. */
export const INVALIDO = 'INVALIDADO:';
const SEM_INVALIDO = '(mensagem.is.null,mensagem.not.like.INVALIDADO*)';
export const ehInvalidado = c => c?.situacao === 'cancelada' && String(c?.mensagem || '').startsWith(INVALIDO);
export function dadosInvalidado(c){
 let d = {};
 try { d = JSON.parse(String(c.mensagem).slice(INVALIDO.length)) || {}; } catch { d = { obs:String(c.mensagem).slice(INVALIDO.length).trim() }; }
 return { id:c.id, romaneio:c.romaneio, observacao:norm(d.obs), por:norm(d.por) || null, em:d.em || c.atualizado_em || null,
  importado_itens:Array.isArray(c.importado) ? c.importado.length : 0,
  importado_unidades:Array.isArray(c.importado) ? c.importado.reduce((s, x) => s + Number(x.quantidade || 0), 0) : 0 };
}
async function itensDe(conferenciaId){
 return rows('romaneio_itens', { conferencia_id:`eq.${conferenciaId}`, order:'seq.asc',
  select:'id,seq,modo,codigo,quantidade,lote,validade,codigo_interno,descricao,situacao,mensagem,criado_em,processado_em' }, 1000, 5);
}
/* V117: login do Procfit pedido pelo programa do PC (SQL 053). A senha digitada no site fica cifrada (AES-256-GCM)
 * no máximo LOGIN_SENHA_MS e é apagada assim que o programa a busca; o pedido some sozinho depois de LOGIN_PEDIDO_MS. */
export const LOGIN_PEDIDO_MS = 15 * 60000;
export const LOGIN_SENHA_MS = 3 * 60000;
function chaveLogin(){
 const s = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
 if (!s) throw bad('Servidor sem chave secreta configurada.', 500);
 return createHash('sha256').update('romaneio-login-procfit:' + s).digest();
}
export function cifrarLogin(dados){
 const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', chaveLogin(), iv);
 const ct = Buffer.concat([c.update(JSON.stringify(dados), 'utf8'), c.final()]);
 return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), ct.toString('base64')].join(':');
}
export function decifrarLogin(texto){
 const [v, iv, tag, ct] = String(texto || '').split(':');
 if (v !== 'v1' || !iv || !tag || !ct) throw bad('Login guardado em formato inválido.', 500);
 const d = createDecipheriv('aes-256-gcm', chaveLogin(), Buffer.from(iv, 'base64'));
 d.setAuthTag(Buffer.from(tag, 'base64'));
 return JSON.parse(Buffer.concat([d.update(Buffer.from(ct, 'base64')), d.final()]).toString('utf8'));
}
const LOGIN_LIMPO = { login_pedido_em:null, login_usuario:null, login_mensagem:null, login_senha:null, login_senha_em:null };
const recente = (quando, ms) => !!quando && Date.now() - Date.parse(quando) < ms;

export function estadoAgente(a){
 if (!a) return { configurado:false, online:false, ultimo_contato:null, login:null };
 const ms = a.ultimo_contato ? Date.now() - Date.parse(a.ultimo_contato) : Infinity;
 const login = recente(a.login_pedido_em, LOGIN_PEDIDO_MS) ? { pedido_em:a.login_pedido_em, usuario:a.login_usuario || '',
  mensagem:a.login_mensagem || null, enviado:recente(a.login_senha_em, LOGIN_SENHA_MS) } : null;
 return { configurado:true, online:ms <= AGENTE_ONLINE_MS, ultimo_contato:a.ultimo_contato || null, versao:a.versao || null, login,
  fila_pausada:a.fila_pausada === true, fila_pausada_em:a.fila_pausada_em || null, bloqueio_desligado:a.bloqueio_desligado === true };
}
/** V117: antes da SQL 053 as colunas login_* não existem: lê sem elas para a aba continuar funcionando. V129: fila offline (SQL 058). */
export async function agenteDaLoja(loja){
 const base = 'ultimo_contato,versao,login_pedido_em,login_usuario,login_mensagem,login_senha_em';
 try { return await one('romaneio_agentes', { loja_id:`eq.${loja}`, select:base + ',fila_pausada,fila_pausada_em,bloqueio_desligado' }); }
 catch {}
 try { return await one('romaneio_agentes', { loja_id:`eq.${loja}`, select:base + ',fila_pausada,fila_pausada_em' }); }   // antes da SQL 062
 catch {
  try { return await one('romaneio_agentes', { loja_id:`eq.${loja}`, select:base }); }
  catch { return one('romaneio_agentes', { loja_id:`eq.${loja}`, select:'ultimo_contato,versao' }); }
 }
}
const agenteOnline = a => !!a?.ultimo_contato && Date.now() - Date.parse(a.ultimo_contato) < AGENTE_ONLINE_MS;
/** V129: fila offline ligada? (sem a SQL 058: nunca) */
export async function filaPausada(loja){
 try { return (await one('romaneio_agentes', { loja_id:`eq.${loja}`, select:'fila_pausada' }))?.fila_pausada === true; }
 catch (e) { if (e.status !== 400) throw e; return false; }
}
/** V137: "Conferir no PC" — o programa não bloqueia teclado/mouse. Sem a SQL 062: bloqueia (como antes). */
async function bloquearPc(loja){
 try { return (await one('romaneio_agentes', { loja_id:`eq.${loja}`, select:'bloqueio_desligado' }))?.bloqueio_desligado !== true; }
 catch (e) { if (e.status !== 400) throw e; return true; }
}
/** V145: "Conferir no PC" vale só para a conferência em que foi ligado: começar uma conferência nova, pedir a
 * finalização ou cancelar religa o bloqueio (antes ficava ligado esquecido e o PC era liberado no meio da conferência).
 * Religar com uma conferência aberta faz o PC trazer ao site o que foi lançado direto no Procfit. Nunca falha a rota. */
export async function religarBloqueio(loja){
 try { await db('romaneio_agentes', { method:'PATCH', params:{ loja_id:`eq.${loja}`, bloqueio_desligado:'eq.true' }, body:{ bloqueio_desligado:false } }); }
 catch (e) { console.warn('[Conferir no PC] não religuei o bloqueio:', String(e?.message).slice(0, 140)); }
}

/** Código interno comparável: só dígitos, sem zeros à esquerda ("00078724" = "78724"). */
export function codigoInterno(v){
 const s = norm(v).replace(/\.0+$/, '');
 return /^\d{1,20}$/.test(s) ? s.replace(/^0+(?=\d)/, '') : '';
}

/** V114: completa a lista importada com o(s) EAN(s) do cadastro de produtos do site, pelo código interno. */
export async function comEans(importado){
 if (!Array.isArray(importado) || !importado.length) return importado || null;
 const codigos = [...new Set(importado.map(x => codigoInterno(x?.codigo_interno)).filter(Boolean))];
 // V116: o cadastro pode guardar o código com zeros à esquerda ("078724"); a lista importada guarda sem ("78724").
 const variantes = [...new Set(codigos.flatMap(c => [c, ...Array.from({ length:Math.max(0, 8 - c.length) }, (_, n) => c.padStart(c.length + n + 1, '0'))]))];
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
  // V152: romaneio só com o número (planilha "Romaneios A fazer", sem produtos) → pendente sem lista (importado null);
  // ao abrir, o PC lê os itens na Transferência (V133), como um romaneio digitado.
  const itens = Array.isArray(r?.itens) && !r.itens.length ? null : itensImportados(r?.itens);
  const ant = porNumero.get(romaneio);
  porNumero.set(romaneio, ant && itens ? itensImportados([...ant, ...itens]) : (itens || ant || null));
 }
 const numeros = [...porNumero.keys()], existentes = [];
 for (let i = 0; i < numeros.length; i += 150)
  existentes.push(...await rows('romaneio_conferencias', { loja_id:`eq.${loja}`, romaneio:`in.(${numeros.slice(i, i + 150).join(',')})`,
   limpo_em:'is.null', situacao:'neq.cancelada', select:'id,romaneio,situacao' }, 1000, 2));
 // V161: invalidados (ainda na lista) não voltam aos pendentes.
 const invalidados = new Set();
 for (let i = 0; i < numeros.length; i += 150)
  for (const x of await rows('romaneio_conferencias', { loja_id:`eq.${loja}`, romaneio:`in.(${numeros.slice(i, i + 150).join(',')})`,
   limpo_em:'is.null', situacao:'eq.cancelada', mensagem:'like.INVALIDADO*', select:'romaneio,situacao,mensagem' }, 1000, 2))
   if (ehInvalidado(x)) invalidados.add(x.romaneio);
 const quando = agora(), novos = [];
 let atualizados = 0;
 for (const [romaneio, itens] of porNumero){
  if (invalidados.has(romaneio)){ ignorados.push({ romaneio, motivo:'invalidado (apague-o da lista de invalidados para importar de novo)' }); continue; }
  const ja = existentes.filter(x => x.romaneio === romaneio);
  const pendente = ja.find(x => x.situacao === 'pendente');
  if (pendente){
   if (!itens){ ignorados.push({ romaneio, motivo:'já está nos pendentes' }); continue; }   // V152: a lista só de números não apaga os produtos já importados
   await db('romaneio_conferencias', { method:'PATCH', params:{ id:`eq.${pendente.id}`, situacao:'eq.pendente' },
    body:{ importado:itens, importado_em:quando, importado_arquivo:arquivo, atualizado_em:quando } });
   atualizados++; continue;
  }
  if (ja.length){ ignorados.push({ romaneio, motivo:EM_ANDAMENTO.includes(ja[0].situacao) ? (ja[0].situacao === FILA ? 'na fila de conferência' : 'conferência em andamento') : 'já conferido (limpe a lista para importar de novo)' }); continue; }
  novos.push({ loja_id:loja, romaneio, volumes:1, situacao:'pendente', criado_por:actor.id, importado:itens, importado_em:quando, importado_arquivo:arquivo });
 }
 for (let i = 0; i < novos.length; i += 200)
  await db('romaneio_conferencias', { method:'POST', body:novos.slice(i, i + 200), prefer:'return=minimal' });
 await audit(actor, 'romaneio_importar', { arquivo, criados:novos.length, atualizados, ignorados:ignorados.length });
 return { sucesso:true, criados:novos.length, atualizados, ignorados };
}

/* V118: fila de romaneios. Com uma conferência no Procfit (ATIVAS), o próximo entra como "fila": o celular já bipa
 * os itens dele e o programa do PC o abre sozinho quando a atual terminar (o mais antigo primeiro). */
export const FILA = 'fila';
const EM_ANDAMENTO = [FILA, ...ATIVAS];

/** V118: conferência parada por erro volta a andar (como o Retomar). Devolve true se retomou. */
async function retomarSeParada(loja, confId){
 const c = await one('romaneio_conferencias', { id:`eq.${confId}`, loja_id:`eq.${loja}`, select:'id,situacao,procfit_conferencia,finalizar_pedido_em' });
 if (c?.situacao !== 'erro') return false;
 const voltar = !c.procfit_conferencia ? 'abrindo' : c.finalizar_pedido_em ? 'finalizando' : 'aberta';
 try { await mudar(loja, c.id, ['erro'], { situacao:voltar, mensagem:null }); return true; }
 catch (e) { if (e.status !== 409) throw e; return false; }
}

/** Confere um item bipado (código, quantidade, lote) e acha o produto; romaneio importado exige o produto da lista. */
/** Grava um item na conferência (celular ou, V143, leitor do PC pelo conector — criadoPor null). */
const ultimoSeqItem = confId => one('romaneio_itens', { conferencia_id:`eq.${confId}`, select:'seq', order:'seq.desc' });
async function gravarItem(loja, c, body, criadoPor, { envioFinal=false, ultimoP=null } = {}){
 // V143: envio final da bipagem rápida do PC — chega junto com o pedido de finalização (o PC lança antes do Ctrl+G).
 if (![FILA,'abrindo','aberta', ...(envioFinal ? ['finalizando'] : [])].includes(c.situacao)) throw bad('Esta conferência não recebe mais itens.', 409);
 if (c.finalizar_pedido_em && !envioFinal) throw bad('A finalização deste romaneio já foi pedida: ele não recebe mais itens.', 409);
 const { modo, codigo, quantidade, lote, validade, codigo_interno, descricao } = await validarItem(c, body);
 // V118: vários celulares bipando juntos disputam o próximo número (seq). Tenta até 10 vezes, com uma espera
 // curta e aleatória entre as tentativas (antes eram 3 e o erro técnico "duplicate" chegava ao celular).
 for (let tentativa = 0; tentativa < ITEM_TENTATIVAS; tentativa++){
  let ultimo;
  if (tentativa === 0 && ultimoP){ const r0 = await ultimoP; if (r0.e) throw r0.e; ultimo = r0.v; }
  else ultimo = await ultimoSeqItem(c.id);
  try {
   const r = await db('romaneio_itens', { method:'POST', prefer:'return=representation', body:{
    conferencia_id:c.id, loja_id:loja, seq:(ultimo?.seq || 0) + 1, modo, codigo, quantidade, lote, validade, codigo_interno, descricao, criado_por:criadoPor } });
   // V163: EAN sem cadastro no site → o PC busca no Cadastro de Produtos do Procfit e o site cadastra.
   if (modo === 'F2' && !codigo_interno && /^\d{8,14}$/.test(codigo)) await pedirCadastroProcfit(loja, codigo, 'romaneio');
   return { sucesso:true, item:r[0], semCadastro:modo === 'F2' && !descricao };
  } catch (e) {
   if (e.status !== 409) throw e;
   await new Promise(ok => setTimeout(ok, 20 + Math.random() * (40 + tentativa * 40)));
  }
 }
 throw bad('Muitos itens chegaram ao mesmo tempo e este não foi gravado. Bipe de novo.', 409);
}

/** V143: conferência que recebe os bipes do leitor do PC: a aberta no Procfit (ou abrindo). */
async function conferenciaDoPc(loja, conferenciaId){
 if (conferenciaId) return conferencia(loja, conferenciaId);
 const c = await one('romaneio_conferencias', { loja_id:`eq.${loja}`, situacao:'in.(abrindo,aberta)', order:'criado_em.asc' });
 if (!c) throw bad('Nenhum romaneio aberto para receber o bipe. Inicie a conferência pelo celular.', 409);
 return c;
}

/** V143: produto do cadastro (achados pelo EAN) que está na lista do romaneio: pelo código interno ou, se o cadastro
 * tiver o EAN num código diferente do Procfit, pela descrição igual. Devolve { codigo_interno, descricao } ou null. */
export function itemDaLista(achados, importado){
 const lista = new Map(importado.map(x => [codigoInterno(x.codigo_interno), x]));
 const porCodigo = achados.find(x => lista.has(codigoInterno(x.codigo_interno)));
 if (porCodigo) return { codigo_interno:porCodigo.codigo_interno, descricao:porCodigo.descricao || lista.get(codigoInterno(porCodigo.codigo_interno))?.descricao || null };
 const chave = s => norm(s).toUpperCase().replace(/\s+/g, ' ');
 const descs = new Set(achados.map(x => chave(x.descricao)).filter(Boolean));
 const porDesc = importado.find(x => descs.has(chave(x.descricao)));
 return porDesc ? { codigo_interno:porDesc.codigo_interno, descricao:porDesc.descricao || null } : null;
}

async function validarItem(c, body){
 const { modo, codigo, interno } = modoDoCodigo(body.codigo);
 const quantidade = Number(body.quantidade);
 if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 999999) throw bad('Quantidade: informe um número inteiro de 1 a 999999.', 422);
 let lote = null, validade = null, codigo_interno = null, descricao = null;
 if (modo === 'F2'){
  // V136: lote opcional (produto sem lote: o programa do PC deixa a célula Lote vazia).
  lote = norm(body.lote) || null; validade = norm(body.validade) || null;
  if (lote && lote.length > 100) throw bad('Lote: até 100 caracteres.', 422);
  if (lote && /[\t\r\n]/.test(lote)) throw bad('Lote não pode ter TAB ou quebra de linha.', 422);
  // Opcional: o Procfit costuma completar a validade pelo lote. Se vier, o programa digita ddmmaaaa.
  if (validade && !dataValida(validade)) throw bad('Validade inválida.', 422);
  if (interno){
   // V135: código interno digitado (produto sem EAN). Descrição pelo cadastro (com ou sem zeros à esquerda).
   const k = codigoInterno(codigo);
   const variantes = [k, ...Array.from({ length:Math.max(0, 8 - k.length) }, (_, n) => k.padStart(k.length + n + 1, '0'))];
   const cad = (await rows('produtos', { codigo_interno:`in.(${variantes.join(',')})`, select:'codigo_interno,descricao' }, 20, 1))[0];
   const lista = Array.isArray(c.importado) && c.importado.length ? new Map(c.importado.map(x => [codigoInterno(x.codigo_interno), x])) : null;
   if (lista && !lista.has(k)) throw bad(`${cad?.descricao || 'Produto'} (cód. interno ${k}) não é do romaneio ${c.romaneio}. Nada foi lançado.`, 422);
   if (!lista && !cad) throw bad(`Código interno ${k} não está no cadastro do site. Confira o número (ou bipe o EAN).`, 422);
   return { modo, codigo, quantidade, lote, validade, codigo_interno:cad?.codigo_interno || k, descricao:cad?.descricao || lista?.get(k)?.descricao || null };
  }
  const achados = await rows('produtos', { ean:`eq.${codigo}`, select:'codigo_interno,descricao' }, 20, 1);
  const p = achados[0];
  codigo_interno = p?.codigo_interno || null; descricao = p?.descricao || null;
  // V106: romaneio importado → o código interno do EAN tem de estar na lista antes de lançar no Procfit.
  // V143: o cadastro do site pode ter o EAN num código antigo/diferente do Procfit (ex.: 7899706200684 → 86078,
  // e o romaneio tem o produto com outro código). Então: código na lista → usa; senão, descrição igual na lista →
  // usa o código da lista; senão, vai ao Procfit com o código do cadastro e o PRÓPRIO Procfit confere (se não for do
  // romaneio, o programa do PC pula o item e o site mostra o erro). O código do cadastro fica: é com ele que o
  // programa do PC tenta de novo quando o Procfit diz "Ean Não Cadastrado".
  if (Array.isArray(c.importado) && c.importado.length && achados.length){
   const certo = itemDaLista(achados, c.importado);
   if (certo){ codigo_interno = certo.codigo_interno; descricao = certo.descricao || descricao; }
  }
 }
 return { modo, codigo, quantidade, lote, validade, codigo_interno, descricao };
}
export const ITEM_TENTATIVAS = 10;
const conflitoUnico = e => e?.status === 409 && !/mudou de situação/.test(e.message || '');
async function jaEmAndamento(loja, romaneio, exceto){
 const r = await one('romaneio_conferencias', { loja_id:`eq.${loja}`, romaneio:`eq.${romaneio}`, situacao:`in.(${EM_ANDAMENTO.join(',')})`,
  ...(exceto ? { id:`neq.${exceto}` } : {}), select:'situacao' });
 if (r) throw bad(`O romaneio ${romaneio} já está ${r.situacao === FILA ? 'na fila' : 'em andamento'}.`, 409);
}

/** V106: pendente importado → "abrindo" (o programa do PC abre no Procfit), com os volumes informados.
 * V118: com outra conferência em andamento, entra na fila em vez de ser recusado. */
async function iniciarPendente(actor, loja, c, volumesInformados){
 const volumes = Number(volumesInformados);
 if (!Number.isInteger(volumes) || volumes < 1 || volumes > 9999) throw bad('Volumes: informe de 1 a 9999.', 422);
 await jaEmAndamento(loja, c.romaneio, c.id);
 const ativa = await one('romaneio_conferencias', { loja_id:`eq.${loja}`, situacao:`in.(${ATIVAS.join(',')})`, select:'romaneio' });
 const dados = { volumes, mensagem:null, criado_em:agora(), criado_por:actor.id };
 let r = null;
 if (!ativa){
  try { r = await mudar(loja, c.id, ['pendente'], { ...dados, situacao:'abrindo' }); }
  catch (e) { if (!conflitoUnico(e)) throw e; }      // outro celular abriu uma no mesmo instante: vai para a fila
 }
 if (!r) r = await mudar(loja, c.id, ['pendente'], { ...dados, situacao:FILA });
 await audit(actor, 'romaneio_iniciar', { romaneio:c.romaneio, volumes, importado:true, fila:r.situacao === FILA }); await religarBloqueio(loja);
 return { sucesso:true, conferencia:r, fila:r.situacao === FILA };
}

// ---------------------------------------------------------------- V108: Gerar nota (Geração de Notas do Faturamento do Depósito)
export const NOTA_ATIVAS = ['pendente','gerando','erro'];
const NOTA_ROMANEIO_OK = ['finalizada'];          // só Finalizados (decisão da loja); Diverg. não entra

async function notaGerar(actor, loja, body){
 const ids = body?.conferencias;
 if (!Array.isArray(ids) || !ids.length || ids.length > 200) throw bad('Escolha de 1 a 200 romaneios para a nota.', 422);
 const lista = [...new Set(ids.map(x => id(x, 'Romaneio')))];
 const aberta = await one('romaneio_notas', { loja_id:`eq.${loja}`, situacao:`in.(${NOTA_ATIVAS.join(',')})`, select:'id,situacao' });
 if (aberta) throw bad(aberta.situacao === 'erro' ? 'Há uma nota parada com erro. Retome ou cancele antes de gerar outra.' : 'Já há uma nota sendo gerada pelo programa do PC.', 409);
 const confs = await rows('romaneio_conferencias', { loja_id:`eq.${loja}`, id:`in.(${lista.join(',')})`, select:'id,romaneio,situacao,nota_id' }, 200, 1);
 if (confs.length !== lista.length) throw bad('Algum romaneio escolhido não foi encontrado nesta loja. Atualize a tela.', 404);
 const ruim = confs.find(c => !NOTA_ROMANEIO_OK.includes(c.situacao));
 if (ruim) throw bad(`O romaneio ${ruim.romaneio} não está Finalizado; só romaneios Finalizados entram na nota (com Diverg. não entra).`, 409);
 const ordem = new Map(lista.map((x, i) => [x, i]));
 const romaneios = [...new Set(confs.sort((a, b) => ordem.get(a.id) - ordem.get(b.id)).map(c => c.romaneio))];
 let nota;
 try { nota = (await db('romaneio_notas', { method:'POST', prefer:'return=representation', body:{ loja_id:loja, romaneios, criado_por:actor.id } }))[0]; }
 catch (e) { if (e.status === 409) throw bad('Já há uma nota sendo gerada nesta loja.', 409); throw e; }
 await db('romaneio_conferencias', { method:'PATCH', params:{ loja_id:`eq.${loja}`, id:`in.(${lista.join(',')})` }, body:{ nota_id:nota.id, atualizado_em:agora() } });
 await audit(actor, 'romaneio_nota_gerar', { romaneios:romaneios.length });
 return { sucesso:true, nota };
}

// ---------------------------------------------------------------- V122: Retirada de Loja (formulário impresso da nota)
const NOTA_COLS = 'id,situacao,romaneios,mensagem,criado_em,lancada_em,concluida_em,criado_por';
const NOTA_COLS_RETIRADA = NOTA_COLS + ',deposito_faturamento,destino,destino_nome';
// V129 (SQL 058): Motivo da NF-e lido no Procfit. Só "104-Lote processado" (processada) entra na Retirada e imprime.
const NOTA_COLS_V129 = NOTA_COLS_RETIRADA + ',nfe_situacao,nfe_motivo,nfe_mensagem,nfe_verificada_em';
// V146 (SQL 068): romaneio do Siga — nota feita fora do Procfit, só para a Retirada (sem documentos).
const NOTA_COLS_V146 = NOTA_COLS_V129 + ',origem,volumes_siga';
// V147 (SQL 069): os romaneios do Siga inseridos juntos viram UM Depósito; volumes de cada um, na ordem de `romaneios`.
const NOTA_COLS_V147 = NOTA_COLS_V146 + ',volumes_siga_lista';
export const ehSiga = n => n?.origem === 'siga';
/** V147: volume nunca é 0 — no mínimo 1 por romaneio. */
export const volumeMin1 = v => Math.max(1, Number(v) || 0);
/** V147: Empresa Destino padrão dos romaneios do Siga. */
export const SIGA_DESTINO_PADRAO = '2010';
export const NFE_ESPERA_MS = 60000;              // o PC verifica o Motivo ~1 min depois de gravar a nota
/** Pede ao PC para ler o Motivo da NF-e (sem a SQL 058 só não marca). */
async function nfeVerificar(loja, notaId, depoisMs = 0){
 try { await db('romaneio_notas', { method:'PATCH', params:{ id:`eq.${notaId}`, loja_id:`eq.${loja}` },
  body:{ nfe_situacao:'verificar', nfe_mensagem:null, nfe_verificar_em:new Date(Date.now() + depoisMs).toISOString() } }); }
 catch (e) { if (e.status !== 400) throw e; console.warn('[NF-e] sem a SQL 058: verificação do Motivo não pedida.'); }
}
const sql058 = e => { if (e?.status === 400) return bad('Rode a SQL 058 no Supabase para usar esta função.', 409); return e; };
/** Campos da retirada vindos do PC ou do usuário, só os válidos. */
export function dadosRetirada(b){
 const out = {}, dep = norm(b?.deposito_faturamento), dest = norm(b?.destino);
 if (/^\d{1,15}$/.test(dep)) out.deposito_faturamento = dep;
 if (/^\d{1,10}$/.test(dest)){ out.destino = dest; out.destino_nome = norm(b?.destino_nome).slice(0, 120) || null; }
 return out;
}
/** Notas da loja; sem a SQL 055 (colunas novas) cai para a consulta antiga. */
async function notasDaLoja(loja, extra = {}, limite = 10){
 // As mais recentes, até `limite` (rows() com 1 página dava 413 quando a loja chegava a `limite` notas).
 const buscar = select => db('romaneio_notas', { params:{ loja_id:`eq.${loja}`, order:'criado_em.desc', select, ...extra, limit:limite } });
 let r;
 try { r = await buscar(NOTA_COLS_V147); }
 catch (e000) { if (e000.status !== 400) throw e000;
 try { r = await buscar(NOTA_COLS_V146); }
 catch (e00) {
  if (e00.status !== 400) throw e00;
  try { r = await buscar(NOTA_COLS_V129); }
  catch (e0) {
   if (e0.status !== 400) throw e0;
   try { r = await buscar(NOTA_COLS_RETIRADA); }
   catch (e) { if (e.status !== 400) throw e; r = await buscar(NOTA_COLS); }
  }
 }
 }
 return Array.isArray(r) ? r : [];
}
/** V147: volumes de cada romaneio do Siga (lista por romaneio; nota antiga de 1 romaneio usa volumes_siga). Mínimo 1. */
export function volumesSiga(nota){
 const lista = Array.isArray(nota?.volumes_siga_lista) ? nota.volumes_siga_lista : [];
 return (nota?.romaneios || []).map((r, i) => ({ romaneio:String(r),
  volumes:volumeMin1(lista.length ? lista[i] : (nota.romaneios.length === 1 ? nota.volumes_siga : null)) }));
}
/** Romaneios da nota com os volumes da conferência finalizada de cada um. */
async function volumesDaNota(loja, nota){
 if (ehSiga(nota)) return volumesSiga(nota);
 const confs = await rows('romaneio_conferencias', { loja_id:`eq.${loja}`, nota_id:`eq.${nota.id}`, select:'romaneio,volumes' }, 500, 2);
 const vol = new Map(confs.map(c => [String(c.romaneio), Number(c.volumes || 0)]));
 return (nota.romaneios || []).map(r => ({ romaneio:String(r), volumes:volumeMin1(vol.get(String(r))) }));   // V147: mínimo 1
}

async function notaMudar(loja, notaId, de, para){
 const r = await db('romaneio_notas', { method:'PATCH', params:{ id:`eq.${id(notaId,'Nota')}`, loja_id:`eq.${loja}`, situacao:`in.(${de.join(',')})` },
  body:{ ...para, atualizado_em:agora() }, prefer:'return=representation' });
 if (!r?.length) throw bad('A nota mudou de situação. Atualize a tela.', 409);
 return r[0];
}

// ---------------------------------------------------------------- V129: StandBy da NF-e e Imprimir documentos
/** Depósito pronto para a Retirada e os documentos: nota gravada e NF-e com "104-Lote processado". */
export const nfePronta = n => ['lancada','concluida'].includes(n?.situacao) && n?.nfe_situacao === 'processada';
/** V146: entra na Retirada (Siga: sempre, já vem com a nota gerada). */
export const retiradaPronta = n => ehSiga(n) ? n?.situacao === 'concluida' : nfePronta(n);
const IMP_COLS = 'id,notas,impressora,situacao,mensagem,progresso,paginas,arquivo,criado_em,atualizado_em,feita_em';
/* V130: Imprimir documentos em duas etapas. 1) o PC coleta no Procfit e junta tudo num PDF só (sobe para o Storage,
 * sem imprimir) → "pronta"; 2) a pessoa visualiza o PDF no site, escolhe a impressora e aperta Imprimir → o PC imprime.
 * pendente → coletando → pronta → imprimir → imprimindo → impressa (ou erro / cancelada). */
export const IMP_ATIVAS = ['pendente','coletando','pronta','imprimir','imprimindo','erro'];
export const BUCKET_DOCS = 'romaneio-documentos';
export const arquivoImpressao = (loja, impId) => `${loja}/${impId}.pdf`;
/** Storage do Supabase pelo servidor (a chave secreta nunca sai daqui). Devolve o JSON da resposta. */
async function storage(rota, { method='POST', body, headers:extra={} }={}){
 if (!urlBase() || !secret()) throw bad('Supabase não configurado no servidor.', 503);
 const headers = { apikey:secret(), 'Content-Type':'application/json', ...extra };
 if (secret().split('.').length === 3) headers.Authorization = `Bearer ${secret()}`;
 // V130.1: o Storage recusa Content-Type JSON com corpo vazio (pedido do link de envio) → sempre manda um JSON.
 const corpo = JSON.stringify(body === undefined ? {} : body);
 let r;
 try { r = await fetch(`${urlBase()}/storage/v1/${rota}`, { method, headers, body:corpo, signal:AbortSignal.timeout(20000) }); }
 catch { throw bad('Não consegui falar com o Storage do Supabase (documentos). Tente de novo.', 409); }
 const txt = await r.text(); let d; try { d = txt ? JSON.parse(txt) : null; } catch { d = txt; }
 if (!r.ok){
  const motivo = String(d?.message || d?.error || '').replace(/[^\w .,:'-]/g, '').slice(0, 120);
  console.error('[Storage]', rota.split('/').slice(0, 3).join('/'), 'HTTP', r.status, motivo);
  // 409 (não 502) para o motivo real chegar ao site e ao programa do PC.
  throw bad(/bucket not found/i.test(motivo) ? 'Rode a SQL 058 no Supabase (bucket romaneio-documentos).'
   : `Storage do Supabase recusou (${r.status}${motivo ? ': ' + motivo : ''}).`, 409);
 }
 return d;
}
const urlStorage = caminho => { const c = String(caminho || ''); return `${urlBase()}/storage/v1${c.startsWith('/object/') ? c : c.replace(/^\/storage\/v1/, '')}`; };
/** Link curto (10 min) para o PDF juntado: a pessoa visualiza no navegador; o PC baixa se não tiver mais o arquivo. */
async function linkPdf(caminho){
 const d = await storage(`object/sign/${BUCKET_DOCS}/${caminho}`, { body:{ expiresIn:600 } });
 const s = d?.signedURL || d?.signedUrl; if (!s) throw bad('O Storage não devolveu o link do PDF.', 502);
 return urlStorage(s);
}
/* V131: os PDFs juntados ficam guardados (sem "Descartar") até a pessoa imprimir — sempre visualizando antes — e são
 * apagados GUARDA_MS depois da impressão (cada nova impressão do mesmo PDF recomeça a contagem). Vários podem esperar juntos. */
export const GUARDA_MS = 24 * 3600000;
/** Pedidos de documentos que aparecem no site: os em andamento/guardados/com erro e os impressos ainda com PDF
 *  (24 h). Mais novo primeiro. Sem a SQL 058: nenhum. */
async function impressoesDaLoja(loja){
 let lista;
 try { lista = await rows('romaneio_impressoes', { loja_id:`eq.${loja}`, order:'criado_em.desc', select:IMP_COLS }, 50, 1); }
 catch (e) { if (e.status !== 400 && e.status !== 404 && e.status !== 413) throw e; return []; }
 const agoraMs = Date.now();
 // Cancelados/descartados não aparecem (o StandBy já fica na linha do Depósito).
 return lista.filter(i => IMP_ATIVAS.includes(i.situacao)
  || (i.situacao === 'impressa' && i.arquivo && agoraMs - Date.parse(i.feita_em || i.atualizado_em) < GUARDA_MS));
}
/** Apaga do Storage os PDFs impressos há mais de 24 h (no máximo a cada 10 min por loja). */
export const limpezaEm = new Map();
async function limparPdfsVencidos(loja){
 if (Date.now() - (limpezaEm.get(loja) || 0) < 10 * 60000) return 0;
 limpezaEm.set(loja, Date.now());
 let velhos;
 try { velhos = await rows('romaneio_impressoes', { loja_id:`eq.${loja}`, situacao:'eq.impressa', arquivo:'not.is.null',
  feita_em:`lt.${new Date(Date.now() - GUARDA_MS).toISOString()}`, select:'id,arquivo' }, 100, 1); }
 catch { return 0; }
 if (!velhos.length) return 0;
 try { await storage(`object/${BUCKET_DOCS}`, { method:'DELETE', body:{ prefixes:velhos.map(v => v.arquivo) } }); }
 catch (e) { console.warn('[Documentos] não apaguei os PDFs vencidos:', e.message); limpezaEm.delete(loja); return 0; }
 await db('romaneio_impressoes', { method:'PATCH', params:{ loja_id:`eq.${loja}`, id:`in.(${velhos.map(v => v.id).join(',')})` },
  body:{ arquivo:null, mensagem:'PDF apagado 24 h depois da impressão.', atualizado_em:agora() } });
 return velhos.length;
}
/** V146: Romaneio do Siga. Confere a senha de login; cada romaneio tem de ser novo no site. Cada um vira uma nota já
 *  gerada (concluída), identificada pela data da inserção. Só aparece na Retirada; nos documentos o PC junta apenas o
 *  Romaneio Inverso (sem NF-e). Vários de uma vez: body.romaneios = [{ romaneio, volumes }]. */
export function listaSiga(body){
 const brutos = Array.isArray(body?.romaneios) ? body.romaneios : [{ romaneio:body?.romaneio, volumes:body?.volumes }];
 const lista = brutos.map(x => ({ romaneio:norm(x?.romaneio).replace(/\D/g, ''),
  // V147: volume em branco = 1 (nunca 0).
  volumes:x?.volumes === undefined || x?.volumes === null || x?.volumes === '' ? 1 : Number(x.volumes) })).filter(x => x.romaneio);
 if (!lista.length) throw bad('Digite o número do romaneio.', 422);
 if (lista.length > 50) throw bad('No máximo 50 romaneios por vez.', 422);
 for (const x of lista){
  if (!/^\d{1,15}$/.test(x.romaneio)) throw bad(`Romaneio inválido: ${x.romaneio}.`, 422);
  if (!(Number.isInteger(x.volumes) && x.volumes >= 1 && x.volumes <= 9999))
   throw bad(`Volumes do romaneio ${x.romaneio}: digite um número de 1 a 9999.`, 422);
 }
 const rep = lista.find((x, i) => lista.findIndex(y => y.romaneio === x.romaneio) !== i);
 if (rep) throw bad(`O romaneio ${rep.romaneio} foi digitado mais de uma vez.`, 422);
 return lista;
}
async function romaneioSiga(actor, loja, body){
 const lista = listaSiga(body);
 await confirmarSenha(actor, body?.senha);
 // Romaneio novo: não pode já estar no site (conferência ou nota).
 for (const { romaneio } of lista){
  const conf = await one('romaneio_conferencias', { loja_id:`eq.${loja}`, romaneio:`eq.${romaneio}`, limpo_em:'is.null',
   situacao:'not.in.(cancelada)', select:'id,situacao' });
  if (conf) throw bad(`O romaneio ${romaneio} já está no site (conferência ${conf.situacao}). O do Siga tem de ser um romaneio novo.`, 409);
  const ja = await one('romaneio_notas', { loja_id:`eq.${loja}`, romaneios:`cs.{${romaneio}}`, situacao:'not.in.(cancelada,apagada)', select:'id' });
  if (ja) throw bad(`O romaneio ${romaneio} já está numa nota do site. O do Siga tem de ser um romaneio novo.`, 409);
 }
 const em = agora(), dia = new Date(em).toLocaleDateString('pt-BR', { timeZone:'America/Sao_Paulo' });
 // V147: todos os romaneios inseridos juntos viram UM Depósito (como uma nota do Procfit com vários romaneios).
 const volumes = lista.map(x => x.volumes);
 // V147: Empresa Destino única para todos os romaneios do envio; em branco = 2010 (padrão do Siga).
 const destinoBruto = norm(body?.destino).replace(/\D/g, '') || SIGA_DESTINO_PADRAO;
 if (!/^\d{1,10}$/.test(destinoBruto)) throw bad('Destino inválido: digite o número da empresa (ex.: 2010).', 422);
 try { await db('romaneio_notas', { method:'POST', prefer:'return=minimal', body:{ loja_id:loja, romaneios:lista.map(x => x.romaneio),
  destino:destinoBruto,
  situacao:'concluida', origem:'siga', volumes_siga:volumes.reduce((s, v) => s + v, 0), volumes_siga_lista:volumes,
  criado_por:actor.id, criado_em:em, lancada_em:em, concluida_em:em,
  mensagem:`Romaneio do Siga inserido em ${dia}.` } }); }
 catch (e) { if (e.status === 400) throw bad('Rode a SQL 069 (Romaneios do Siga juntos) no Supabase.', 409); throw e; }
 await audit(actor, 'romaneio_siga', { romaneios:lista.map(x => x.romaneio) });
 return { sucesso:true, inseridos:lista.length };
}

async function impressaoPedir(actor, loja, body){
 const ids = body?.notas;
 if (!Array.isArray(ids) || !ids.length || ids.length > 100) throw bad('Escolha de 1 a 100 Depósitos de Faturamento.', 422);
 const lista = [...new Set(ids.map(x => id(x, 'Depósito')))];
 // V130: aqui o PC só coleta e junta; a impressora é escolhida depois de visualizar o PDF.
 const notas = await notasDaLoja(loja, { id:`in.(${lista.join(',')})` }, 100);
 if (notas.length !== lista.length) throw bad('Algum Depósito de Faturamento não foi encontrado nesta loja. Atualize a tela.', 404);
 // V146: romaneio do Siga entra, mas o PC junta só o Romaneio Inverso dele (sem NF-e).
 const ruim = notas.find(n => !ehSiga(n) && !nfePronta(n));
 if (ruim) throw bad(`O Depósito de Faturamento${ruim.deposito_faturamento ? ' ' + ruim.deposito_faturamento : ''} está em StandBy `
  + '(NF-e sem "104-Lote processado"): não dá para imprimir os documentos.', 409);
 const ordem = notas.sort((a, b) => String(a.criado_em).localeCompare(String(b.criado_em))).map(n => n.id);
 let r;
 try { r = (await db('romaneio_impressoes', { method:'POST', prefer:'return=representation',
  body:{ loja_id:loja, notas:ordem, criado_por:actor.id } }))[0]; }
 catch (e) {
  if (e.status === 409) throw bad('Rode a SQL 059 no Supabase (vários PDFs guardados ao mesmo tempo).', 409);
  throw sql058(e);
 }
 await audit(actor, 'romaneio_documentos_juntar', { depositos:ordem.length });
 return { sucesso:true, impressao:r };
}
/** V130: depois de visualizar o PDF juntado, a pessoa escolhe a impressora e manda imprimir (pronta → imprimir). */
async function impressaoImprimir(actor, loja, body){
 const impId = id(body?.id, 'Impressão'), impressora = norm(body?.impressora).slice(0, 200);
 if (!impressora) throw bad('Escolha a impressora.', 422);
 const agente = await one('romaneio_agentes', { loja_id:`eq.${loja}`, select:'ultimo_contato,impressoras' }).catch(e => { throw sql058(e); });
 if (!(agente?.impressoras || []).includes(impressora)) throw bad('Essa impressora não está na lista do PC. Atualize a tela.', 422);
 const r = await db('romaneio_impressoes', { method:'PATCH', prefer:'return=representation',
  // V131: guardado (pronta) ou já impresso com o PDF ainda guardado (imprimir de novo dentro das 24 h).
  params:{ id:`eq.${impId}`, loja_id:`eq.${loja}`, situacao:'in.(pronta,impressa)', arquivo:'not.is.null' },
  body:{ situacao:'imprimir', impressora, mensagem:null, atualizado_em:agora() } });
 if (!r?.length) throw bad('Os documentos mudaram de situação. Atualize a tela.', 409);
 await audit(actor, 'romaneio_documentos_imprimir', { impressora, paginas:r[0].paginas || null });
 return { sucesso:true, impressao:r[0] };
}
/** Para o PC: documentos a juntar (Depósitos na ordem pedida, cada um com seus romaneios) ou PDF juntado a imprimir. */
async function proximaImpressao(loja){
 let imp;
 const cols = 'id,notas,impressora,situacao,arquivo,paginas';
 // V131: quem apertou Imprimir está esperando na impressora → vem antes de juntar outros documentos.
 try { imp = await one('romaneio_impressoes', { loja_id:`eq.${loja}`, situacao:'eq.imprimir', order:'atualizado_em.asc', select:cols })
  || await one('romaneio_impressoes', { loja_id:`eq.${loja}`, situacao:'eq.pendente', order:'criado_em.asc', select:cols }); }
 catch (e) { if (e.status !== 400 && e.status !== 404) throw e; return null; }      // antes da SQL 058
 if (!imp){ await limparPdfsVencidos(loja).catch(() => 0); return null; }
 if (imp.situacao === 'imprimir') return { acao:'imprimir_documentos', impressao:{ id:imp.id, impressora:imp.impressora, paginas:imp.paginas || null,
  url_pdf:imp.arquivo ? await linkPdf(imp.arquivo).catch(() => null) : null } };
 const notas = await notasDaLoja(loja, { id:`in.(${imp.notas.join(',')})` }, 100);
 const porId = new Map(notas.map(n => [n.id, n]));
 return { acao:'juntar_documentos', impressao:{ id:imp.id, depositos:imp.notas.map(x => porId.get(x)).filter(Boolean)
  .map(n => ({ nota_id:n.id, deposito_faturamento:n.deposito_faturamento || null, romaneios:n.romaneios || [],
   ...(ehSiga(n) ? { siga:true } : {}) })) } };                     // V146: Siga = só Romaneio Inverso
}
/** Para o PC: Depósito com o Motivo da NF-e a ler (o 1º romaneio basta: todas as notas do Depósito têm o mesmo Motivo). */
async function proximaVerificacao(loja){
 // A verificação usa a tela Geração de Notas (Registro = Depósito → Notas Geradas): não mexe nela com nota pela metade.
 if (await one('romaneio_notas', { loja_id:`eq.${loja}`, situacao:'in.(gerando,erro)', select:'id' })) return null;
 let n;
 try { n = await one('romaneio_notas', { loja_id:`eq.${loja}`, situacao:'in.(lancada,concluida)', nfe_situacao:'eq.verificar',
  nfe_verificar_em:`lte.${agora()}`, order:'nfe_verificar_em.asc', select:'id,romaneios,deposito_faturamento' }); }
 catch (e) { if (e.status !== 400) throw e; return null; }
 return n ? { nota_id:n.id, deposito_faturamento:n.deposito_faturamento || null, romaneio:String((n.romaneios || [])[0] || '') } : null;
}
/** Resultado da leitura do Motivo: "104…" = processada; outro = standby (nota não gerada). */
export function nfeResultado(motivo){
 const m = norm(motivo).slice(0, 200);
 return { nfe_situacao:/^104\b/.test(m) ? 'processada' : 'standby', nfe_motivo:m || null };
}

// ---------------------------------------------------------------- usuário (Painel Conferente)
export async function romaneiosUsuario(req, actor, pathname, body, query){
 if (!['admin','gerente'].includes(actor.perfil) || !actor.loja_id) throw bad('Conferência de Romaneio: acesso do conferente ou do gerente da loja.', 403);   // V166: gerente também
 const loja = actor.loja_id;
 // V139: Conferência de Transferência (recebimento na loja) — módulo próprio.
 if (pathname === '/romaneios/transf' || pathname.startsWith('/romaneios/transf/')) return transfUsuario(req, actor, pathname, body, query);
 // V170: Contagem GLP-1.
 if (pathname === '/romaneios/glp1' || pathname.startsWith('/romaneios/glp1/')) return glp1Usuario(req, actor, pathname, body, query);

 // V134: leitor da câmera mostra a descrição do EAN (e se o produto é do romaneio) antes de bipar.
 if (pathname === '/romaneios/produto' && req.method === 'GET'){
  const qv = k => query?.get?.(k) ?? query?.[k];
  const ean = norm(qv('ean'));
  if (!/^\d{8,14}$/.test(ean)) throw bad('EAN inválido.', 422);
  const achados = await rows('produtos', { ean:`eq.${ean}`, select:'codigo_interno,descricao' }, 20, 1);
  const p = achados[0] || null;
  let na_lista = null;
  const confId = norm(qv('conferencia_id'));
  if (p && /^[a-f\d-]{36}$/i.test(confId)){
   const c = await one('romaneio_conferencias', { id:`eq.${confId}`, loja_id:`eq.${loja}`, select:'importado' });
   if (Array.isArray(c?.importado) && c.importado.length) na_lista = !!itemDaLista(achados, c.importado);   // V143: também pela descrição
  }
  return { sucesso:true, ean, cadastrado:!!p, descricao:p?.descricao || null, codigo_interno:p?.codigo_interno || null, na_lista };
 }

 if (pathname === '/romaneios' && req.method === 'GET'){
  const cols ='id,romaneio,volumes,situacao,procfit_conferencia,mensagem,esperado,esperado_em,criado_em,criado_por,finalizar_pedido_em,finalizado_em,importado,importado_em,importado_arquivo,nota_id';
  const buscar = select => rows('romaneio_conferencias', { loja_id:`eq.${loja}`, limpo_em:'is.null', order:'criado_em.desc', select }, 1000, 2);
  const [lista, agente, notas] = await Promise.all([
   // V128: editar_procfit/editado_em vêm da SQL 057; sem ela a aba continua funcionando (sem o Editar).
   buscar(cols + ',editar_procfit,editado_em,ajuste,ajuste_situacao,ajuste_mensagem,ajuste_pedido_em,ajuste_feito_em')
    .catch(e => { if (e.status !== 400) throw e; return buscar(cols); }),
   agenteDaLoja(loja),
   notasDaLoja(loja, {}, 30).then(l => l.filter(n => !ehSiga(n)).slice(0, 10))   // V146: Siga só aparece na Retirada
  ]);
  const ativa = lista.find(c => ATIVAS.includes(c.situacao)) || null;
  const [itens, importadoAtiva] = ativa ? await Promise.all([itensDe(ativa.id), comEans(ativa.importado)]) : [[], null];
  // V118: romaneios na fila (mais antigo primeiro), cada um com seus itens já bipados.
  const fila = await Promise.all(lista.filter(c => c.situacao === FILA).sort((a, b) => String(a.criado_em).localeCompare(String(b.criado_em)))
   .map(async c => ({ ...c, importado:await comEans(c.importado), itens:await itensDe(c.id) })));
  const feitas = lista.filter(c => !EM_ANDAMENTO.includes(c.situacao) && c.situacao !== 'pendente' && !ehInvalidado(c));   // V161
  const contagem = await (async () => {
   const ids = feitas.map(c => c.id);
   if (!ids.length) return {};
   const r = [];
   for (let i = 0; i < ids.length; i += 150)
    r.push(...await rows('romaneio_itens', { conferencia_id:`in.(${ids.slice(i, i + 150).join(',')})`, situacao:'in.(lancado,apagar)', select:'conferencia_id,quantidade' }, 1000, 10));
   return r.reduce((m, x) => { m[x.conferencia_id] = (m[x.conferencia_id] || 0) + Number(x.quantidade || 0); return m; }, {});
  })();
  // V110: pendentes com produto com validade vêm primeiro (validade mais próxima no topo).
  const validades = c => (Array.isArray(c.importado) ? c.importado : []).map(x => x.validade).filter(Boolean).sort();
  const resumo = c => ({ importado_itens:Array.isArray(c.importado) ? c.importado.length : 0,
   com_validade:validades(c).length, validade_mais_proxima:validades(c)[0] || null,
   importado_unidades:Array.isArray(c.importado) ? c.importado.reduce((s, x) => s + Number(x.quantidade || 0), 0) : 0 });
  // V166: conferências simultâneas — cada login abre a sua (as outras ficam minimizadas). Nome de quem começou cada uma.
  const ids = [...new Set([ativa, ...fila].filter(Boolean).map(c => c.criado_por).filter(x => /^[a-f\d-]{36}$/i.test(String(x || ''))))];
  const nomes = new Map(ids.length ? (await rows('usuarios', { id:`in.(${ids.join(',')})`, select:'id,nome' }, 50, 1).catch(() => [])).map(u => [u.id, u.nome]) : []);
  const quem = c => c && { ...c, criado_por_nome:nomes.get(c.criado_por) || null, minha:c.criado_por === actor.id };
  return { sucesso:true, agente:estadoAgente(agente), ativa:ativa ? quem({ ...ativa, importado:importadoAtiva, itens }) : null, fila:fila.map(quem),
   notas:notas.filter(n => NOTA_ATIVAS.includes(n.situacao) || n.situacao === 'lancada' || Date.now() - Date.parse(n.criado_em) < 86400000),
   pendentes:lista.filter(c => c.situacao === 'pendente').map(c => ({ id:c.id, romaneio:c.romaneio, situacao:c.situacao,
    importado_em:c.importado_em, criado_em:c.criado_em, ...resumo(c),
    ...(String(c.mensagem || '').startsWith(ITENS_ERRO) ? { itens_erro:c.mensagem.slice(ITENS_ERRO.length) } : {}) }))   // V160
    .sort((a, b) => (a.validade_mais_proxima ? 0 : 1) - (b.validade_mais_proxima ? 0 : 1)
     || String(a.validade_mais_proxima || '').localeCompare(String(b.validade_mais_proxima || ''))),
   conferencias:feitas.map(c => ({ ...c, esperado:undefined, importado:undefined, ...resumo(c), unidades:contagem[c.id] || 0 })),
   invalidados:lista.filter(ehInvalidado).map(dadosInvalidado).sort((a, b) => String(b.em || '').localeCompare(String(a.em || ''))),   // V161
   // V128: alterações de romaneio em andamento (aparecem num quadro próprio, como a nota).
   ajustes:lista.filter(c => ['pendente','alterando','alterado','erro'].includes(c.ajuste_situacao))
    .map(c => ({ id:c.id, romaneio:c.romaneio, situacao:c.ajuste_situacao, itens:c.ajuste || [], mensagem:c.ajuste_mensagem || null,
     pedido_em:c.ajuste_pedido_em, feito_em:c.ajuste_feito_em })) };
 }

 if (pathname === '/romaneios/notas' && req.method === 'POST') return notaGerar(actor, loja, body);
 if (pathname === '/romaneios/notas/concluir' && req.method === 'POST'){   // finalizada à mão no Procfit
  const n = await notaMudar(loja, body.id, ['lancada'], { situacao:'concluida', concluida_em:agora() });
  // V122: o Depósito Faturamento digitado aqui (quando o PC não conseguiu ler) também vale para a retirada.
  const dep = dadosRetirada({ deposito_faturamento:body.deposito_faturamento }).deposito_faturamento;
  if (dep){
   try { await db('romaneio_notas', { method:'PATCH', params:{ id:`eq.${n.id}`, loja_id:`eq.${loja}` }, body:{ deposito_faturamento:dep } }); }
   catch (e) { if (e.status !== 400) throw e; throw bad('Rode a SQL 055 no Supabase para guardar o Depósito Faturamento.', 409); }
  }
  await nfeVerificar(loja, n.id, NFE_ESPERA_MS);                     // V129: PC lê o Motivo da NF-e
  await audit(actor, 'romaneio_nota_concluir', dep ? { deposito_faturamento:dep } : {});
  return { sucesso:true };
 }

 // V122/V129: aba Retiradas — Depósitos de Faturamento (notas lançadas/concluídas) dos últimos 60 dias.
 // Qualquer conferente da loja imprime. Só os com NF-e "104-Lote processado" entram na Retirada e nos documentos.
 if (pathname === '/romaneios/retiradas' && req.method === 'GET'){
  const desde = new Date(Date.now() - 60 * 86400000).toISOString();
  await limparPdfsVencidos(loja).catch(() => 0);                    // V131: PDFs impressos há mais de 24 h
  const [notas, agente, impressoes] = await Promise.all([
   notasDaLoja(loja, { situacao:'in.(lancada,concluida)', criado_em:`gte.${desde}` }, 100),
   one('romaneio_agentes', { loja_id:`eq.${loja}`, select:'ultimo_contato,impressoras,impressora_padrao' }).catch(e => { if (e.status !== 400) throw e; return null; }),
   impressoesDaLoja(loja)
  ]);
  // Os Depósitos de cada PDF (para mostrar os números no quadro de documentos).
  const depDe = new Map(notas.map(n => [n.id, n.deposito_faturamento || '—']));
  for (const i of impressoes) i.depositos = (i.notas || []).map(x => depDe.get(x) || '—');
  const lista = await Promise.all(notas.map(async n => {
   const linhas = await volumesDaNota(loja, n);
   return { id:n.id, situacao:n.situacao, criado_em:n.criado_em, lancada_em:n.lancada_em, concluida_em:n.concluida_em,
    deposito_faturamento:n.deposito_faturamento || null, destino:n.destino || null, destino_nome:n.destino_nome || null,
    romaneios:linhas.length, volumes:linhas.reduce((s, l) => s + l.volumes, 0), minha:n.criado_por === actor.id,
    nfe_situacao:n.nfe_situacao || null, nfe_motivo:n.nfe_motivo || null, nfe_mensagem:n.nfe_mensagem || null,
    nfe_verificada_em:n.nfe_verificada_em || null, pronta:retiradaPronta(n),
    siga:ehSiga(n), documentos:retiradaPronta(n) };
  }));
  return { sucesso:true, retiradas:lista, impressoes, guarda_horas:GUARDA_MS / 3600000,
   impressoras:Array.isArray(agente?.impressoras) ? agente.impressoras : [], impressora_padrao:agente?.impressora_padrao || null };
 }
 // V129: uma Retirada de Loja com os romaneios de todos os Depósitos escolhidos (?ids=a,b,c; ?id= continua valendo).
 if (pathname === '/romaneios/retirada' && req.method === 'GET'){
  const bruto = String(query?.get?.('ids') ?? query?.ids ?? query?.get?.('id') ?? query?.id ?? '');
  const ids = [...new Set(bruto.split(',').map(x => x.trim()).filter(Boolean))];
  if (!ids.length || ids.length > 100) throw bad('Escolha de 1 a 100 Depósitos de Faturamento.', 422);
  const notas = await notasDaLoja(loja, { id:`in.(${ids.map(x => id(x, 'Nota')).join(',')})` }, 100);
  if (notas.length !== ids.length) throw bad('Algum Depósito de Faturamento não foi encontrado nesta loja. Atualize a tela.', 404);
  const ruim = notas.find(n => !retiradaPronta(n));
  if (ruim) throw bad(`O Depósito de Faturamento${ruim.deposito_faturamento ? ' ' + ruim.deposito_faturamento : ''} está em StandBy `
   + '(NF-e sem "104-Lote processado"): não entra na retirada.', 409);
  notas.sort((a, b) => String(a.criado_em).localeCompare(String(b.criado_em)));
  const linhas = [];
  for (const n of notas) for (const l of await volumesDaNota(loja, n))
   linhas.push({ ...l, destino:n.destino || '', deposito_faturamento:n.deposito_faturamento || '' });
  await audit(actor, 'romaneio_retirada_imprimir', { depositos:notas.length, romaneios:linhas.length });
  const ultimo = notas[notas.length - 1];
  return { sucesso:true, retirada:{ loja, data:agora(), depositos:notas.map(n => n.deposito_faturamento).filter(Boolean),
   deposito_faturamento:notas.length === 1 ? notas[0].deposito_faturamento || null : null,
   destino:ultimo.destino || null, destino_nome:ultimo.destino_nome || null,
   linhas, total:linhas.reduce((s, l) => s + l.volumes, 0) } };
 }
 // V146: Romaneio do Siga — confirma a senha de login e registra como nota já gerada (só Retirada, sem documentos).
 if (pathname === '/romaneios/siga' && req.method === 'POST') return romaneioSiga(actor, loja, body);
 // V129: ler de novo o Motivo da NF-e no Procfit (Depósito em StandBy ou ainda não verificado).
 if (pathname === '/romaneios/notas/verificar' && req.method === 'POST'){
  const n = (await notasDaLoja(loja, { id:`eq.${id(body.id,'Depósito')}` }, 1))[0];
  if (!n || !['lancada','concluida'].includes(n.situacao)) throw bad('Depósito de Faturamento não encontrado. Atualize a tela.', 404);
  if (ehSiga(n)) throw bad('Romaneio do Siga: a nota já foi gerada no Siga, não há NF-e para verificar no Procfit.', 409);
  try { await db('romaneio_notas', { method:'PATCH', params:{ id:`eq.${n.id}`, loja_id:`eq.${loja}` },
   body:{ nfe_situacao:'verificar', nfe_mensagem:null, nfe_verificar_em:agora() } }); }
  catch (e) { throw sql058(e); }
  return { sucesso:true };
 }
 // V129: apagar o Depósito de Faturamento do site (o Procfit não é mexido); os romaneios dele somem da lista também.
 if (pathname === '/romaneios/notas/apagar' && req.method === 'POST'){
  const notaId = id(body.id, 'Depósito');
  // Enquanto o PC junta ou imprime os documentos dele, não apaga (um PDF só guardado não impede).
  const ocupado = (await impressoesDaLoja(loja)).find(i => ['pendente','coletando','imprimir','imprimindo'].includes(i.situacao) && (i.notas || []).includes(notaId));
  if (ocupado) throw bad('O programa do PC está juntando ou imprimindo os documentos deste Depósito. Espere terminar.', 409);
  let n;
  try { n = await notaMudar(loja, notaId, ['lancada','concluida'], { situacao:'apagada', apagada_em:agora(), apagada_por:actor.id }); }
  catch (e) { throw sql058(e); }
  await db('romaneio_conferencias', { method:'PATCH', params:{ loja_id:`eq.${loja}`, nota_id:`eq.${n.id}` }, body:{ limpo_em:agora(), atualizado_em:agora() } });
  await audit(actor, 'romaneio_deposito_apagar', { deposito_faturamento:n.deposito_faturamento || null, romaneios:n.romaneios?.length || 0 });
  return { sucesso:true };
 }
 // V129: fila offline. pausar:true = o PC fica livre e tudo fica guardado; pausar:false = "Enviar fila ao Conector".
 if (pathname === '/romaneios/fila' && req.method === 'POST'){
  const pausar = body?.pausar === true;
  try { await db('romaneio_agentes', { method:'PATCH', params:{ loja_id:`eq.${loja}` },
   body:{ fila_pausada:pausar, fila_pausada_em:pausar ? agora() : null, fila_pausada_por:pausar ? actor.id : null } }); }
  catch (e) { throw sql058(e); }
  await audit(actor, pausar ? 'romaneio_fila_pausar' : 'romaneio_fila_enviar', {});
  return { sucesso:true, fila_pausada:pausar };
 }
 // V137: "Conferir no PC" (bloquear:false) / "Bloquear o PC de novo" (bloquear:true).
 if (pathname === '/romaneios/bloqueio' && req.method === 'POST'){
  const bloquear = body?.bloquear !== false;
  try { await db('romaneio_agentes', { method:'PATCH', params:{ loja_id:`eq.${loja}` }, body:{ bloqueio_desligado:!bloquear } }); }
  catch (e) { if (e.status === 400) throw bad('Rode a SQL 062 no Supabase para usar o botão "Conferir no PC".', 409); throw e; }
  await audit(actor, bloquear ? 'romaneio_bloqueio_ligar' : 'romaneio_bloqueio_desligar', {});
  return { sucesso:true, bloquear_pc:bloquear };
 }
 // V129/V130: Imprimir documentos (Romaneio Inverso + NF-e de cada romaneio): o PC junta → visualizar → Imprimir.
 if (pathname === '/romaneios/impressoes' && req.method === 'POST') return impressaoPedir(actor, loja, body);
 if (pathname === '/romaneios/impressoes/imprimir' && req.method === 'POST') return impressaoImprimir(actor, loja, body);
 if (pathname === '/romaneios/impressoes/pdf' && req.method === 'GET'){
  const impId = id(query?.get?.('id') ?? query?.id, 'Impressão');
  const imp = await one('romaneio_impressoes', { id:`eq.${impId}`, loja_id:`eq.${loja}`, select:'id,arquivo' });
  if (!imp?.arquivo) throw bad('O PDF ainda não foi juntado pelo programa do PC.', 404);
  return { sucesso:true, url:await linkPdf(imp.arquivo) };
 }
 if (pathname === '/romaneios/impressoes/acao' && req.method === 'POST'){
  const tipo = norm(body.tipo), impId = id(body.id, 'Impressão');
  const de = tipo === 'cancelar' ? ['pendente','erro'] : tipo === 'retomar' ? ['erro'] : null;
  if (!de) throw bad('Ação inválida.', 422);
  const antes = await one('romaneio_impressoes', { id:`eq.${impId}`, loja_id:`eq.${loja}`, select:'id,arquivo' });
  // V131: um PDF juntado nunca é descartado — fica guardado até imprimir (e some 24 h depois). Cancelar só vale
  // para um pedido que ainda não virou PDF. Retomar: com o PDF volta a "pronta"; sem ele, o PC junta de novo.
  if (tipo === 'cancelar' && antes?.arquivo) throw bad('Este PDF já está juntado e fica guardado até você imprimir.', 409);
  const r = await db('romaneio_impressoes', { method:'PATCH', prefer:'return=representation',
   params:{ id:`eq.${impId}`, loja_id:`eq.${loja}`, situacao:`in.(${de.join(',')})` },
   body:{ situacao:tipo === 'cancelar' ? 'cancelada' : antes?.arquivo ? 'pronta' : 'pendente',
    mensagem:tipo === 'cancelar' ? 'Cancelado no site antes de juntar.' : null, progresso:null, atualizado_em:agora() } });
  if (!r?.length) throw bad('Os documentos mudaram de situação. Atualize a tela.', 409);
  return { sucesso:true };
 }
 if (pathname === '/romaneios/notas/retomar' && req.method === 'POST'){
  await notaMudar(loja, body.id, ['erro','gerando'], { situacao:'pendente', mensagem:null });
  return { sucesso:true };
 }
 if (pathname === '/romaneios/notas/cancelar' && req.method === 'POST'){
  const antes = await one('romaneio_notas', { id:`eq.${id(body.id,'Nota')}`, loja_id:`eq.${loja}`, select:'situacao' });
  // Pendente nunca foi ao Procfit; as outras já digitaram algo na Geração de Notas → o PC aperta o X.
  const n = await notaMudar(loja, body.id, ['pendente','erro','gerando','lancada'],
   { situacao:'cancelada', mensagem:antes && antes.situacao !== 'pendente' ? FECHAR_MSG : null });
  await db('romaneio_conferencias', { method:'PATCH', params:{ loja_id:`eq.${loja}`, nota_id:`eq.${n.id}` }, body:{ nota_id:null } });
  await audit(actor, 'romaneio_nota_cancelar', { romaneios:n.romaneios?.length || 0 });
  return { sucesso:true };
 }
 if (pathname === '/romaneios/importar' && req.method === 'POST'){
  return importarRomaneios(actor, loja, body);
 }

 if (pathname === '/romaneios/abrir' && req.method === 'POST'){     // pendente importado → conferência no Procfit
  const c = await conferencia(loja, body.conferencia_id);
  if (c.situacao !== 'pendente') throw bad('Este romaneio não está pendente.', 409);
  return iniciarPendente(actor, loja, c, body.volumes);
 }

 if (pathname === '/romaneios' && req.method === 'POST'){
  const romaneio = norm(body.romaneio), volumes = Number(body.volumes);
  if (!/^\d{1,20}$/.test(romaneio)) throw bad('Informe o número do romaneio (somente números).', 422);
  if (!Number.isInteger(volumes) || volumes < 1 || volumes > 9999) throw bad('Volumes: informe de 1 a 9999.', 422);
  // Digitou o número de um romaneio importado: usa a lista dele (confere o código interno ao bipar).
  const pendente = await one('romaneio_conferencias', { loja_id:`eq.${loja}`, romaneio:`eq.${romaneio}`, situacao:'eq.pendente', limpo_em:'is.null' });
  if (pendente) return iniciarPendente(actor, loja, pendente, volumes);
  await jaEmAndamento(loja, romaneio);
  // V118: com uma conferência no Procfit, o novo romaneio entra na fila (antes era recusado).
  const ativa = await one('romaneio_conferencias', { loja_id:`eq.${loja}`, situacao:`in.(${ATIVAS.join(',')})`, select:'romaneio' });
  const criar = situacao => db('romaneio_conferencias', { method:'POST', prefer:'return=representation',
   body:{ loja_id:loja, romaneio, volumes, criado_por:actor.id, situacao, criado_em:agora() } });
  let criada = null;
  if (!ativa){
   try { criada = await criar('abrindo'); }
   catch (e) { if (!conflitoUnico(e)) throw e; }      // outro celular abriu uma no mesmo instante: vai para a fila
  }
  if (!criada){
   try { criada = await criar(FILA); }
   catch (e) { if (conflitoUnico(e)) throw bad(`O romaneio ${romaneio} já está na fila ou em andamento.`, 409); throw e; }
  }
  const naFila = criada[0].situacao === FILA;
  await audit(actor, 'romaneio_iniciar', { romaneio, volumes, fila:naFila }); await religarBloqueio(loja);
  return { sucesso:true, conferencia:criada[0], fila:naFila };
 }

 if (pathname === '/romaneios/itens' && req.method === 'POST'){
  // V168: o número (seq) do próximo item é buscado junto com a conferência (uma consulta a menos em fila por bipe).
  const confId = id(body.conferencia_id, 'Conferência');
  const ultimoP = ultimoSeqItem(confId).then(v => ({ v }), e => ({ e }));
  return gravarItem(loja, await conferencia(loja, confId), body, actor.id, { ultimoP });
 }

 if (pathname === '/romaneios/itens' && req.method === 'DELETE'){
  const itemId = id(body.id, 'Item');
  // V118: item com erro também sai (para ser bipado de novo); item já lançado no Procfit não.
  const r = await db('romaneio_itens', { method:'PATCH', params:{ id:`eq.${itemId}`, loja_id:`eq.${loja}`, situacao:'in.(pendente,erro)' },
   body:{ situacao:'cancelado', processado_em:agora() }, prefer:'return=representation' });
  if (!r?.length) throw bad('Só dá para retirar um item que ainda não foi lançado no Procfit (Enviando ou Erro).', 409);
  // V118: excluir o item que parou a conferência já a retoma, para o item ser bipado de novo. No próximo lançamento
  // o programa do PC fecha a mensagem do Procfit (Sair) e dá ESC na linha antes.
  const retomada = await retomarSeParada(loja, r[0].conferencia_id);
  return { sucesso:true, retomada };
 }

 if (pathname === '/romaneios/itens/reenviar' && req.method === 'POST'){
  const itemId = id(body.id, 'Item');
  const it = await one('romaneio_itens', { id:`eq.${itemId}`, loja_id:`eq.${loja}`, select:'id,conferencia_id,situacao' });
  if (!it || it.situacao !== 'erro') throw bad('Só itens com erro podem ser reenviados.', 409);
  const c = await conferencia(loja, it.conferencia_id);
  const r = await db('romaneio_itens', { method:'PATCH', params:{ id:`eq.${itemId}`, loja_id:`eq.${loja}`, situacao:'eq.erro' },
   body:{ situacao:'pendente', mensagem:null, processado_em:null }, prefer:'return=representation' });
  if (!r?.length) throw bad('Só itens com erro podem ser reenviados.', 409);
  // V118: a conferência parou por causa deste item: reenviar já retoma (o programa fecha a mensagem com Sair,
  // dá ESC na linha e lança o item de novo; se der erro outra vez, para de novo).
  return { sucesso:true, item:r[0], retomada:await retomarSeParada(loja, c.id) };
 }

 if (pathname === '/romaneios/finalizar' && req.method === 'POST')
  return pedirFinalizacao(loja, await conferencia(loja, body.conferencia_id), actor);
 return romaneiosUsuario2(req, actor, loja, pathname, body, query);
}

/** Pedido de finalização (celular ou, V145, Ctrl+Enter no PC pelo conector — actor null). */
async function pedirFinalizacao(loja, c, actor){
  // V118: na fila ou abrindo, a finalização fica pedida: o programa finaliza logo depois de abrir e lançar os itens.
  // V143: finalização já pedida → diz o que está segurando (antes: "A conferência não está aberta.").
  if (c.finalizar_pedido_em || c.situacao === 'finalizando'){
   const comErro = (await itensDe(c.id)).filter(i => i.situacao === 'erro');
   throw bad(comErro.length
    ? `A finalização já foi pedida e está esperando o item com erro (${comErro.map(i => i.codigo).join(', ')}). Toque em Reenviar, ou lance à mão no Procfit e toque em Excluir: depois o programa finaliza sozinho.`
    : 'A finalização deste romaneio já foi pedida: o programa do PC finaliza assim que lançar os itens.', 409);
  }
  if (![FILA,'abrindo','aberta'].includes(c.situacao)) throw bad(c.situacao === 'erro'
   ? 'O programa parou por um erro: toque em Retomar (ou Excluir/Reenviar no item com erro) antes de finalizar.' : 'A conferência não está aberta.', 409);
  const itens = await itensDe(c.id);
  if (itens.some(i => i.situacao === 'erro')) throw bad('Há item com erro. Reenvie ou retire o item antes de finalizar.', 409);
  // V143: com o programa do PC online, os bipes podem estar guardados nele (bipagem rápida do leitor do PC).
  if (!itens.some(i => ['pendente','lancado'].includes(i.situacao)) && !agenteOnline(await agenteDaLoja(loja)))
   throw bad('Registre pelo menos um item antes de finalizar.', 422);
  const quando = agora();
  await mudar(loja, c.id, [c.situacao], c.situacao === 'aberta' ? { situacao:'finalizando', finalizar_pedido_em:quando } : { finalizar_pedido_em:quando });
  if (actor) await audit(actor, 'romaneio_finalizar_pedido', { romaneio:c.romaneio, antecipado:c.situacao !== 'aberta' });
  await religarBloqueio(loja);
  return { sucesso:true, antecipado:c.situacao !== 'aberta' };
}

async function romaneiosUsuario2(req, actor, loja, pathname, body, query){

 // V128: corrigir um romaneio com Diverg. → volta a ser conferido. O programa do PC abre a conferência que já existe
 // no Procfit (lupa → Consulta pelo romaneio → dois cliques → lápis amarelo → 6 TABs) e daí em diante é igual a uma conferência nova.
 if (pathname === '/romaneios/editar' && req.method === 'POST'){
  const c = await conferencia(loja, body.conferencia_id);
  if (c.situacao !== 'divergencia') throw bad('Só dá para editar um romaneio com Diverg.', 409);
  if (c.nota_id) throw bad('Este romaneio já está numa nota.', 409);
  if (!c.procfit_conferencia) throw bad('Este romaneio não tem o número da conferência do Procfit.', 409);
  await jaEmAndamento(loja, c.romaneio, c.id);
  const ativa = await one('romaneio_conferencias', { loja_id:`eq.${loja}`, situacao:`in.(${ATIVAS.join(',')})`, select:'romaneio' });
  const dados = { editar_procfit:c.procfit_conferencia, editado_em:agora(), procfit_conferencia:null, finalizar_pedido_em:null, mensagem:null };
  const editar = async situacao => {
   try { return await mudar(loja, c.id, ['divergencia'], { ...dados, situacao }); }
   catch (e) { if (e.status === 400) throw bad('Rode a SQL 057 no Supabase para editar romaneios com Diverg.', 409); throw e; }
  };
  let r = null;
  if (!ativa){
   try { r = await editar('abrindo'); }
   catch (e) { if (!conflitoUnico(e)) throw e; }      // outro romaneio abriu no mesmo instante: vai para a fila
  }
  if (!r) r = await editar(FILA);
  await audit(actor, 'romaneio_editar_divergencia', { romaneio:c.romaneio, procfit_conferencia:c.procfit_conferencia, fila:r.situacao === FILA });
  return { sucesso:true, conferencia:r, fila:r.situacao === FILA };
 }

 // V128: alterar o romaneio (Diverg. de item sem estoque ou quantidade errada) na "Transferencia de Produtos entre Estoque".
 if (pathname === '/romaneios/ajustar' && req.method === 'POST'){
  const c = await conferencia(loja, body.conferencia_id);
  if (c.situacao !== 'divergencia') throw bad('Só dá para alterar o romaneio de uma conferência com Diverg.', 409);
  if (['pendente','alterando'].includes(c.ajuste_situacao)) throw bad('Já há uma alteração deste romaneio em andamento.', 409);
  const itens = itensAjuste(body.itens);
  let r;
  try { r = await mudar(loja, c.id, ['divergencia'], { ajuste:itens, ajuste_situacao:'pendente', ajuste_mensagem:null, ajuste_pedido_em:agora(), ajuste_feito_em:null }); }
  catch (e) { if (e.status === 400) throw bad('Rode a SQL 057 no Supabase para alterar romaneios.', 409); throw e; }
  await audit(actor, 'romaneio_ajuste_pedir', { romaneio:c.romaneio, itens:itens.length });
  return { sucesso:true, conferencia:r };
 }
 if (pathname === '/romaneios/ajustar/acao' && req.method === 'POST'){
  const c = await conferencia(loja, body.conferencia_id), tipo = norm(body.tipo);
  const regras = { cancelar:[['pendente','erro','alterado'], 'cancelado'], retomar:[['erro'], 'pendente'], concluir:[['alterado'], 'gravado'] }[tipo];
  if (!regras) throw bad('Ação inválida.', 422);
  if (!regras[0].includes(c.ajuste_situacao)) throw bad('A alteração deste romaneio mudou de situação. Atualize a tela.', 409);
  const r = await db('romaneio_conferencias', { method:'PATCH', prefer:'return=representation',
   params:{ id:`eq.${c.id}`, loja_id:`eq.${loja}`, ajuste_situacao:`eq.${c.ajuste_situacao}` },
   body:{ ajuste_situacao:regras[1], ...(tipo === 'retomar' ? { ajuste_mensagem:null, ajuste_pedido_em:agora() } : {}),
    ...(tipo === 'concluir' ? { ajuste_feito_em:agora() } : {}), atualizado_em:agora() } });
  if (!r?.length) throw bad('A alteração deste romaneio mudou de situação. Atualize a tela.', 409);
  await audit(actor, 'romaneio_ajuste_' + tipo, { romaneio:c.romaneio });
  return { sucesso:true };
 }

 // V128: item a mais → o programa do PC apaga a linha dele no Procfit (botão "-" da aba F2 → OK). Depois é só bipar de novo.
 if (pathname === '/romaneios/itens/apagar' && req.method === 'POST'){
  const itemId = id(body.id, 'Item');
  const it = await one('romaneio_itens', { id:`eq.${itemId}`, loja_id:`eq.${loja}`, select:'id,conferencia_id,situacao,modo' });
  if (!it || it.situacao !== 'lancado') throw bad('Só dá para apagar um item que já está no Procfit.', 409);
  if (it.modo !== 'F2') throw bad('Só itens da aba F2 (EAN e lote) podem ser apagados pelo site. Etiqueta (F1): apague no PC.', 409);
  const c = await conferencia(loja, it.conferencia_id);
  if (![FILA,'abrindo','aberta','erro'].includes(c.situacao)) throw bad('A conferência deste item não está aberta. Toque em Editar no romaneio com Diverg. primeiro.', 409);
  if (c.finalizar_pedido_em) throw bad('A finalização deste romaneio já foi pedida.', 409);
  let r;
  try { r = await db('romaneio_itens', { method:'PATCH', params:{ id:`eq.${itemId}`, loja_id:`eq.${loja}`, situacao:'eq.lancado' },
   body:{ situacao:'apagar', mensagem:null }, prefer:'return=representation' }); }
  catch (e) { if (e.status === 400) throw bad('Rode a SQL 057 no Supabase para apagar itens.', 409); throw e; }
  if (!r?.length) throw bad('O item mudou de situação. Atualize a tela.', 409);
  await audit(actor, 'romaneio_item_apagar', { romaneio:c.romaneio, item:itemId });
  return { sucesso:true, item:r[0] };
 }

 if (pathname === '/romaneios/retomar' && req.method === 'POST'){
  const c = await conferencia(loja, body.conferencia_id);
  if (c.situacao !== 'erro') throw bad('A conferência não está parada por erro.', 409);
  const voltar = !c.procfit_conferencia ? 'abrindo' : c.finalizar_pedido_em ? 'finalizando' : 'aberta';
  await mudar(loja, c.id, ['erro'], { situacao:voltar, mensagem:null });
  return { sucesso:true, situacao:voltar };
 }

 if (pathname === '/romaneios/cancelar' && req.method === 'POST'){
  const c = await conferencia(loja, body.conferencia_id);
  if (c.situacao === 'pendente'){                 // V106: tirar um importado da lista de pendentes
   await mudar(loja, c.id, ['pendente'], { situacao:'cancelada', mensagem:'Pendente cancelado no site (não foi ao Procfit).' });
   await audit(actor, 'romaneio_cancelar_pendente', { romaneio:c.romaneio }); await religarBloqueio(loja);
   return { sucesso:true };
  }
  if (!EM_ANDAMENTO.includes(c.situacao)) throw bad('Esta conferência já terminou.', 409);
  // V115: cancelar não deixa o romaneio "Cancelado": ele volta para os pendentes (com a lista importada, se houver,
  // e sem os itens bipados) para ser conferido de novo. A conferência antiga some do histórico, mas ainda pede o X no Procfit.
  // V118: um romaneio na fila nunca foi ao Procfit: não pede o X.
  const naFila = c.situacao === FILA;
  if (c.editar_procfit){
   // V128: cancelar a correção de um Diverg. → o romaneio volta a ser "Diverg." (não vira pendente).
   // Se já foi ao Procfit, o programa do PC aperta o X (descarta o que não foi gravado na edição).
   await mudar(loja, c.id, [c.situacao], { situacao:'divergencia', procfit_conferencia:c.procfit_conferencia || c.editar_procfit,
    finalizar_pedido_em:null, mensagem:naFila ? 'Edição cancelada na fila (não foi ao Procfit).' : FECHAR_MSG });
   await db('romaneio_itens', { method:'PATCH', params:{ conferencia_id:`eq.${c.id}`, situacao:'in.(pendente,erro)' }, body:{ situacao:'cancelado' } });
   await db('romaneio_itens', { method:'PATCH', params:{ conferencia_id:`eq.${c.id}`, situacao:'eq.apagar' }, body:{ situacao:'lancado' } });
   await audit(actor, 'romaneio_cancelar_edicao', { romaneio:c.romaneio, procfit_conferencia:c.procfit_conferencia || c.editar_procfit }); await religarBloqueio(loja);
   return { sucesso:true, edicao:true };
  }
  await mudar(loja, c.id, [c.situacao], { situacao:'cancelada', mensagem:naFila ? 'Cancelado na fila (não foi ao Procfit).' : FECHAR_MSG, limpo_em:agora() });
  await db('romaneio_itens', { method:'PATCH', params:{ conferencia_id:`eq.${c.id}`, situacao:'in.(pendente,erro)' }, body:{ situacao:'cancelado' } });
  let voltouPendente = true;
  try {
   await db('romaneio_conferencias', { method:'POST', prefer:'return=minimal', body:{ loja_id:loja, romaneio:c.romaneio, volumes:c.volumes || 1,
    situacao:'pendente', criado_por:actor.id, importado:c.importado || null, importado_em:c.importado_em || null, importado_arquivo:c.importado_arquivo || null } });
  } catch (e) { if (e.status !== 409) { voltouPendente = false; throw e; } }   // 409: já há um pendente deste romaneio
  await audit(actor, 'romaneio_cancelar', { romaneio:c.romaneio, procfit_conferencia:c.procfit_conferencia, voltou_pendente:voltouPendente }); await religarBloqueio(loja);
  return { sucesso:true, voltou_pendente:voltouPendente };
 }

 if (pathname === '/romaneios/itens' && req.method === 'GET'){         // V105: ver os itens de qualquer romaneio da loja
  const c = await conferencia(loja, typeof query?.get === 'function' ? query.get('conferencia_id') : query?.conferencia_id);
  return { sucesso:true, conferencia:{ id:c.id, romaneio:c.romaneio, volumes:c.volumes, situacao:c.situacao,
   procfit_conferencia:c.procfit_conferencia, mensagem:c.mensagem, criado_em:c.criado_em, finalizado_em:c.finalizado_em,
   importado:await comEans(c.importado), importado_em:c.importado_em || null, importado_arquivo:c.importado_arquivo || null,
   esperado:c.esperado || null, esperado_em:c.esperado_em || null, nota_id:c.nota_id || null,
   ajuste:c.ajuste || null, ajuste_situacao:c.ajuste_situacao || null }, itens:await itensDe(c.id) };
 }

 if (pathname === '/romaneios/limpar' && req.method === 'POST'){
  // V105: {situacao:'cancelada'} limpa só os cancelados; sem situação, todos os feitos.
  const so = norm(body?.situacao);
  if (so && !FEITAS.includes(so) && so !== 'pendente') throw bad('Situação inválida para limpar.', 422);
  // V161: os invalidados têm botão próprio (Apagar), não saem com o "Limpar".
  const r = await db('romaneio_conferencias', { method:'PATCH', params:{ loja_id:`eq.${loja}`, situacao:so ? `eq.${so}` : `in.(${FEITAS.join(',')})`, limpo_em:'is.null', or:SEM_INVALIDO },
   body:{ limpo_em:agora() }, prefer:'return=representation' });
  await audit(actor, 'romaneio_limpar', { quantidade:r?.length || 0, situacao:so || 'feitos' });
  return { sucesso:true, limpos:r?.length || 0 };
 }

 // V161: invalidar um romaneio pendente, com a observação do que aconteceu (fica numa lista para mandar por e-mail).
 if (pathname === '/romaneios/invalidar' && req.method === 'POST'){
  const obs = norm(body?.observacao);
  if (obs.length < 3) throw bad('Escreva o que aconteceu com o romaneio (pelo menos 3 letras).', 422);
  if (obs.length > 600) throw bad('Observação longa demais (até 600 caracteres).', 422);
  const c = await conferencia(loja, body?.conferencia_id);
  if (c.situacao !== 'pendente') throw bad('Só dá para invalidar um romaneio pendente.', 409);
  const em = agora();
  await mudar(loja, c.id, ['pendente'], { situacao:'cancelada',
   mensagem:INVALIDO + JSON.stringify({ obs, por:norm(actor?.nome).slice(0, 80) || null, em }) });
  await audit(actor, 'romaneio_invalidar', { romaneio:c.romaneio, observacao:obs });
  return { sucesso:true };
 }
 // V161: apagar invalidados (depois de mandar por e-mail): ids = só esses; sem ids = todos.
 if (pathname === '/romaneios/invalidados/apagar' && req.method === 'POST'){
  const ids = Array.isArray(body?.ids) ? body.ids.map(x => id(x, 'Romaneio')) : null;
  if (ids && !ids.length) throw bad('Escolha pelo menos um romaneio.', 422);
  if (ids && ids.length > 500) throw bad('Romaneios demais de uma vez (máx. 500).', 422);
  const r = await db('romaneio_conferencias', { method:'PATCH', prefer:'return=representation',
   params:{ loja_id:`eq.${loja}`, situacao:'eq.cancelada', mensagem:'like.INVALIDADO*', limpo_em:'is.null', ...(ids ? { id:`in.(${ids.join(',')})` } : {}) },
   body:{ limpo_em:agora() } });
  await audit(actor, 'romaneio_invalidados_apagar', { quantidade:r?.length || 0 });
  return { sucesso:true, apagados:r?.length || 0 };
 }

 if (pathname === '/romaneios/login' && req.method === 'POST'){        // V117: senha do Procfit pedida pelo programa do PC
  const usuario = norm(body?.usuario), senha = typeof body?.senha === 'string' ? body.senha : '';
  if (!usuario || usuario.length > 60) throw bad('Informe o usuário do Procfit (até 60 caracteres).', 422);
  if (!senha || senha.length > 100 || /[\u0000-\u001f]/.test(senha)) throw bad('Informe a senha do Procfit (até 100 caracteres).', 422);
  const a = await one('romaneio_agentes', { loja_id:`eq.${loja}`, select:'login_pedido_em' });
  if (!recente(a?.login_pedido_em, LOGIN_PEDIDO_MS)) throw bad('O programa do PC não está pedindo o login do Procfit agora.', 409);
  await db('romaneio_agentes', { method:'PATCH', params:{ loja_id:`eq.${loja}` },
   body:{ login_senha:cifrarLogin({ usuario, senha }), login_senha_em:agora(), login_mensagem:null } });
  await audit(actor, 'romaneio_login_procfit', { usuario });
  return { sucesso:true };
 }
 if (pathname === '/romaneios/login/cancelar' && req.method === 'POST'){
  await db('romaneio_agentes', { method:'PATCH', params:{ loja_id:`eq.${loja}` }, body:LOGIN_LIMPO });
  return { sucesso:true };
 }

 // V170: Configurações → Conector: chaves em uso (sem mostrar nenhuma chave).
 if (pathname === '/romaneios/agente/chaves' && req.method === 'GET'){
  const ag = await one('romaneio_agentes', { loja_id:`eq.${loja}`, select:'ultimo_contato,versao' });
  let chaves = null;
  try { chaves = await db('agente_chaves', { params:{ loja_id:`eq.${loja}`, select:'id,criado_em,ultimo_uso,versao,usuarios(nome)', order:'criado_em.desc' } }); }
  catch (e) { if (!/agente_chaves/.test(String(e.message))) throw e; }
  return { sucesso:true, loja, max:MAX_CHAVES_CONECTOR, sql074:chaves !== null,
   conector:{ ultimo_contato:ag?.ultimo_contato || null, versao:ag?.versao || null,
    online:!!ag?.ultimo_contato && Date.now() - Date.parse(ag.ultimo_contato) < 90000 },
   chaves:(chaves || []).map(c => ({ id:c.id, criado_em:c.criado_em, ultimo_uso:c.ultimo_uso, versao:c.versao, criado_por:c.usuarios?.nome || '' })) };
 }
 if (pathname === '/romaneios/agente/chaves/apagar' && req.method === 'POST'){
  if (actor.perfil !== 'admin') throw bad('Só o administrador da loja apaga chaves do Conector.', 403);
  const id = norm(body.id);
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw bad('Chave inválida.', 422);
  const k = await one('agente_chaves', { id:`eq.${id}`, loja_id:`eq.${loja}`, select:'token_hash' });
  if (!k) throw bad('Chave não encontrada.', 404);
  await db('agente_chaves', { method:'DELETE', params:{ id:`eq.${id}`, loja_id:`eq.${loja}` }, prefer:'return=minimal' });
  // Se era a chave guardada também em romaneio_agentes, troca por um hash que nenhuma chave gera.
  await db('romaneio_agentes', { method:'PATCH', params:{ loja_id:`eq.${loja}`, token_hash:`eq.${k.token_hash}` },
   body:{ token_hash:sha(randomBytes(32).toString('hex') + ':apagada') }, prefer:'return=minimal' });
  await audit(actor, 'conector_apagar_chave', { id });
  return { sucesso:true };
 }
 if (pathname === '/romaneios/agente/chave' && req.method === 'POST'){
  // V170: com a SQL 074, a chave nova não derruba as outras (até 5 por loja). Sem ela, funciona como antes.
  try {
   const { token, apagadas } = await novaChaveAgente(loja, actor);
   return { sucesso:true, chave:token, aviso:'Copie agora: a chave não será mostrada de novo. As outras chaves continuam valendo (até 5 por loja'
    + (apagadas ? `; ${apagadas} chave(s) sem uso foram apagadas` : '') + ').' };
  } catch (e) { if (e.status !== 409) throw e; }
  const token = randomBytes(32).toString('hex');
  await db('romaneio_agentes', { method:'POST', params:{ on_conflict:'loja_id' }, prefer:'resolution=merge-duplicates,return=minimal',
   body:{ loja_id:loja, token_hash:sha(token), criado_por:actor.id, criado_em:agora(), ultimo_contato:null } });
  await audit(actor, 'romaneio_agente_nova_chave', { chave_anterior_invalida:true });
  return { sucesso:true, chave:token, aviso:'Copie agora: a chave não será mostrada de novo. A chave anterior deixou de funcionar.' };
 }

 throw bad('Rota de romaneio não implementada.', 404);
}

// ---------------------------------------------------------------- programa ponte (PC da loja)
export async function autenticarAgente(req){
 const token = String(req.headers['x-agente-token'] || '').trim();
 if (!/^[a-f0-9]{64}$/i.test(token)) throw bad('Chave do programa ausente.', 401);
 const hash = sha(token.toLowerCase());
 const versao = norm(req.headers['x-agente-versao']).slice(0, 40) || null;
 // V170: até 5 chaves por loja (agente_chaves). Sem a SQL 074 continua valendo só a chave de romaneio_agentes.
 let chave = null;
 try { chave = await one('agente_chaves', { token_hash:`eq.${hash}`, select:'id,loja_id,ultimo_uso' }); }
 catch (e) { if (e.status === 401 || e.status === 403) throw e; }
 // A chave mais nova também fica em romaneio_agentes (vale sem a SQL 074). Apagar essa chave no site troca o hash de
 // romaneio_agentes por um que não corresponde a chave nenhuma, então uma chave apagada para na hora.
 const a = chave ? await one('romaneio_agentes', { loja_id:`eq.${chave.loja_id}`, select:'loja_id,ultimo_contato' }).catch(() => null)
  : await one('romaneio_agentes', { token_hash:`eq.${hash}`, select:'loja_id,ultimo_contato' });
 if (!chave && !a) throw bad('Chave do programa inválida. Baixe o Conector de novo no Painel Conferente → Configurações.', 401);
 const loja = chave ? chave.loja_id : a.loja_id;
 if (chave && (!chave.ultimo_uso || Date.now() - Date.parse(chave.ultimo_uso) > 60000)){
  try { await db('agente_chaves', { method:'PATCH', params:{ id:`eq.${chave.id}` }, body:{ ultimo_uso:agora(), ...(versao ? { versao } : {}) } }); }
  catch (e) { console.warn('Uso da chave do Conector não registrado:', e.message); }
 }
 if (a && (!a.ultimo_contato || Date.now() - Date.parse(a.ultimo_contato) > 5000)){
  try { await db('romaneio_agentes', { method:'PATCH', params:{ loja_id:`eq.${loja}` }, body:{ ultimo_contato:agora(), ...(versao ? { versao } : {}) } }); }
  catch (e) { console.warn('Contato do programa ponte não registrado:', e.message); }
 }
 return loja;
}

export const MAX_CHAVES_CONECTOR = 5;
/** V170: chave nova do Conector. Até 5 por loja; passando disso, apaga a que está há mais tempo sem uso.
 * A linha de romaneio_agentes (estado dos romaneios da loja) continua uma só e passa a ter a chave nova. */
export async function novaChaveAgente(loja, actor){
 const token = randomBytes(32).toString('hex'), hash = sha(token);
 try {
  await db('agente_chaves', { method:'POST', prefer:'return=minimal', body:{ loja_id:loja, token_hash:hash, criado_por:actor.id || null, criado_em:agora() } });
 } catch (e) {
  if (/agente_chaves/.test(String(e.message))) throw bad('Rode a SQL 074 no Supabase para baixar o Conector com chave.', 409);
  throw e;
 }
 const todas = await db('agente_chaves', { params:{ loja_id:`eq.${loja}`, select:'id,criado_em,ultimo_uso,token_hash' } }) || [];
 const uso = c => Date.parse(c.ultimo_uso || c.criado_em) || 0;
 const sobrando = todas.filter(c => c.token_hash !== hash).sort((x, y) => uso(x) - uso(y));
 const apagar = sobrando.slice(0, Math.max(0, todas.length - MAX_CHAVES_CONECTOR));
 for (const c of apagar) await db('agente_chaves', { method:'DELETE', params:{ id:`eq.${c.id}` }, prefer:'return=minimal' });
 await db('romaneio_agentes', { method:'POST', params:{ on_conflict:'loja_id' }, prefer:'resolution=merge-duplicates,return=minimal',
  body:{ loja_id:loja, token_hash:hash, criado_por:actor.id || null, criado_em:agora() } });
 await audit(actor, 'conector_nova_chave', { chaves_apagadas:apagar.length });
 return { token, apagadas:apagar.length };
}

/** V128: lista da alteração do romaneio. Cada produto (código do Procfit) uma vez; qtde_nova 0 = excluir a linha. */
export function itensAjuste(lista){
 if (!Array.isArray(lista) || !lista.length) throw bad('Escolha pelo menos um produto para alterar.', 422);
 if (lista.length > 300) throw bad('Produtos demais numa alteração (máx. 300).', 422);
 const vistos = new Set();
 return lista.map(x => {
  const produto = codigoInterno(x?.produto);
  if (!produto) throw bad(`Código de produto inválido: ${String(x?.produto ?? '').slice(0, 30)}.`, 422);
  if (vistos.has(produto)) throw bad(`O produto ${produto} aparece duas vezes.`, 422);
  vistos.add(produto);
  const qtde_nova = Number(x?.qtde_nova), qtde_atual = Number(x?.qtde_atual);
  if (!Number.isInteger(qtde_nova) || qtde_nova < 0 || qtde_nova > 999999) throw bad(`Quantidade certa inválida no produto ${produto} (0 a 999999).`, 422);
  if (Number.isFinite(qtde_atual) && qtde_nova === qtde_atual) throw bad(`O produto ${produto} já está com ${qtde_nova} no romaneio.`, 422);
  return { produto, descricao:norm(x?.descricao).slice(0, 200), qtde_atual:Number.isFinite(qtde_atual) ? qtde_atual : null, qtde_nova };
 });
}

/** Linha (1 = primeira) do item na grade F2 do Procfit: os itens F2 que estão lá, na ordem em que foram lançados. */
export function linhaNaGrade(itens, itemId){
 const naGrade = itens.filter(i => i.modo === 'F2' && ['lancado','apagar'].includes(i.situacao)).sort((a, b) => a.seq - b.seq);
 const n = naGrade.findIndex(i => i.id === itemId);
 return n < 0 ? null : n + 1;
}

/** Decide o que o programa deve fazer agora, na ordem: abrir → apagar → itens pendentes → finalizar. */
export function proximaAcao(conf, itens){
 if (!conf || !['abrindo','aberta','finalizando'].includes(conf.situacao)) return { acao:'nada' };
 const c = { id:conf.id, romaneio:conf.romaneio, volumes:conf.volumes, procfit_conferencia:conf.procfit_conferencia };
 // V128: correção de um Diverg.: abre a conferência que já existe no Procfit (lupa/Consulta + lápis) em vez de uma nova.
 // V133: sem lista do romaneio (não importado), o PC lê os itens na Transferência antes de abrir a conferência.
 if (conf.situacao === 'abrindo') return { acao:'abrir', conferencia:{ ...c, ...(conf.editar_procfit ? { editar:true, editar_procfit:conf.editar_procfit } : {}),
  ...(!conf.editar_procfit && !(Array.isArray(conf.importado) && conf.importado.length) ? { puxar_itens:true } : {}) } };
 // V128: item a mais → apaga a linha dele na grade F2 antes de lançar os próximos.
 const apagar = itens.filter(i => i.situacao === 'apagar').sort((a, b) => a.seq - b.seq)[0];
 if (apagar) return { acao:'apagar', conferencia:{ ...c, editar:!!conf.editar_procfit }, item:{ ...apagar, linha:linhaNaGrade(itens, apagar.id) } };
 const pendente = itens.filter(i => i.situacao === 'pendente').sort((a, b) => a.seq - b.seq)[0];
 if (pendente) return { acao:'item', conferencia:c, item:pendente };
 if (conf.situacao === 'finalizando' && !itens.some(i => i.situacao === 'erro')) return { acao:'finalizar', conferencia:{ ...c, editar:!!conf.editar_procfit } };
 return { acao:'nada' };
}

function esperadoValido(lista){
 if (lista === undefined) return undefined;
 if (!Array.isArray(lista) || lista.length > 2000) throw bad('Lista do Diverg. inválida.', 422);
 // V141: o mesmo produto em mais de uma linha (lotes diferentes) vira uma linha só, com as quantidades somadas.
 const m = new Map();
 for (const x of lista){
  const produto = norm(x?.produto).slice(0, 30), k = codigoInterno(produto) || produto;
  const qtde = Number(x?.qtde) || 0, conf = Number(x?.conf) || 0, ja = m.get(k);
  if (ja){ ja.qtde += qtde; ja.conf += conf; if (!ja.descricao) ja.descricao = norm(x?.descricao).slice(0, 200); }
  else m.set(k, { produto, descricao:norm(x?.descricao).slice(0, 200), qtde, conf });
 }
 return [...m.values()];
}

/** V163: o Conector só conhece a ação cadastrar_produto a partir da v9.3 (versão no cabeçalho x-agente-versao). */
export function conheceCadastro(versao){
 const m = /(\d+)\.(\d+)/.exec(String(versao || ''));
 return !!m && (Number(m[1]) > 9 || (Number(m[1]) === 9 && Number(m[2]) >= 3));
}
async function proximoAgente(loja, { cadastro = false } = {}){
  const proxCadastro = () => cadastro ? proximoCadastro(loja) : null;
  // V129: fila offline — o site guarda tudo e o PC fica livre até "Enviar fila ao Conector".
  if (await filaPausada(loja)) return { sucesso:true, acao:'nada', ativa:false, fila_pausada:true };
  // V110: primeiro o X de um cancelamento recente (antes de abrir outra conferência por cima).
  // V128: edição de Diverg. cancelada volta a "divergencia" e também pede o X.
  const fConf = await one('romaneio_conferencias', { loja_id:`eq.${loja}`, situacao:'in.(cancelada,divergencia)', mensagem:`eq.${FECHAR_MSG}`,
   atualizado_em:`gte.${desde()}`, order:'atualizado_em.asc', select:'id,romaneio' });
  if (fConf) return { sucesso:true, acao:'fechar', ativa:false, fechar:{ alvo:'conferencia', id:fConf.id, romaneio:fConf.romaneio } };
  const fNota = await one('romaneio_notas', { loja_id:`eq.${loja}`, situacao:'eq.cancelada', mensagem:`eq.${FECHAR_MSG}`,
   atualizado_em:`gte.${desde()}`, order:'atualizado_em.asc', select:'id' });
  if (fNota) return { sucesso:true, acao:'fechar', ativa:false, fechar:{ alvo:'nota', id:fNota.id } };
  let conf = await one('romaneio_conferencias', { loja_id:`eq.${loja}`, situacao:`in.(${ATIVAS.join(',')})`, order:'criado_em.asc' });
  // V139: sem Conferência de Romaneio (Checkout) em andamento, a Conferência de Transferência vem antes da fila,
  // das alterações, notas e impressões (o PC trabalha numa coisa de cada vez).
  if (!conf){
   const t = await proximoTransfAgente(loja);
   if (t){
    // V163: Conferência de Transferência parada esperando bipe → o PC aproveita para cadastrar o produto sem cadastro.
    if (t.acao === 'nada' && !t.pausado){ const cad = await proxCadastro(); if (cad) return { sucesso:true, ...t, acao:'cadastrar_produto', produto:cad }; }
    return { sucesso:true, ...t };
   }
  }
  if (!conf){
   // V118: nada no Procfit → o mais antigo da fila passa a "abrindo" (antes da nota: romaneio tem prioridade).
   const prox = await one('romaneio_conferencias', { loja_id:`eq.${loja}`, situacao:`eq.${FILA}`, order:'criado_em.asc' });
   if (prox){
    try { conf = await mudar(loja, prox.id, [FILA], { situacao:'abrindo', mensagem:null }); }
    catch (e) { if (e.status !== 409) throw e; return { sucesso:true, acao:'nada', ativa:true }; }   // outra consulta já abriu
   }
  }
  // V103: "ativa" diz ao programa se ainda há conferência em andamento (ele bloqueia o PC enquanto houver).
  if (!conf){
   // V128: sem conferência no Procfit, a alteração de romaneio pedida vai para a "Transferencia de Produtos entre Estoque".
   let aj = null;
   try { aj = await one('romaneio_conferencias', { loja_id:`eq.${loja}`, ajuste_situacao:'eq.pendente', order:'ajuste_pedido_em.asc', select:'id,romaneio,ajuste,procfit_conferencia' }); }
   catch (e) { if (e.status !== 400) throw e; }                    // antes da SQL 057
   if (aj) return { sucesso:true, acao:'ajuste', ativa:false,
    ajuste:{ id:aj.id, romaneio:aj.romaneio, procfit_conferencia:aj.procfit_conferencia || null, itens:aj.ajuste || [] } };
   // V108: sem conferência em andamento, a nota na fila vai para a tela de Geração de Notas.
   const nota = await one('romaneio_notas', { loja_id:`eq.${loja}`, situacao:'eq.pendente', order:'criado_em.asc', select:'id,romaneios' });
   if (nota) return { sucesso:true, acao:'nota', ativa:false, nota };
   // V129: Imprimir documentos pedido no site; depois, ler o Motivo da NF-e dos Depósitos a verificar.
   const imp = await proximaImpressao(loja);
   if (imp) return { sucesso:true, ativa:false, ...imp };
   const ver = await proximaVerificacao(loja);
   if (ver) return { sucesso:true, acao:'verificar_nfe', ativa:false, verificar:ver };
   // V163: produto bipado sem cadastro no site → o PC busca no Cadastro de Produtos do Procfit.
   const cad = await proxCadastro();
   if (cad) return { sucesso:true, acao:'cadastrar_produto', ativa:false, produto:cad };
   // V160: PC livre → busca no Procfit os itens dos romaneios pendentes importados sem lista (o que tiver menor prioridade).
   const sem = await proximoSemItens(loja);
   if (sem) return { sucesso:true, acao:'itens_pendente', ativa:false, pendente:sem };
   return { sucesso:true, acao:'nada', ativa:false };
  }
  if (conf.situacao === 'erro') return { sucesso:true, acao:'nada', ativa:true, pausado:true, mensagem:conf.mensagem };
  const itens = conf.situacao === 'abrindo' ? [] : await itensDe(conf.id);
  // V138: conferencia_ativa — o PC precisa saber qual conferência está aberta mesmo sem item (bloquear e sincronizar).
  const conferencia_ativa = { id:conf.id, romaneio:conf.romaneio, procfit_conferencia:conf.procfit_conferencia || null, situacao:conf.situacao };
  const prox = proximaAcao(conf, itens);
  // V163: conferência aberta esperando bipe → o PC aproveita para cadastrar o produto sem cadastro (volta à conferência depois).
  if (prox.acao === 'nada' && conf.situacao === 'aberta'){
   const cad = await proxCadastro();
   if (cad) return { sucesso:true, ativa:true, acao:'cadastrar_produto', produto:cad, conferencia_ativa };
  }
  return { sucesso:true, ativa:true, ...prox, conferencia_ativa };
}

/* V160: romaneios pendentes sem lista (importados só pelo número). O PC lê os itens na Transferência do Procfit quando
 * está livre. Sem coluna nova: um erro fica na mensagem do pendente (com ITENS_ERRO na frente) e só tenta de novo depois
 * de ITENS_REPETIR_MS. */
export const ITENS_ERRO = 'Itens não lidos no Procfit: ';
export const ITENS_REPETIR_MS = 30 * 60000;
export async function proximoSemItens(loja){
 const antes = new Date(Date.now() - ITENS_REPETIR_MS).toISOString();
 return one('romaneio_conferencias', { loja_id:`eq.${loja}`, situacao:'eq.pendente', importado:'is.null', limpo_em:'is.null',
  or:`(mensagem.is.null,atualizado_em.lt.${antes})`, order:'criado_em.asc', select:'id,romaneio' });
}

/** V160: há algo na frente da busca dos itens dos pendentes (o PC deve parar a leitura e voltar depois)? Só leitura. */
export async function temAcaoNaFrente(loja){
 if (await filaPausada(loja)) return 'fila pausada no site';
 const tenta = p => p.catch(e => { if (e.status === 400 || e.status === 404) return null; throw e; });   // tabelas/colunas antigas
 const [fConf, fNota, conf, transf, ajuste, nota, imp, ver] = await Promise.all([
  one('romaneio_conferencias', { loja_id:`eq.${loja}`, situacao:'in.(cancelada,divergencia)', mensagem:`eq.${FECHAR_MSG}`, atualizado_em:`gte.${desde()}`, select:'id' }),
  one('romaneio_notas', { loja_id:`eq.${loja}`, situacao:'eq.cancelada', mensagem:`eq.${FECHAR_MSG}`, atualizado_em:`gte.${desde()}`, select:'id' }),
  one('romaneio_conferencias', { loja_id:`eq.${loja}`, situacao:`in.(${EM_ANDAMENTO.join(',')})`, select:'id' }),
  proximoTransfAgente(loja),
  tenta(one('romaneio_conferencias', { loja_id:`eq.${loja}`, ajuste_situacao:'eq.pendente', select:'id' })),
  one('romaneio_notas', { loja_id:`eq.${loja}`, situacao:'eq.pendente', select:'id' }),
  tenta(one('romaneio_impressoes', { loja_id:`eq.${loja}`, situacao:'in.(imprimir,pendente)', select:'id' })),
  proximaVerificacao(loja)
 ]);
 if (fConf || fNota) return 'cancelamento no site';
 if (conf) return 'conferência de romaneio';
 if (transf) return 'conferência de transferência';
 if (ajuste) return 'alteração de romaneio';
 if (nota) return 'geração de nota';
 if (imp) return 'impressão de documentos';
 if (ver) return 'verificação de NF-e';
 return null;
}

/** V133/V160: descrição do catálogo para a lista lida na grade (que traz só código e quantidade). */
async function comDescricoes(itens){
 const desc = new Map();
 const cods = [...new Set(itens.map(x => x.codigo_interno))];
 const variantes = [...new Set(cods.flatMap(k => [k, ...Array.from({ length:Math.max(0, 8 - k.length) }, (_, n) => k.padStart(k.length + n + 1, '0'))]))];
 for (let i = 0; i < variantes.length; i += 65)
  for (const p of await rows('produtos', { codigo_interno:`in.(${variantes.slice(i, i + 65).join(',')})`, select:'codigo_interno,descricao' }, 300, 5))
   if (p.descricao && !desc.has(codigoInterno(p.codigo_interno))) desc.set(codigoInterno(p.codigo_interno), norm(p.descricao).slice(0, 200));
 return itens.map(x => ({ ...x, descricao:x.descricao || desc.get(x.codigo_interno) || '' }));
}

/** V138: itens lançados direto no Procfit (com "Conferir no PC"): o Diverg. lido no PC diz o conferido de cada produto;
 * o que passar do que o site já lançou vira item "lançado no PC". Devolve { adicionados, a_menos }. */
export function itensDoPc(esperado, itens){
 const noSite = new Map();
 for (const i of itens) if (['lancado','apagar'].includes(i.situacao) && i.codigo_interno){
  const k = codigoInterno(i.codigo_interno); noSite.set(k, (noSite.get(k) || 0) + Number(i.quantidade || 0));
 }
 const adicionados = [], a_menos = [];
 for (const e of esperado){
  const k = codigoInterno(e.produto); if (!k) continue;
  const dif = Math.round(Number(e.conf || 0) - (noSite.get(k) || 0));
  if (dif > 0) adicionados.push({ codigo_interno:k, descricao:e.descricao || null, quantidade:dif });
  else if (dif < 0) a_menos.push({ codigo_interno:k, quantidade:-dif });
 }
 return { adicionados, a_menos };
}

export async function romaneiosAgente(req, pathname, body){
 const loja = await autenticarAgente(req);
 if (pathname === '/agente/romaneios/transf' && req.method === 'POST') return transfAgente(loja, pathname, body);   // V139
 if (pathname === '/agente/romaneios/proximo' && req.method === 'GET'){
  // V137: toda resposta leva bloquear_pc ("Conferir no PC" no site desliga o bloqueio de teclado/mouse).
  const [r, bloquear_pc] = await Promise.all([proximoAgente(loja, { cadastro:conheceCadastro(req.headers?.['x-agente-versao']) }), bloquearPc(loja)]);
  return { ...r, bloquear_pc };
 }
 // V117: login do Procfit. POST etapa=pedir (mostra o quadro no site) | fim (apaga o pedido); GET busca a senha uma única vez.
 if (pathname === '/agente/romaneios/login' && req.method === 'POST'){
  const etapa = norm(body?.etapa);
  if (etapa === 'pedir'){
   await db('romaneio_agentes', { method:'PATCH', params:{ loja_id:`eq.${loja}` }, body:{ ...LOGIN_LIMPO, login_pedido_em:agora(),
    login_usuario:norm(body?.usuario).slice(0, 60) || null, login_mensagem:norm(body?.mensagem).slice(0, 300) || null } });
   return { sucesso:true };
  }
  if (etapa !== 'fim') throw bad('Etapa inválida.', 422);
  await db('romaneio_agentes', { method:'PATCH', params:{ loja_id:`eq.${loja}` }, body:LOGIN_LIMPO });
  return { sucesso:true };
 }
 if (pathname === '/agente/romaneios/login' && req.method === 'GET'){
  const a = await one('romaneio_agentes', { loja_id:`eq.${loja}`, select:'login_pedido_em,login_senha,login_senha_em' });
  if (!recente(a?.login_pedido_em, LOGIN_PEDIDO_MS)) return { sucesso:true, pedido:false };
  if (!a.login_senha) return { sucesso:true, pedido:true, senha:null };
  // Uma busca só: apaga a senha (só se ainda for a mesma) antes de devolver.
  const apagou = await db('romaneio_agentes', { method:'PATCH', prefer:'return=representation',
   params:{ loja_id:`eq.${loja}`, login_senha_em:`eq.${a.login_senha_em}` }, body:{ login_senha:null, login_senha_em:null } });
  if (!apagou?.length || !recente(a.login_senha_em, LOGIN_SENHA_MS)) return { sucesso:true, pedido:true, senha:null };
  const { usuario, senha } = decifrarLogin(a.login_senha);
  return { sucesso:true, pedido:true, usuario, senha };
 }
 if (pathname === '/agente/romaneios/fechado' && req.method === 'POST'){  // V110: X apertado (ou não) no Procfit
  const alvo = norm(body.alvo), mensagem = norm(body.mensagem).slice(0, 900);
  if (!['conferencia','nota'].includes(alvo)) throw bad('Alvo inválido.', 422);
  const tabela = alvo === 'nota' ? 'romaneio_notas' : 'romaneio_conferencias';
  const texto = body.sucesso === true ? `Cancelado no site; X apertado no Procfit.${mensagem ? ' ' + mensagem : ''}`
   : `Cancelado no site, mas o programa do PC não apertou o X: ${mensagem || 'motivo não informado'}. Confira o Procfit.`;
  await db(tabela, { method:'PATCH', params:{ id:`eq.${id(body.id, 'Identificador')}`, loja_id:`eq.${loja}`,
   situacao:alvo === 'nota' ? 'eq.cancelada' : 'in.(cancelada,divergencia)', mensagem:`eq.${FECHAR_MSG}` },
   body:{ mensagem:texto, atualizado_em:agora() } });
  return { sucesso:true };
 }
 if (pathname === '/agente/romaneios/ajuste' && req.method === 'POST'){   // V128: etapa = inicio | fim
  const etapa = norm(body.etapa), mensagem = norm(body.mensagem).slice(0, 1000) || null, confId = id(body.id, 'Romaneio');
  const de = etapa === 'inicio' ? ['pendente'] : etapa === 'fim' ? ['alterando','pendente'] : null;
  if (!de) throw bad('Etapa inválida.', 422);
  const para = etapa === 'inicio' ? { ajuste_situacao:'alterando', ajuste_mensagem:null }
   : body.sucesso === true ? { ajuste_situacao:body.gravado === true ? 'gravado' : 'alterado', ajuste_feito_em:agora(),
     ajuste_mensagem:mensagem || (body.gravado === true ? 'Romaneio alterado e gravado no Procfit.' : 'Romaneio alterado no Procfit: confira e grave (✓).') }
   : { ajuste_situacao:'erro', ajuste_mensagem:mensagem || 'O programa parou sem detalhar o motivo.' };
  // V128: depois de gravar, o programa relê o Diverg. na Conferência de Rom. (lupa, sem lápis). Sem diferença = Finalizado.
  const esperado = etapa === 'fim' && body.sucesso === true ? esperadoValido(body.esperado) : null;
  const conf = esperado ? { esperado, esperado_em:agora(), ...(body.divergencia === false ? { situacao:'finalizada', finalizado_em:agora() } : {}) } : {};
  const r = await db('romaneio_conferencias', { method:'PATCH', prefer:'return=representation',
   params:{ id:`eq.${confId}`, loja_id:`eq.${loja}`, ajuste_situacao:`in.(${de.join(',')})` }, body:{ ...para, ...conf, atualizado_em:agora() } });
  if (!r?.length) throw bad('A alteração mudou de situação (cancelada no site?).', 409);
  return { sucesso:true };
 }
 if (pathname === '/agente/romaneios/nota' && req.method === 'POST'){     // V108: etapa = inicio | fim
  const etapa = norm(body.etapa), mensagem = norm(body.mensagem).slice(0, 1000) || null;
  if (etapa === 'inicio'){ await notaMudar(loja, body.nota_id, ['pendente'], { situacao:'gerando', mensagem:null }); return { sucesso:true }; }
  if (etapa !== 'fim') throw bad('Etapa inválida.', 422);
  if (body.sucesso === true){
   // V122: o programa v8.16 marca "Processar S/N" e grava (Ctrl+G) sozinho → a nota já fica Concluída.
   const gravada = body.gravada === true;
   await notaMudar(loja, body.nota_id, ['gerando'], { situacao:gravada ? 'concluida' : 'lancada', lancada_em:agora(), ...(gravada ? { concluida_em:agora() } : {}),
    mensagem:mensagem || (gravada ? 'Nota gravada no Procfit (Ctrl+G).' : 'Romaneios lançados na Geração de Notas. Finalize a nota manualmente no Procfit.') });
   // V122: Depósito Faturamento e Empresa Destino lidos no Procfit (para a Retirada de Loja). Sem a SQL 055, só não grava.
   const extra = dadosRetirada(body);
   if (Object.keys(extra).length){
    try { await db('romaneio_notas', { method:'PATCH', params:{ id:`eq.${id(body.nota_id,'Nota')}`, loja_id:`eq.${loja}` }, body:extra }); }
    catch (e) { console.warn('[Retirada] não gravei o depósito/destino da nota:', String(e?.message).slice(0, 140)); }
   }
   if (gravada) await nfeVerificar(loja, id(body.nota_id,'Nota'), NFE_ESPERA_MS);   // V129: lê o Motivo ~1 min depois
  }
  else await notaMudar(loja, body.nota_id, ['gerando','pendente'], { situacao:'erro', mensagem:mensagem || 'O programa parou sem detalhar o motivo.' });
  return { sucesso:true };
 }
 // V143: leitor de código de barras do PC (capturado pelo conector com o PC bloqueado): 1 unidade, sem lote.
 // conferir:true só confere o código (a bipagem rápida guarda no PC); final:true é o envio na finalização.
 if (pathname === '/agente/romaneios/bipe' && req.method === 'POST'){
  const envioFinal = body?.final === true;
  const c = envioFinal ? await conferencia(loja, body?.conferencia_id) : await conferenciaDoPc(loja, body?.conferencia_id);
  const quantidade = envioFinal ? Number(body?.quantidade) : 1;
  if (body?.conferir === true){
   const v = await validarItem(c, { codigo:body?.codigo, quantidade:1 });
   return { sucesso:true, conferencia_id:c.id, romaneio:c.romaneio, item:{ codigo:v.codigo, modo:v.modo, codigo_interno:v.codigo_interno, descricao:v.descricao } };
  }
  const r = await gravarItem(loja, c, { codigo:body?.codigo, quantidade, lote:null }, null, { envioFinal });
  return { ...r, conferencia_id:c.id, romaneio:c.romaneio };
 }
 // V144: leitor do PC na Conferência de Transferência: cada bipe = 1 unidade (como o celular).
 if (pathname === '/agente/romaneios/transf-bipe' && req.method === 'POST') return transfBipe(loja, body?.codigo);
 // V145: Ctrl+Enter no teclado do PC = Finalizar (a Conferência de Romaneio em andamento; senão a de Transferência).
 if (pathname === '/agente/romaneios/finalizar-pc' && req.method === 'POST'){
  const c = await one('romaneio_conferencias', { loja_id:`eq.${loja}`, situacao:`in.(${ATIVAS.join(',')})`, order:'criado_em.asc' });
  if (c) return { ...(await pedirFinalizacao(loja, c, null)), tipo:'romaneio', romaneio:c.romaneio };
  const t = await transfFinalizarPc(loja);
  if (t) return t;
  throw bad('Nenhuma conferência em andamento para finalizar.', 409);
 }
 // V143: janelinha do conector — romaneio aberto, lista importada e itens bipados.
 if (pathname === '/agente/romaneios/painel' && req.method === 'GET'){
  const c = await one('romaneio_conferencias', { loja_id:`eq.${loja}`, situacao:`in.(${ATIVAS.join(',')})`, order:'criado_em.asc' });
  if (!c) return (await transfPainel(loja)) || { sucesso:true, conferencia:null };   // V144: senão, a de Transferência
  return { sucesso:true, tipo:'romaneio', conferencia:{ id:c.id, romaneio:c.romaneio, volumes:c.volumes, situacao:c.situacao,
   procfit_conferencia:c.procfit_conferencia || null, finalizar_pedido:!!c.finalizar_pedido_em,
   importado:Array.isArray(c.importado) ? c.importado : [], esperado:Array.isArray(c.esperado) ? c.esperado : [] },
   itens:await itensDe(c.id) };
 }
 // V133: itens do romaneio lidos pelo PC na "Transferencia de Produtos entre Estoque" (código interno + quantidade)
 // viram a lista da conferência, como um romaneio importado (o site mostra e confere o código ao bipar).
 if (pathname === '/agente/romaneios/itens-romaneio' && req.method === 'POST'){
  const c = await conferencia(loja, body.conferencia_id);
  if (Array.isArray(c.importado) && c.importado.length) return { sucesso:true, ignorado:'a conferência já tem lista' };
  if (!['abrindo','aberta'].includes(c.situacao)) return { sucesso:true, ignorado:'conferência não está aberta' };
  const lista = await comDescricoes(itensImportados(body.itens));   // descrição do catálogo
  const quando = agora();
  await db('romaneio_conferencias', { method:'PATCH', params:{ id:`eq.${c.id}`, loja_id:`eq.${loja}`, importado:'is.null' },
   body:{ importado:lista, importado_em:quando, importado_arquivo:'Procfit (Transferência)', atualizado_em:quando } });
  return { sucesso:true, itens:lista.length, unidades:lista.reduce((s, x) => s + x.quantidade, 0) };
 }
 // V160: o PC pergunta, durante a leitura dos itens de um pendente, se algo entrou na frente (para parar e voltar depois).
 if (pathname === '/agente/romaneios/tem-acao' && req.method === 'GET'){
  const motivo = await temAcaoNaFrente(loja);
  return { sucesso:true, acao:!!motivo, motivo };
 }
 // V160: itens de um romaneio PENDENTE sem lista, lidos pelo PC na Transferência (ou o erro da leitura).
 // V163: o PC devolve o que leu no Cadastro de Produtos do Procfit para um EAN sem cadastro no site.
 if (pathname === '/agente/romaneios/produto-procfit' && req.method === 'POST') return respostaCadastro(loja, body);

 if (pathname === '/agente/romaneios/itens-pendente' && req.method === 'POST'){
  const confId = id(body?.id, 'Romaneio'), quando = agora();
  const filtro = { id:`eq.${confId}`, loja_id:`eq.${loja}`, situacao:'eq.pendente', importado:'is.null' };
  if (body?.erro){
   await db('romaneio_conferencias', { method:'PATCH', params:filtro,
    body:{ mensagem:(ITENS_ERRO + norm(body.erro)).slice(0, 500), atualizado_em:quando } });
   return { sucesso:true };
  }
  const lista = await comDescricoes(itensImportados(body?.itens));
  const r = await db('romaneio_conferencias', { method:'PATCH', prefer:'return=representation', params:filtro,
   body:{ importado:lista, importado_em:quando, importado_arquivo:'Procfit (Transferência)', mensagem:null, atualizado_em:quando } });
  if (!r?.length) return { sucesso:true, ignorado:'o romaneio não está mais pendente sem lista' };
  return { sucesso:true, itens:lista.length, unidades:lista.reduce((s, x) => s + x.quantidade, 0) };
 }
 // V129: lista de impressoras do PC (o site mostra para escolher no "Imprimir documentos").
 if (pathname === '/agente/romaneios/impressoras' && req.method === 'POST'){
  const lista = Array.isArray(body?.impressoras) ? [...new Set(body.impressoras.map(x => norm(x).slice(0, 200)).filter(Boolean))].slice(0, 50) : [];
  const padrao = norm(body?.padrao).slice(0, 200);
  try { await db('romaneio_agentes', { method:'PATCH', params:{ loja_id:`eq.${loja}` },
   body:{ impressoras:lista, impressora_padrao:lista.includes(padrao) ? padrao : null, impressoras_em:agora() } }); }
  catch (e) { if (e.status !== 400) throw e; return { sucesso:false, mensagem:'Rode a SQL 058 no Supabase.' }; }
  return { sucesso:true };
 }
 // V129: Motivo da NF-e lido no Procfit. etapa = inicio | fim (motivo, ou sucesso:false quando não deu para ler).
 if (pathname === '/agente/romaneios/nfe' && req.method === 'POST'){
  const etapa = norm(body.etapa), notaId = id(body.nota_id, 'Depósito'), mensagem = norm(body.mensagem).slice(0, 1000) || null;
  if (etapa === 'inicio'){
   const r = await db('romaneio_notas', { method:'PATCH', prefer:'return=representation',
    params:{ id:`eq.${notaId}`, loja_id:`eq.${loja}`, nfe_situacao:'eq.verificar' }, body:{ nfe_situacao:'verificando', atualizado_em:agora() } });
   if (!r?.length) throw bad('A verificação mudou de situação (Depósito apagado?).', 409);
   return { sucesso:true };
  }
  if (etapa !== 'fim') throw bad('Etapa inválida.', 422);
  const res = body.sucesso === true ? nfeResultado(body.motivo)
   : { nfe_situacao:'standby', nfe_motivo:null };
  await db('romaneio_notas', { method:'PATCH', params:{ id:`eq.${notaId}`, loja_id:`eq.${loja}`, nfe_situacao:'in.(verificar,verificando)' },
   body:{ ...res, nfe_verificada_em:agora(), atualizado_em:agora(),
    nfe_mensagem:body.sucesso === true ? (res.nfe_situacao === 'processada' ? null : mensagem) : (mensagem || 'O programa do PC não conseguiu ler o Motivo da NF-e.') } });
  return { sucesso:true, ...res };
 }
 // V129: andamento da impressão dos documentos. etapa = inicio | progresso | fim.
 if (pathname === '/agente/romaneios/impressao' && req.method === 'POST'){
  const etapa = norm(body.etapa), impId = id(body.id, 'Impressão'), mensagem = norm(body.mensagem).slice(0, 1000) || null;
  const mudarImp = async (de, para) => {
   const r = await db('romaneio_impressoes', { method:'PATCH', prefer:'return=representation',
    params:{ id:`eq.${impId}`, loja_id:`eq.${loja}`, situacao:`in.(${de.join(',')})` }, body:{ ...para, atualizado_em:agora() } });
   if (!r?.length) throw bad('A impressão mudou de situação (cancelada no site?).', 409);
  };
  // V130: inicio = começou a juntar (pendente → coletando); upload = link para subir o PDF juntado; pronta = PDF no site,
  // espera a pessoa visualizar e mandar imprimir; imprimindo = mandando para a impressora (imprimir → imprimindo); fim.
  if (etapa === 'inicio'){ await mudarImp(['pendente'], { situacao:'coletando', mensagem:null, progresso:null }); return { sucesso:true }; }
  if (etapa === 'progresso'){ await mudarImp(['coletando','imprimindo'], { progresso:norm(body.progresso).slice(0, 300) || null }); return { sucesso:true }; }
  if (etapa === 'upload'){
   const caminho = arquivoImpressao(loja, impId);
   const d = await storage(`object/upload/sign/${BUCKET_DOCS}/${caminho}`, { headers:{ 'x-upsert':'true' } });
   if (!d?.url) throw bad('O Storage não devolveu o link de envio.', 502);
   return { sucesso:true, url:urlStorage(d.url) };
  }
  if (etapa === 'pronta'){
   const paginas = Number.isSafeInteger(body.paginas) && body.paginas > 0 ? body.paginas : null;
   await mudarImp(['coletando'], { situacao:'pronta', arquivo:arquivoImpressao(loja, impId), paginas, progresso:null,
    mensagem:mensagem || `${paginas || '?'} página(s) juntadas. Visualize e escolha a impressora.` });
   return { sucesso:true };
  }
  if (etapa === 'imprimindo'){ await mudarImp(['imprimir'], { situacao:'imprimindo', mensagem:null, progresso:null }); return { sucesso:true }; }
  if (etapa !== 'fim') throw bad('Etapa inválida.', 422);
  // Uma NF-e sem "104-Lote processado" no meio da impressão: o Depósito dela volta a StandBy.
  if (body.standby?.nota_id){
   const res = nfeResultado(body.standby.motivo);
   if (res.nfe_situacao === 'standby')
    await db('romaneio_notas', { method:'PATCH', params:{ id:`eq.${id(body.standby.nota_id, 'Depósito')}`, loja_id:`eq.${loja}` },
     body:{ ...res, nfe_verificada_em:agora(), nfe_mensagem:mensagem, atualizado_em:agora() } });
  }
  await mudarImp(body.sucesso === true ? ['imprimindo','imprimir'] : ['pendente','coletando','imprimir','imprimindo'], body.sucesso === true
   ? { situacao:'impressa', feita_em:agora(), progresso:null, mensagem:mensagem || 'Documentos enviados para a impressora.' }
   : { situacao:body.standby?.nota_id ? 'cancelada' : 'erro', mensagem:mensagem || 'O programa do PC parou sem detalhar o motivo.' });
  return { sucesso:true };
 }
 if (pathname === '/agente/romaneios/resultado' && req.method === 'POST'){
  const conf = await conferencia(loja, body.conferencia_id);
  const acao = norm(body.acao), ok = body.sucesso === true, mensagem = norm(body.mensagem).slice(0, 1000) || null;
  const esperado = esperadoValido(body.esperado);
  const extra = esperado ? { esperado, esperado_em:agora() } : {};
  if (!['abrir','item','finalizar','esperado','apagar','conferencia','sincronizar'].includes(acao)) throw bad('Ação inválida.', 422);
  if (acao === 'sincronizar'){
   // V138: depois de "Bloquear o PC de novo" o PC lê o Diverg.: o que foi lançado direto no Procfit entra no site.
   if (!esperado) throw bad('Envie a lista do Diverg.', 422);
   const { adicionados, a_menos } = itensDoPc(esperado, await itensDe(conf.id));
   for (const a of adicionados){
    for (let tentativa = 0; tentativa < ITEM_TENTATIVAS; tentativa++){
     const ultimo = await one('romaneio_itens', { conferencia_id:`eq.${conf.id}`, select:'seq', order:'seq.desc' });
     try {
      await db('romaneio_itens', { method:'POST', prefer:'return=minimal', body:{ conferencia_id:conf.id, loja_id:loja,
       seq:(ultimo?.seq || 0) + 1, modo:'F2', codigo:a.codigo_interno.padStart(8, '0'), quantidade:a.quantidade, lote:null,
       codigo_interno:a.codigo_interno, descricao:a.descricao, situacao:'lancado', mensagem:'Lançado direto no PC (Procfit).', processado_em:agora() } });
      break;
     } catch (e) { if (e.status !== 409 || tentativa === ITEM_TENTATIVAS - 1) throw e; }
    }
   }
   await db('romaneio_conferencias', { method:'PATCH', params:{ id:`eq.${conf.id}` }, body:{ ...extra, atualizado_em:agora() } });
   return { sucesso:true, adicionados:adicionados.length, unidades:adicionados.reduce((s, a) => s + a.quantidade, 0), a_menos };
  }
  if (acao === 'conferencia'){
   // V137: depois de um erro o Procfit abriu outra conferência do MESMO romaneio (o conector confere o romaneio na tela).
   const numero = norm(body.procfit_conferencia);
   if (!/^\d{1,20}$/.test(numero)) throw bad('Número da conferência do Procfit inválido.', 422);
   await db('romaneio_conferencias', { method:'PATCH', params:{ id:`eq.${conf.id}`, loja_id:`eq.${loja}` },
    body:{ procfit_conferencia:numero, atualizado_em:agora() } });
   return { sucesso:true };
  }
  if (acao === 'apagar'){
   // V128: apagou = o OK da exclusão foi apertado no Procfit. Sem isso nada mudou lá e o item continua "No Procfit".
   const itemId = id(body.item_id, 'Item'), apagou = body.apagou === true || ok;
   await db('romaneio_itens', { method:'PATCH', params:{ id:`eq.${itemId}`, conferencia_id:`eq.${conf.id}`, situacao:'eq.apagar' },
    body:{ situacao:apagou ? 'apagado' : 'lancado', mensagem:mensagem || (apagou ? 'Linha apagada no Procfit.' : null), processado_em:agora() } });
   if (!ok) await mudar(loja, conf.id, ['abrindo','aberta','finalizando'], { situacao:'erro', mensagem:mensagem || 'O programa parou ao apagar o item.', ...extra });
   else if (esperado) await db('romaneio_conferencias', { method:'PATCH', params:{ id:`eq.${conf.id}` }, body:{ ...extra, atualizado_em:agora() } });
   return { sucesso:true };
  }
  if (acao === 'esperado'){                     // só atualiza a lista do Diverg. (acompanhamento ao vivo)
   if (!esperado) throw bad('Envie a lista.', 422);
   await db('romaneio_conferencias', { method:'PATCH', params:{ id:`eq.${conf.id}` }, body:{ ...extra, atualizado_em:agora() } });
   return { sucesso:true };
  }
  if (!ok){
   if (acao === 'item'){
    const itemId = id(body.item_id, 'Item');
    await db('romaneio_itens', { method:'PATCH', params:{ id:`eq.${itemId}`, conferencia_id:`eq.${conf.id}` }, body:{ situacao:'erro', mensagem, processado_em:agora() } });
   }
   await mudar(loja, conf.id, ['abrindo','aberta','finalizando'], { situacao:'erro', mensagem:mensagem || 'O programa parou sem detalhar o motivo.', ...extra });
   return { sucesso:true };
  }
  if (acao === 'abrir'){
   const numero = norm(body.procfit_conferencia);
   if (!/^\d{1,20}$/.test(numero)) throw bad('Número da conferência do Procfit inválido.', 422);
   // V118: finalização pedida enquanto estava na fila/abrindo → já fica "finalizando" (itens pendentes saem antes).
   await mudar(loja, conf.id, ['abrindo'], { situacao:conf.finalizar_pedido_em ? 'finalizando' : 'aberta', procfit_conferencia:numero, mensagem:null, ...extra });
   return { sucesso:true };
  }
  if (acao === 'item'){
   const itemId = id(body.item_id, 'Item');
   const r = await db('romaneio_itens', { method:'PATCH', params:{ id:`eq.${itemId}`, conferencia_id:`eq.${conf.id}`, situacao:'eq.pendente' },
    body:{ situacao:'lancado', mensagem, processado_em:agora() }, prefer:'return=representation' });
   if (!r?.length) throw bad('Item não está pendente (cancelado no site?). Confira a grade do Procfit.', 409);
   if (esperado) await db('romaneio_conferencias', { method:'PATCH', params:{ id:`eq.${conf.id}` }, body:{ ...extra, atualizado_em:agora() } });
   return { sucesso:true };
  }
  // finalizar: Ctrl+G feito. Com divergência o romaneio recebe só o selo "Diverg." (decisão da loja).
  const divergencia = body.divergencia === true;
  await mudar(loja, conf.id, ['finalizando'], { situacao:divergencia ? 'divergencia' : 'finalizada', finalizado_em:agora(), mensagem, ...extra });
  return { sucesso:true };
 }
 throw bad('Rota do programa não implementada.', 404);
}
