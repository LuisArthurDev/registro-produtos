import test from 'node:test';
import assert from 'node:assert/strict';
import {tratarNotificacoes} from '../api/notificacoes.js';
import {detectarAcao} from '../public/assets/icones-acoes.js';
const user='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const d1='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',d2='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const s1='11111111-1111-4111-8111-111111111111',s2='22222222-2222-4222-8222-222222222222';

test('V120: aparelho sem destinatário no OneSignal é desativado e não faz o aviso das 8h falhar',async()=>{
 const oldFetch=global.fetch,old={...process.env},calls=[];
 process.env.NOTIFICATION_CRON_SECRET='x'.repeat(40);
 process.env.NOTIFICATIONS_ENABLED='true';process.env.ONESIGNAL_REST_API_KEY='abc-secret';
 // O OneSignal responde 200 nos dois, mas a inscrição s2 não tem ninguém (recipients 0).
 global.fetch=async(url,opts)=>{const b=JSON.parse(opts.body);
  return new Response(JSON.stringify(b.include_subscription_ids[0]===s1?{id:'ok-1',recipients:1}:{id:'',recipients:0}),{status:200,headers:{'Content-Type':'application/json'}});};
 try{
  const r=await tratarNotificacoes({method:'POST',headers:{authorization:'Bearer '+process.env.NOTIFICATION_CRON_SECRET}},
   {pathname:'/notificacoes/cron',body:{},query:new URLSearchParams(),
    rows:async table=>{
     if(table==='usuarios')return [{id:user,loja_id:'151',nome:'Operador',perfil:'funcionario'}];
     if(table==='push_dispositivos')return [{id:d1,loja_id:'151',usuario_id:user,subscription_id:s1},{id:d2,loja_id:'151',usuario_id:user,subscription_id:s2}];
     if(table==='mapa_lancamentos')return [{loja_id:'151',quantidade:2,validade:new Date().toISOString().slice(0,10),produtos:{secao:'PERFUMARIA'}}];
     return [];
    },db:async(table,{method,body,params}={})=>{calls.push({table,method,body,params});return table==='rpc/reservar_notificacao_push'?'reserva-'+calls.length:null;}});
  assert.equal(r.sucesso,true);assert.equal(r.enviados,1);assert.equal(r.falhas,0);assert.equal(r.desativados,1);
  const desativou=calls.find(c=>c.table==='push_dispositivos'&&c.method==='PATCH');
  assert.equal(desativou.params.id,`eq.${d2}`);assert.equal(desativou.body.ativo,false);
  assert.doesNotMatch(JSON.stringify(r),new RegExp(s2));
 }finally{global.fetch=oldFetch;for(const k of Object.keys(process.env))if(!(k in old))delete process.env[k];for(const [k,v] of Object.entries(old))process.env[k]=v;}
});

test('V120: botão "Mostrar conferidos" ganha o ícone de olho (não o ⋯)',()=>{
 assert.equal(detectarAcao('Mostrar conferidos (0)'),'eye');
 assert.equal(detectarAcao('Ocultar conferidos'),'eye-off');
});
