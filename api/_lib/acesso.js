/* Login, sessão, PIN, limite por rede (IP), permissões e auditoria. Separado de api/index.js na V93. */
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { bad, norm, sha, db, one, rows } from './supabase.js';
import { normalizarNome, matriculaNormalizada } from './regras.js';

export function hashPin(pin,salt=randomBytes(24).toString('hex')) {
  if(!/^\d{6,12}$/.test(String(pin))) throw bad('O novo PIN deve ter 6 a 12 dígitos.');
  return `scrypt$${salt}$${scryptSync(String(pin), salt, 64).toString('hex')}`;
}
export function validarPin(pin,hash) {
  if (!hash || typeof hash!=='string') return false;
  const [kind,salt,hex] = hash.split('$');
  if(kind!=='scrypt' || !/^[a-f\d]{48}$/.test(salt||'') || !/^[a-f\d]{128}$/.test(hex||''))return false;
  const calculado=scryptSync(String(pin),salt,64); return timingSafeEqual(calculado,Buffer.from(hex,'hex'));
}
const cleanUser=u=>({matricula:u.matricula||null,pinInicialPendente:u.pin_inicial_pendente===true,id:u.id,nome:u.nome,loja:u.loja_id,perfil:u.perfil,perfilBase:u.perfilBase||u.perfil,acessoGeral:u.titular_painel_geral===true&&(u.perfil==='geral'||u.acesso_geral===true),administrador:u.perfil!=='funcionario',administradorGeral:u.perfil==='geral',especial:u.especial,ativo:u.ativo,celularProprio:u.celular_proprio});
function actorLoja(actor,requested){
  if(actor.perfil==='geral'){
    if(!requested)throw bad('Informe uma loja para esta operação.');
    if(!/^\d{1,12}$/.test(String(requested)))throw bad('Loja inválida.');
    return String(requested);
  }
  return actor.loja_id;
}
function admin(actor){if(actor.perfil==='funcionario')throw bad('Acesso restrito ao administrador.',403);}
function geral(actor){if(actor.perfil!=='geral'||actor.titular_painel_geral!==true)throw bad('Painel Geral exclusivo da conta titular.',403);}
function podeMapa(actor,mapa){if(actor.perfil==='funcionario'&&normalizarNome(mapa)!==actor.nome_normalizado)throw bad('Você só pode acessar seu próprio mapa.',403);}
async function audit(actor,acao,dados={}) {try {await db('auditoria',{method:'POST',body:{loja_id:actor.loja_id,usuario_id:actor.id,acao,dados},prefer:'return=minimal'});}catch(e){console.error('Auditoria indisponível:',e.message);}}
async function authenticate(req){
  const bearer=String(req.headers.authorization||'').match(/^Bearer ([a-f\d]{64})$/i)?.[1];
  if(!bearer)throw bad('Sessão não encontrada. Faça login.',401);
  // V93: sessão e usuário em UMA consulta (embed pela FK sessoes.usuario_id → usuarios.id).
  // Antes eram duas consultas seguidas em TODA chamada autenticada.
  let sessao;
  try{sessao=await one('sessoes',{token_hash:`eq.${sha(bearer)}`,select:'*,usuario:usuarios(*)'});}
  catch(err){
    // Relação recusada pelo PostgREST (4xx, ex.: PGRST200/201): nunca derrubar o login de todos.
    if(!(err.status>=400&&err.status<500))throw err;
    console.warn('Embed sessoes→usuarios indisponível; usando duas consultas:',err.upstreamCode||err.message);
    sessao=await one('sessoes',{token_hash:`eq.${sha(bearer)}`,select:'*'});
  }
  if(!sessao)throw bad('Sessão inválida. Faça login.',401);
  const embutido=sessao.usuario;delete sessao.usuario;
  const hora=Date.now();if(Date.parse(sessao.expira_em)<hora || (!sessao.manter_conectado && hora-Date.parse(sessao.ultima_atividade)>30*60*1000)) {
    await db('sessoes',{method:'DELETE',params:{token_hash:`eq.${sessao.token_hash}`}});
    throw bad('Sessão expirada. Faça login novamente.',401);
  }
  // Segurança: se o embed não vier (ex.: relação indisponível no PostgREST), consulta como antes.
  const user=embutido!==undefined?embutido:await one('usuarios',{id:`eq.${sessao.usuario_id}`,select:'*'});
  if(!user?.ativo||user.excluido_em)throw bad('Usuário inativo ou inexistente.',403);
  if(user.perfil==='geral'&&user.titular_painel_geral!==true)throw bad('Painel Geral exclusivo da conta titular.',403);
  if(hora-Date.parse(sessao.ultima_atividade)>60*1000) {
    // Atividade REAL validada pelo servidor: renova o período de trabalho para
    // sessões não persistentes, sem permitir sessão eterna sem interação.
    const atualizacao={ultima_atividade:new Date(hora).toISOString()};
    if(!sessao.manter_conectado)atualizacao.expira_em=new Date(hora+8*3600000).toISOString();
    // A indisponibilidade momentânea no PATCH nunca invalida uma sessão válida.
    try{await db('sessoes',{method:'PATCH',params:{token_hash:`eq.${sessao.token_hash}`},body:atualizacao});}
    catch(err){console.warn('Atualização de atividade não concluída:',err.name);}
  }
  // Perfil é resolvido NO SERVIDOR a cada chamada, nunca pelo campo perfil da requisição.
  // O acesso Geral temporário só vale para uma sessão autorizada com o PIN da própria conta.
  const geralAtivo=user.perfil==='admin' && user.titular_painel_geral===true && user.acesso_geral===true &&
    sessao.modo_acesso==='geral' && Date.parse(sessao.modo_expira_em)>hora;
  const actor={...user,perfilBase:user.perfil,perfil:geralAtivo?'geral':user.perfil};
  return {actor, sessao};
}
// V93 — limite por rede (IP) além do bloqueio por usuário. O IP nunca é gravado, só o hash.
// Falha ao consultar/registrar (ex.: SQL 041 ainda não aplicada) NUNCA impede o login.
export const LIMITE_LOGIN_IP={falhas:20,janelaMin:15,bloqueioMin:15};
export function ipDaRequisicao(req){
  const h=req?.headers||{};
  return String(h['x-forwarded-for']||'').split(',')[0].trim()||String(h['x-real-ip']||'').trim()||String(req?.socket?.remoteAddress||'').trim();
}
const hashIp=ip=>ip?sha('rv-login-ip:'+ip):null;
async function redeBloqueada(ipHash){
  if(!ipHash)return false;
  try{const r=await one('login_limite_ip',{ip_hash:`eq.${ipHash}`,select:'bloqueado_ate'});return !!(r?.bloqueado_ate&&Date.parse(r.bloqueado_ate)>Date.now());}
  catch(e){console.warn('Limite de login por IP indisponível (aplique a SQL 041):',e.message);return false;}
}
async function registrarFalhaRede(ipHash){
  if(!ipHash)return;
  try{await db('rpc/registrar_falha_login_ip',{method:'POST',body:{p_ip_hash:ipHash,p_limite:LIMITE_LOGIN_IP.falhas,p_janela_min:LIMITE_LOGIN_IP.janelaMin,p_bloqueio_min:LIMITE_LOGIN_IP.bloqueioMin}});}
  catch(e){console.warn('Não foi possível registrar falha de login por IP (aplique a SQL 041):',e.message);}
}
// Hash fictício: usuário inexistente gasta o mesmo tempo de scrypt, sem revelar se o nome existe.
let hashFicticio=null;const pinFicticio=()=>hashFicticio||(hashFicticio=hashPin('000000'));
async function login(body,req) {
  const nome=normalizarNome(body.nome), pin=String(body.pin??'');
  const ipHash=hashIp(ipDaRequisicao(req));
  if(await redeBloqueada(ipHash))throw bad('Muitas tentativas de acesso a partir desta rede. Aguarde 15 minutos.',429);
  // PIN de 4 ou 5 dígitos ainda é aceito para quem é legado, mas obriga a troca (ver pinCurto abaixo).
  if(nome.length<1||nome.length>120||!/^\d{4,12}$/.test(pin)){await registrarFalhaRede(ipHash);throw bad('Credenciais inválidas.',401);}
  let candidatos=/^\d{1,20}$/.test(nome)?await rows('usuarios',{matricula:`eq.${matriculaNormalizada(nome)}`,ativo:'eq.true',select:'*'},100):await rows('usuarios',{nome_normalizado:`eq.${nome}`,ativo:'eq.true',select:'*'},100);
  if(body.loja) {const sameStore=candidatos.filter(u=>u.loja_id===String(body.loja));candidatos=sameStore.length?sameStore:candidatos.filter(u=>u.perfil==='geral'&&u.loja_id===null);}
  if(candidatos.length>1)throw bad('Há nomes iguais em mais de uma loja. Informe o número da loja.',409);
  const user=candidatos[0];
  if(!user||user.excluido_em||(user.perfil==='geral'&&user.titular_painel_geral!==true)){
    validarPin(pin,pinFicticio());await registrarFalhaRede(ipHash);
    throw bad('Credenciais inválidas.',401);
  }
  // O PIN é conferido ANTES de informar bloqueio: com PIN errado a resposta é sempre a mesma
  // "Credenciais inválidas", e o 429 de usuário bloqueado não revela que o nome existe.
  const bloqueado=!!(user.bloqueado_ate&&Date.parse(user.bloqueado_ate)>Date.now());
  if(!validarPin(pin,user.pin_hash)){
    await registrarFalhaRede(ipHash);
    if(!bloqueado){
      const tentativas=(user.tentativas||0)+1;
      await db('usuarios',{method:'PATCH',params:{id:`eq.${user.id}`},body:{tentativas:tentativas>=5?0:tentativas,bloqueado_ate:tentativas>=5?new Date(Date.now()+15*60000).toISOString():null}});
    }
    throw bad('Credenciais inválidas.',401);
  }
  if(bloqueado)throw bad('Login temporariamente bloqueado. Aguarde 15 minutos.',429);
  // V93: PIN legado de 4–5 dígitos entra, mas fica marcado para troca obrigatória (6 a 12 dígitos).
  const pinCurto=pin.length<6;
  const manter=body.manterConectado===true;
  const token=randomBytes(32).toString('hex');
  await db('usuarios',{method:'PATCH',params:{id:`eq.${user.id}`},body:{tentativas:0,bloqueado_ate:null,...(pinCurto&&user.pin_inicial_pendente!==true?{pin_inicial_pendente:true}:{})}});
  await db('sessoes',{method:'POST',body:{token_hash:sha(token),usuario_id:user.id,expira_em:new Date(Date.now()+(manter?30*24:8)*3600000).toISOString(),manter_conectado:manter},prefer:'return=minimal'});
  if(pinCurto)await audit(user,'login_pin_curto_troca_obrigatoria',{digitos:pin.length});
  return {sucesso:true,token,usuario:{...cleanUser({...user,pin_inicial_pendente:user.pin_inicial_pendente===true||pinCurto}),pinCurto}};
}
// Alternar perfis na mesma conta: confirma o PIN atual para elevar uma sessão a Geral.
// O navegador jamais determina qual ID ou loja ganha permissão.
async function alternarModo(actor,sessao,body){
  if(actor.perfilBase!=='admin'||actor.acesso_geral!==true||actor.titular_painel_geral!==true)
    throw bad('Esta conta não possui acesso duplo habilitado.',403);
  const modo=norm(body.modo);
  if(!['admin','geral'].includes(modo))throw bad('Modo de acesso inválido.',422);
  if(modo==='geral'){
    if(actor.bloqueado_ate && Date.parse(actor.bloqueado_ate)>Date.now())
      throw bad('PIN temporariamente bloqueado. Tente novamente mais tarde.',429);
    const pin=String(body.pin??'');
    if(!/^\d{6,12}$/.test(pin)||!validarPin(pin,actor.pin_hash)){
      const tentativas=(Number(actor.tentativas)||0)+1;
      await db('usuarios',{method:'PATCH',params:{id:`eq.${actor.id}`},body:{
        tentativas:tentativas>=5?0:tentativas,
        bloqueado_ate:tentativas>=5?new Date(Date.now()+15*60000).toISOString():null
      }});
      throw bad(tentativas>=5?'Muitas tentativas. Aguarde 15 minutos.':'PIN incorreto.',tentativas>=5?429:401);
    }
    // Elevação limitada a 30 minutos; ao expirar, a sessão retorna a Administrador.
    await db('sessoes',{method:'PATCH',params:{token_hash:`eq.${sessao.token_hash}`,usuario_id:`eq.${actor.id}`},body:{
      modo_acesso:'geral',modo_expira_em:new Date(Date.now()+30*60*1000).toISOString()
    }});
    await db('usuarios',{method:'PATCH',params:{id:`eq.${actor.id}`},body:{tentativas:0,bloqueado_ate:null}});
    await audit(actor,'alternar_perfil',{de:'admin',para:'geral'});
    return {sucesso:true,usuario:cleanUser({...actor,perfil:'geral'})};
  }
  await db('sessoes',{method:'PATCH',params:{token_hash:`eq.${sessao.token_hash}`,usuario_id:`eq.${actor.id}`},body:{modo_acesso:'admin',modo_expira_em:null}});
  await audit(actor,'alternar_perfil',{de:'geral',para:'admin'});
  return {sucesso:true,usuario:cleanUser({...actor,perfil:'admin'})};
}
// Troca de PIN do próprio Administrador Geral. Nunca aceita ID fornecido pelo navegador.
async function alterarMeuPinGeral(actor,sessao,body){
  geral(actor);
  const atual=String(body.pinAtual??''),novo=String(body.pinNovo??''),confirmacao=String(body.confirmacao??'');
  if(!/^\d{6,12}$/.test(novo))throw bad('O novo PIN deve conter de 6 a 12 dígitos.',422);
  if(novo!==confirmacao)throw bad('A confirmação não corresponde ao novo PIN.',422);
  if(novo===atual)throw bad('Escolha um PIN diferente do atual.',422);
  if(actor.bloqueado_ate&&Date.parse(actor.bloqueado_ate)>Date.now())throw bad('Aguarde o fim do bloqueio temporário antes de alterar o PIN.',429);
  if(!validarPin(atual,actor.pin_hash)){
    const n=(Number(actor.tentativas)||0)+1;
    await db('usuarios',{method:'PATCH',params:{id:`eq.${actor.id}`},body:{tentativas:n>=5?0:n,bloqueado_ate:n>=5?new Date(Date.now()+15*60000).toISOString():null}});
    throw bad(n>=5?'Muitas tentativas incorretas. Aguarde 15 minutos.':'PIN atual incorreto.',n>=5?429:422);
  }
  // RPC transacional: altera apenas a própria conta e invalida outras sessões.
  const ok=await db('rpc/alterar_pin_geral',{method:'POST',body:{p_usuario:actor.id,p_sessao_hash:sessao.token_hash,p_pin_hash:hashPin(novo)}});
  if(ok!==true)throw bad('Não foi possível alterar seu PIN. Atualize a página e tente novamente.',409);
  await audit(actor,'alterar_proprio_pin',{outras_sessoes_encerradas:true});
  return {sucesso:true,mensagem:'Seu PIN foi atualizado e as demais sessões foram encerradas.'};
}
async function alterarPinInicial(actor,body,sessao){
 if(actor.pin_inicial_pendente!==true)throw bad('A troca inicial de PIN já foi utilizada.',403);
 const atual=String(body.pinAtual??''),novo=String(body.pinNovo??''),conf=String(body.confirmacao??'');
 if(actor.bloqueado_ate&&Date.parse(actor.bloqueado_ate)>Date.now())throw bad('PIN temporariamente bloqueado.',429);
 if(!validarPin(atual,actor.pin_hash)){
  const tentativas=(Number(actor.tentativas)||0)+1;
  await db('usuarios',{method:'PATCH',params:{id:`eq.${actor.id}`},body:{tentativas:tentativas>=5?0:tentativas,bloqueado_ate:tentativas>=5?new Date(Date.now()+15*60000).toISOString():null}});
  throw bad(tentativas>=5?'Muitas tentativas. Aguarde 15 minutos.':'PIN atual incorreto.',tentativas>=5?429:401);
 }
 if(novo!==conf||!/^\d{6,12}$/.test(novo)||novo===atual)throw bad('Informe um novo PIN diferente, de 6 a 12 dígitos, com confirmação.',422);
 const anterior=actor.pin_hash,alterados=await db('usuarios',{method:'PATCH',params:{id:`eq.${actor.id}`,pin_hash:`eq.${anterior}`,pin_inicial_pendente:'eq.true'},body:{pin_hash:hashPin(novo),pin_inicial_pendente:false,tentativas:0,bloqueado_ate:null},prefer:'return=representation'});
 if(!alterados?.length)throw bad('PIN já alterado em outra sessão. Entre novamente.',409);
 await db('sessoes',{method:'DELETE',params:{usuario_id:`eq.${actor.id}`,token_hash:`neq.${sessao.token_hash}`}});
 await audit(actor,'alterar_pin_inicial',{outras_sessoes_encerradas:true});return {sucesso:true,mensagem:'PIN alterado. A redefinição inicial não está mais disponível.'};
}

export { cleanUser, actorLoja, admin, geral, podeMapa, audit, authenticate, login, alternarModo, alterarMeuPinGeral, alterarPinInicial };
