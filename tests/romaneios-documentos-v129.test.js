import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import handler from '../api/index.js';
import {nfeResultado, nfePronta, limpezaEm} from '../api/_lib/romaneios.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const sha=t=>createHash('sha256').update(t).digest('hex');
const ANA='a1111111-1111-4111-8111-111111111111';
const N1='c3333333-3333-4333-8333-333333333331',N2='c3333333-3333-4333-8333-333333333332',IMP='d4444444-4444-4444-8444-444444444444',IMP2='d4444444-4444-4444-8444-444444444445';
const TOK='1'.repeat(64),AGENTE='a'.repeat(64);

/** Filtro PostgREST simples: eq., in.(), lte., is.null. */
const bate=(row,q)=>[...q.entries()].every(([k,v])=>{
 if(['select','order','limit','offset'].includes(k))return true;
 const x=row[k]==null?null:String(row[k]);
 if(v.startsWith('eq.'))return x===v.slice(3);
 if(v.startsWith('in.('))return v.slice(4,-1).split(',').includes(x);
 if(v.startsWith('lte.'))return x!=null&&x<=v.slice(4);
 if(v.startsWith('lt.'))return x!=null&&x<v.slice(3);
 if(v==='is.null')return x==null;
 if(v==='not.is.null')return x!=null;
 return true;
});
function banco(){
 const before=globalThis.fetch,u=process.env.SUPABASE_URL,k=process.env.SUPABASE_SECRET_KEY;
 process.env.SUPABASE_URL='https://mock.supabase.co';process.env.SUPABASE_SECRET_KEY='sb_secret_mock';
 const t0=new Date(Date.now()-3600000).toISOString();
 const tabelas={
  romaneio_notas:[
   {id:N1,loja_id:'151',situacao:'concluida',romaneios:['22728662','22728696'],criado_por:ANA,criado_em:t0,deposito_faturamento:'9477655',destino:'805',nfe_situacao:null},
   {id:N2,loja_id:'151',situacao:'concluida',romaneios:['22966802'],criado_por:ANA,criado_em:new Date().toISOString(),deposito_faturamento:'9477700',destino:'893',nfe_situacao:null}],
  romaneio_conferencias:[{id:'e1',loja_id:'151',romaneio:'22728662',volumes:2,nota_id:N1},{id:'e2',loja_id:'151',romaneio:'22728696',volumes:1,nota_id:N1},
   {id:'e3',loja_id:'151',romaneio:'22966802',volumes:3,nota_id:N2}],
  romaneio_agentes:[{loja_id:'151',token_hash:sha(AGENTE),ultimo_contato:new Date().toISOString(),impressoras:null}],
  romaneio_impressoes:[]
 };
 const resp=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:{'content-type':'application/json'}});
 const storage=[];
 globalThis.fetch=async(url,opts={})=>{
  const p=new URL(url),t=p.pathname.split('/rest/v1/')[1],m=opts.method||'GET',body=opts.body?JSON.parse(opts.body):null,q=p.searchParams;
  if(p.pathname.startsWith('/storage/v1/')){
   const r=p.pathname.slice('/storage/v1/'.length);storage.push([m,r,body,opts.headers||{}]);
   if(r.startsWith('object/upload/sign/'))return resp({url:'/'+r.replace('upload/sign/','upload/sign/')+'?token=up'});
   if(r.startsWith('object/sign/'))return resp({signedURL:'/'+r+'?token=ver'});
   return resp([]);
  }
  if(t==='sessoes')return resp(q.get('token_hash')===`eq.${sha(TOK)}`?[{token_hash:sha(TOK),usuario_id:ANA,expira_em:'2099-01-01T00:00:00Z',ultima_atividade:new Date().toISOString(),manter_conectado:true,
   usuario:{id:ANA,nome:'ana',loja_id:'151',perfil:'admin',ativo:true}}]:[]);
  const tab=tabelas[t];
  if(!tab)return resp(m==='GET'?[]:null);
  let achados=tab.filter(r=>bate(r,q));
  if(m==='GET'){
   const o=q.get('order');if(o){const [c,dir]=o.split('.');achados=[...achados].sort((a,b)=>String(a[c]).localeCompare(String(b[c]))*(dir==='desc'?-1:1));}
   return resp(achados);
  }
  if(m==='PATCH'){achados.forEach(r=>Object.assign(r,body));return resp(achados);}
  if(m==='POST'){
   const r={id:t==='romaneio_impressoes'&&tab.length?IMP2:IMP,situacao:'pendente',criado_em:new Date(Date.now()+tab.length).toISOString(),...body};tab.push(r);return resp([r]);
  }
  return resp(null);
 };
 async function call(quem,route,method='GET',body={}){
  const res={statusCode:0,setHeader(){},end(s){this.data=JSON.parse(s);}};
  const headers=quem==='pc'?{host:'t','x-agente-token':AGENTE}:{host:'t',authorization:'Bearer '+TOK};
  const [r,qs]=route.split('?');
  await handler({url:'/api/index.js?route='+r+(qs?'&'+qs:''),method,headers,body},res);return res;
 }
 return {tabelas,storage,call,close(){globalThis.fetch=before;if(u===undefined)delete process.env.SUPABASE_URL;else process.env.SUPABASE_URL=u;if(k===undefined)delete process.env.SUPABASE_SECRET_KEY;else process.env.SUPABASE_SECRET_KEY=k;}};
}

test('V129: Motivo 104 = processada; outro = StandBy',()=>{
 assert.deepEqual(nfeResultado('104-Lote processado'),{nfe_situacao:'processada',nfe_motivo:'104-Lote processado'});
 assert.equal(nfeResultado('539-Rejeicao: duplicidade').nfe_situacao,'standby');
 assert.equal(nfeResultado('1040-x').nfe_situacao,'standby');
 assert.equal(nfeResultado('').nfe_situacao,'standby');
 assert.equal(nfePronta({situacao:'concluida',nfe_situacao:'processada'}),true);
 assert.equal(nfePronta({situacao:'concluida',nfe_situacao:'standby'}),false);
});

test('V129: nota gravada pede a verificação; o PC lê o Motivo e o Depósito fica processado ou em StandBy',async()=>{
 const b=banco();try{
  const [n1,n2]=b.tabelas.romaneio_notas;
  Object.assign(n1,{situacao:'gerando'});
  assert.equal((await b.call('pc','agente/romaneios/nota','POST',{nota_id:N1,etapa:'fim',sucesso:true,gravada:true})).statusCode,200);
  assert.equal(n1.nfe_situacao,'verificar');assert.ok(Date.parse(n1.nfe_verificar_em)>Date.now()+30000,'espera ~1 min');
  // Ainda não chegou a hora: nada a fazer.
  assert.equal((await b.call('pc','agente/romaneios/proximo')).data.acao,'nada');
  n1.nfe_verificar_em=new Date(Date.now()-1000).toISOString();
  const p=(await b.call('pc','agente/romaneios/proximo')).data;
  assert.equal(p.acao,'verificar_nfe');assert.deepEqual([p.verificar.nota_id,p.verificar.romaneio,p.verificar.deposito_faturamento],[N1,'22728662','9477655']);
  assert.equal((await b.call('pc','agente/romaneios/nfe','POST',{nota_id:N1,etapa:'inicio'})).statusCode,200);
  assert.equal(n1.nfe_situacao,'verificando');
  assert.equal((await b.call('pc','agente/romaneios/nfe','POST',{nota_id:N1,etapa:'fim',sucesso:true,motivo:'539-Rejeicao'})).statusCode,200);
  assert.equal(n1.nfe_situacao,'standby');assert.equal(n1.nfe_motivo,'539-Rejeicao');
  // StandBy: não entra na retirada nem nos documentos; "Verificar de novo" pede outra leitura.
  assert.equal((await b.call('ana',`romaneios/retirada?ids=${N1}`)).statusCode,409);
  assert.equal((await b.call('ana','romaneios/notas/verificar','POST',{id:N1})).statusCode,200);
  assert.equal(n1.nfe_situacao,'verificar');
  await b.call('pc','agente/romaneios/nfe','POST',{nota_id:N1,etapa:'inicio'});
  await b.call('pc','agente/romaneios/nfe','POST',{nota_id:N1,etapa:'fim',sucesso:true,motivo:'104-Lote processado'});
  assert.equal(n1.nfe_situacao,'processada');assert.equal(n1.nfe_mensagem,null);
  // Retirada de vários Depósitos: só com todos processados; linhas de todos, do mais antigo ao mais novo.
  assert.equal((await b.call('ana',`romaneios/retirada?ids=${N1},${N2}`)).statusCode,409);
  n2.nfe_situacao='processada';
  const r=await b.call('ana',`romaneios/retirada?ids=${N2},${N1}`);
  assert.equal(r.statusCode,200,r.data?.mensagem);
  assert.deepEqual(r.data.retirada.linhas.map(l=>[l.romaneio,l.destino]),[['22728662','805'],['22728696','805'],['22966802','893']]);
  assert.equal(r.data.retirada.total,6);
 }finally{b.close();}
});

test('V130: Imprimir documentos — o PC junta tudo num PDF sem imprimir; só imprime depois de visualizar e apertar Imprimir',async()=>{
 const b=banco();try{
  const [n1,n2]=b.tabelas.romaneio_notas;n1.nfe_situacao='processada';n2.nfe_situacao='processada';
  assert.equal((await b.call('pc','agente/romaneios/impressoras','POST',{impressoras:['BALCAO (EPSON L6490 Series)','TESOURARIA'],padrao:'BALCAO (EPSON L6490 Series)'})).statusCode,200);
  const lista=(await b.call('ana','romaneios/retiradas')).data;
  assert.deepEqual(lista.impressoras,['BALCAO (EPSON L6490 Series)','TESOURARIA']);assert.equal(lista.impressora_padrao,'BALCAO (EPSON L6490 Series)');
  // 1ª etapa: pedir para juntar (sem impressora).
  const ok=await b.call('ana','romaneios/impressoes','POST',{notas:[N2,N1]});
  assert.equal(ok.statusCode,200,ok.data?.mensagem);
  const imp=b.tabelas.romaneio_impressoes[0];
  assert.deepEqual(imp.notas,[N1,N2],'mais antigo primeiro');assert.equal(imp.impressora,undefined);
  let p=(await b.call('pc','agente/romaneios/proximo')).data;
  assert.equal(p.acao,'juntar_documentos');
  assert.deepEqual(p.impressao.depositos.map(d=>[d.deposito_faturamento,d.romaneios]),[['9477655',['22728662','22728696']],['9477700',['22966802']]]);
  await b.call('pc','agente/romaneios/impressao','POST',{id:IMP,etapa:'inicio'});
  assert.equal(imp.situacao,'coletando');
  await b.call('pc','agente/romaneios/impressao','POST',{id:IMP,etapa:'progresso',progresso:'Romaneio 2 de 3'});
  assert.equal(imp.progresso,'Romaneio 2 de 3');
  // PDF juntado: sobe para o Storage e fica "pronta" — nada vai para a impressora.
  const up=await b.call('pc','agente/romaneios/impressao','POST',{id:IMP,etapa:'upload'});
  assert.equal(up.statusCode,200,up.data?.mensagem);
  assert.equal(up.data.url,`https://mock.supabase.co/storage/v1/object/upload/sign/romaneio-documentos/151/${IMP}.pdf?token=up`);
  assert.equal(b.storage[0][3]['x-upsert'],'true');
  assert.deepEqual(b.storage[0][2],{},'o Storage recusa Content-Type JSON com corpo vazio');
  await b.call('pc','agente/romaneios/impressao','POST',{id:IMP,etapa:'pronta',paginas:6});
  assert.deepEqual([imp.situacao,imp.paginas,imp.arquivo],['pronta',6,`151/${IMP}.pdf`]);
  assert.equal((await b.call('pc','agente/romaneios/proximo')).data.acao,'nada','pronta: o PC espera a pessoa');
  // Visualizar: link curto do PDF.
  const ver=await b.call('ana',`romaneios/impressoes/pdf?id=${IMP}`);
  assert.equal(ver.statusCode,200,ver.data?.mensagem);assert.match(ver.data.url,/^https:\/\/mock\.supabase\.co\/storage\/v1\/object\/sign\/romaneio-documentos\/151\/.+\?token=ver$/);
  // 2ª etapa: escolher a impressora (só as do PC) e mandar imprimir.
  assert.equal((await b.call('ana','romaneios/impressoes/imprimir','POST',{id:IMP,impressora:'OUTRA'})).statusCode,422);
  const ir=await b.call('ana','romaneios/impressoes/imprimir','POST',{id:IMP,impressora:'TESOURARIA'});
  assert.equal(ir.statusCode,200,ir.data?.mensagem);assert.deepEqual([imp.situacao,imp.impressora],['imprimir','TESOURARIA']);
  p=(await b.call('pc','agente/romaneios/proximo')).data;
  assert.equal(p.acao,'imprimir_documentos');assert.equal(p.impressao.impressora,'TESOURARIA');assert.match(p.impressao.url_pdf,/token=ver/);
  await b.call('pc','agente/romaneios/impressao','POST',{id:IMP,etapa:'imprimindo'});
  assert.equal(imp.situacao,'imprimindo');
  // Erro na impressora: "Tentar de novo" volta para escolher a impressora (o PDF continua lá).
  await b.call('pc','agente/romaneios/impressao','POST',{id:IMP,etapa:'fim',sucesso:false,mensagem:'Impressora desligada'});
  assert.equal(imp.situacao,'erro');
  await b.call('ana','romaneios/impressoes/acao','POST',{id:IMP,tipo:'retomar'});
  assert.equal(imp.situacao,'pronta');
  await b.call('ana','romaneios/impressoes/imprimir','POST',{id:IMP,impressora:'TESOURARIA'});
  await b.call('pc','agente/romaneios/impressao','POST',{id:IMP,etapa:'imprimindo'});
  await b.call('pc','agente/romaneios/impressao','POST',{id:IMP,etapa:'fim',sucesso:true});
  assert.equal(imp.situacao,'impressa');
 }finally{b.close();}
});

test('V130: StandBy no meio da coleta cancela o pedido',async()=>{
 const b=banco();try{
  const [n1,n2]=b.tabelas.romaneio_notas;n1.nfe_situacao='processada';n2.nfe_situacao='processada';
  await b.call('ana','romaneios/impressoes','POST',{notas:[N1,N2]});
  await b.call('pc','agente/romaneios/impressao','POST',{id:IMP,etapa:'inicio'});
  await b.call('pc','agente/romaneios/impressao','POST',{id:IMP,etapa:'fim',sucesso:false,mensagem:'NF-e sem 104',standby:{nota_id:N2,motivo:'204-Duplicidade'}});
  assert.equal(b.tabelas.romaneio_impressoes[0].situacao,'cancelada');assert.equal(n2.nfe_situacao,'standby');
 }finally{b.close();}
});

test('V131: PDF guardado sem descartar; vários esperam juntos; imprimir de novo em 24 h; apagado 24 h depois da impressão',async()=>{
 const b=banco();limpezaEm.clear();try{
  const [n1,n2]=b.tabelas.romaneio_notas;n1.nfe_situacao='processada';n2.nfe_situacao='processada';
  await b.call('pc','agente/romaneios/impressoras','POST',{impressoras:['TESOURARIA'],padrao:'TESOURARIA'});
  // 1º PDF juntado e guardado.
  await b.call('ana','romaneios/impressoes','POST',{notas:[N1]});
  await b.call('pc','agente/romaneios/impressao','POST',{id:IMP,etapa:'inicio'});
  await b.call('pc','agente/romaneios/impressao','POST',{id:IMP,etapa:'pronta',paginas:4});
  const [a]=b.tabelas.romaneio_impressoes;
  // Sem descartar: o PDF juntado não pode ser cancelado nem apagado.
  assert.equal((await b.call('ana','romaneios/impressoes/acao','POST',{id:IMP,tipo:'cancelar'})).statusCode,409);
  assert.equal(a.situacao,'pronta');assert.ok(!b.storage.some(([m])=>m==='DELETE'));
  // Outro pedido pode ser feito com o 1º ainda guardado.
  const ok2=await b.call('ana','romaneios/impressoes','POST',{notas:[N2]});
  assert.equal(ok2.statusCode,200,ok2.data?.mensagem);
  const ret=(await b.call('ana','romaneios/retiradas')).data;
  assert.deepEqual(ret.impressoes.map(i=>[i.id,i.situacao]),[[IMP2,'pendente'],[IMP,'pronta']]);assert.deepEqual(ret.impressoes[1].depositos,['9477655']);
  assert.equal(ret.guarda_horas,24);
  // Imprimir (depois de visualizar) passa na frente de juntar outro.
  await b.call('ana','romaneios/impressoes/imprimir','POST',{id:IMP,impressora:'TESOURARIA'});
  assert.equal((await b.call('pc','agente/romaneios/proximo')).data.acao,'imprimir_documentos');
  await b.call('pc','agente/romaneios/impressao','POST',{id:IMP,etapa:'imprimindo'});
  await b.call('pc','agente/romaneios/impressao','POST',{id:IMP,etapa:'fim',sucesso:true});
  assert.equal(a.situacao,'impressa');assert.ok(a.arquivo,'o PDF continua guardado depois de imprimir');
  // Dentro das 24 h: aparece e dá para imprimir de novo.
  assert.ok((await b.call('ana','romaneios/retiradas')).data.impressoes.some(i=>i.id===IMP));
  assert.equal((await b.call('ana','romaneios/impressoes/imprimir','POST',{id:IMP,impressora:'TESOURARIA'})).statusCode,200);
  await b.call('pc','agente/romaneios/impressao','POST',{id:IMP,etapa:'imprimindo'});
  await b.call('pc','agente/romaneios/impressao','POST',{id:IMP,etapa:'fim',sucesso:true});
  // 24 h depois da impressão: o site apaga o PDF do Storage e ele some da lista.
  a.feita_em=a.atualizado_em=new Date(Date.now()-25*3600000).toISOString();limpezaEm.clear();
  const depois=(await b.call('ana','romaneios/retiradas')).data;
  assert.ok(b.storage.some(([m,r,body])=>m==='DELETE'&&r==='object/romaneio-documentos'&&body.prefixes.includes(`151/${IMP}.pdf`)));
  assert.equal(a.arquivo,null);assert.ok(!depois.impressoes.some(i=>i.id===IMP));
  assert.equal((await b.call('ana','romaneios/impressoes/imprimir','POST',{id:IMP,impressora:'TESOURARIA'})).statusCode,409);
 }finally{b.close();}
});

test('V133: conferência nova sem lista → PC lê a Transferência e a lista vira a do romaneio (uma vez só)',async()=>{
 const b=banco();try{
  const C='f6666666-6666-4666-8666-666666666666';
  b.tabelas.romaneio_conferencias.push({id:C,loja_id:'151',romaneio:'23059949',volumes:2,situacao:'abrindo',importado:null,criado_em:new Date().toISOString()});
  b.tabelas.produtos=[{codigo_interno:'047701',descricao:'CR SALON LINE'}];
  const p=(await b.call('pc','agente/romaneios/proximo')).data;
  assert.equal(p.acao,'abrir');assert.equal(p.conferencia.puxar_itens,true);
  const r=await b.call('pc','agente/romaneios/itens-romaneio','POST',{conferencia_id:C,itens:[{codigo_interno:'47701',quantidade:2},{codigo_interno:'12345',quantidade:1},{codigo_interno:'47701',quantidade:1}]});
  assert.equal(r.statusCode,200,r.data?.mensagem);assert.deepEqual([r.data.itens,r.data.unidades],[2,4]);
  const c=b.tabelas.romaneio_conferencias.find(x=>x.id===C);
  assert.deepEqual(c.importado.map(x=>[x.codigo_interno,x.quantidade,x.descricao]),[['47701',3,'CR SALON LINE'],['12345',1,'']]);
  assert.equal(c.importado_arquivo,'Procfit (Transferência)');
  // Já tem lista: não pede de novo e não sobrescreve.
  assert.equal((await b.call('pc','agente/romaneios/proximo')).data.conferencia.puxar_itens,undefined);
  assert.equal((await b.call('pc','agente/romaneios/itens-romaneio','POST',{conferencia_id:C,itens:[{codigo_interno:'9',quantidade:1}]})).data.ignorado,'a conferência já tem lista');
 }finally{b.close();}
});

test('V134: leitor da câmera consulta a descrição do EAN e se é do romaneio',async()=>{
 const b=banco();try{
  const C='f7777777-7777-4777-8777-777777777777';
  b.tabelas.romaneio_conferencias.push({id:C,loja_id:'151',romaneio:'1',volumes:1,situacao:'aberta',importado:[{codigo_interno:'47701',quantidade:1}],criado_em:new Date().toISOString()});
  b.tabelas.produtos=[{ean:'7891000000017',codigo_interno:'047701',descricao:'CR SALON LINE'},{ean:'7891000000024',codigo_interno:'555',descricao:'OUTRO'}];
  const a=(await b.call('ana',`romaneios/produto?ean=7891000000017&conferencia_id=${C}`)).data;
  assert.deepEqual([a.descricao,a.na_lista],['CR SALON LINE',true]);
  assert.equal((await b.call('ana',`romaneios/produto?ean=7891000000024&conferencia_id=${C}`)).data.na_lista,false);
  assert.equal((await b.call('ana','romaneios/produto?ean=7899999999999')).data.cadastrado,false);
  const t=read('public/assets/telas/romaneios.js');
  assert.match(t,/descrever/);assert.match(t,/rom-cont-\$\{cor\}/);assert.match(t,/data-rom-bipagens/);
  assert.match(read('public/assets/scanner.js'),/ean-scanner-produto/);
 }finally{b.close();}
});

test('V129: apagar Depósito some com ele e com os romaneios dele (o Procfit não é mexido)',async()=>{
 const b=banco();try{
  const r=await b.call('ana','romaneios/notas/apagar','POST',{id:N1});
  assert.equal(r.statusCode,200,r.data?.mensagem);
  assert.equal(b.tabelas.romaneio_notas[0].situacao,'apagada');
  assert.deepEqual(b.tabelas.romaneio_conferencias.map(c=>!!c.limpo_em),[true,true,false]);
  assert.deepEqual((await b.call('ana','romaneios/retiradas')).data.retiradas.map(n=>n.id),[N2]);
  assert.equal((await b.call('ana','romaneios/notas/apagar','POST',{id:N1})).statusCode,409);
 }finally{b.close();}
});

test('V129: SQL 058 e tela (seleção, documentos, verificar, apagar com confirmação)',()=>{
 const s=read('supabase/058_documentos_retirada_v129.sql');
 for(const x of ['nfe_situacao','romaneio_impressoes','impressoras','apagada'])assert.match(s,new RegExp(x));
 const t=read('public/assets/telas/romaneios.js');
 for(const x of ['data-ret-sel','data-ret-docs','data-ret-verificar','data-ret-apagar','Apagar Depósito de Faturamento','StandBy'])assert.ok(t.includes(x),x);
});

test('V129: fila offline — pausado, o PC não pega nada; "Enviar fila" volta a entregar',async()=>{
 const b=banco();try{
  const [n1]=b.tabelas.romaneio_notas;n1.nfe_situacao='verificar';n1.nfe_verificar_em=new Date(Date.now()-1000).toISOString();
  assert.equal((await b.call('ana','romaneios/fila','POST',{pausar:true})).statusCode,200);
  assert.equal(b.tabelas.romaneio_agentes[0].fila_pausada,true);
  const p=(await b.call('pc','agente/romaneios/proximo')).data;
  assert.deepEqual([p.acao,p.ativa,p.fila_pausada],['nada',false,true]);
  assert.equal((await b.call('ana','romaneios')).data.agente.fila_pausada,true);
  assert.equal((await b.call('ana','romaneios/fila','POST',{pausar:false})).statusCode,200);
  assert.equal((await b.call('pc','agente/romaneios/proximo')).data.acao,'verificar_nfe');
 }finally{b.close();}
});
