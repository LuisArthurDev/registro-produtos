/* Acesso ao Supabase (PostgREST) pelo servidor. A chave secreta NUNCA vai ao navegador.
 * Separado de api/index.js na V93 (pasta _lib: o Vercel não cria funções para pastas com "_"). */
import { createHash } from 'node:crypto';

const urlBase = () => String(process.env.SUPABASE_URL || '').replace(/\/$/, '');
const secret = () => process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const bad = (message, status=400) => Object.assign(new Error(message), { status });
const norm = value => String(value ?? '').trim();
const sha=s=>createHash('sha256').update(s).digest('hex');
const json=(res,status,data)=>{res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.end(JSON.stringify(data));};
function queryString(obj={}) {let p=new URLSearchParams(); for(const [k,v] of Object.entries(obj)) if(v!==undefined&&v!==null)p.set(k,String(v));return p.toString();}
async function db(table,{method='GET',params={},body,prefer,range}={}) {
  if(!urlBase() || !secret()) throw bad('Supabase não configurado no servidor.',503);
  const endpoint=`${urlBase()}/rest/v1/${table}${Object.keys(params).length?'?'+queryString(params):''}`;
  const headers={'apikey':secret(),'Content-Type':'application/json','Accept':'application/json'};
  if (secret().split('.').length===3) headers.Authorization=`Bearer ${secret()}`;
  if(prefer) headers.Prefer=prefer;
  if(range) headers.Range=range;
  let resp;
  try{
    resp=await fetch(endpoint,{method,headers,body:body===undefined?undefined:JSON.stringify(body),
      // Importação e conciliação da Queima processam muitas linhas por chamada: limite maior (Vercel: 60 s).
      signal:AbortSignal.timeout(['rpc/conciliar_queima_relatorio_v43','rpc/importar_queima_xls_v40'].includes(table)?55000:26000)});
  }catch(err){
    const tempo=err?.name==='AbortError'||err?.name==='TimeoutError';
    const problem=bad(tempo?'Supabase demorou mais que o limite da consulta. Nenhum resultado de conferência foi confirmado.':'Não foi possível conectar ao Supabase. Consulte os logs do Vercel.',tempo?504:table==='rpc/conciliar_queima_relatorio_v43'?502:500);
    problem.upstreamCode=tempo?'TIMEOUT':'NETWORK';
    console.error('[Supabase]',table,tempo?'TIMEOUT':'NETWORK',err?.name||'Error',err?.message||'');
    throw problem;
  }
  const raw=await resp.text();let data;
  try {data=raw?JSON.parse(raw):null;}catch {data=raw;}
  if(!resp.ok){
    const sqlstate=typeof data?.code==='string'&&/^[A-Z0-9]{5,12}$/i.test(data.code)?data.code:null;
    const timedout=sqlstate==='57014'||resp.status===504;
    const e=bad(data?.message||`Erro do banco (${resp.status})`,timedout?504:resp.status>=500?502:resp.status);
    e.upstreamCode=sqlstate;e.upstreamStatus=resp.status;
    if(resp.status>=500||timedout){
      // Jamais registrar apikey, cabeçalhos de autenticação ou todo o payload do XLSX.
      console.error('[Supabase]',table,'HTTP',resp.status,'SQLSTATE',sqlstate||'não informado',
        'Mensagem:',String(data?.message||'Erro não especificado').slice(0,450),
        'Detalhe:',String(data?.details||'').slice(0,450));
    }
    throw e;
  }
  return data;
}
async function rows(table,params={},size=1000,maxPages=25) {
  const out=[];
  for(let page=0;page<maxPages;page++){
    const chunk=await db(table,{params:{...params,limit:size,offset:page*size}});
    if(!Array.isArray(chunk))throw bad('Consulta inválida no banco.',502);
    out.push(...chunk);if(chunk.length<size)return out;
  }
  throw bad('Muitos registros para esta consulta. Utilize filtros.',413);
}
async function one(table,params={}) {const d=await db(table,{params:{...params,limit:1}});return d?.[0]||null;}
// Paginação explícita da leitura completa. Não interfere nas consultas legadas.
// O offset avança pelo lote bruto, inclusive quando a loja oculta seções/grupos.
function parametrosPaginacaoCompleta(query){
  if(!query.has('offset')&&!query.has('limit'))return null;
  const offset=Number(query.get('offset')),limit=Number(query.get('limit'));
  if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>1000)
    throw bad('Parâmetros de paginação inválidos.',422);
  return {offset,limit};
}
function requestBody(req){if(req.body&&typeof req.body==='object')return req.body;try{return JSON.parse(req.body||'{}');}catch{throw bad('Corpo JSON inválido.');}}

export { urlBase, secret, bad, norm, sha, json, queryString, db, rows, one, parametrosPaginacaoCompleta, requestBody };
