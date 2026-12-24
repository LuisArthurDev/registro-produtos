/* Tela "notificacoes" — separada de app.js na V93, com o código da tela INALTERADO.
 * As dependências chegam do app.js por parâmetro (mesmo padrão de organizacao-secoes.js e visualizacao.js).
 * Lista gerada por análise de escopo: só constantes e funções do app.js, nunca variáveis mutáveis. */
export function telaNotificacoes(ctx, ...args) {
  const { $, H, ativarPush, canManage, diagnosticarPush, escolhaPush, header, isGeral, pill, recusarPush, renderRoute, request, state, toast, urlWithLoja } = ctx;
async function notificacoes(){
 const d=await request(isGeral()?'/notificacoes/dispositivos':urlWithLoja('/notificacoes/dispositivos'));
 const devices=d.dispositivos||[];
 const own=devices.filter(x=>x.usuario_id===state.user.id);
 const enabled=escolhaPush(state.user)==='sim';
 const isManager=canManage();
 $('#content').innerHTML=header('Notificações','Avisos de validade para todos os usuários que aceitarem receber.')+
 `<section class="card card-pad"><h2>Notificações neste aparelho</h2>
 <p class="footer-hint">Você escolhe receber ou não. Não é necessário marcar Celular próprio ou solicitar aprovação. Os avisos são enviados a cada 8 horas quando há produtos para retirar ou já vencidos na loja.</p>
 <div class="form-actions"><button class="primary" id="push-ativar" type="button">${enabled?'Reativar notificações':'Permitir notificações'}</button><button class="btn-outline" id="push-desativar" type="button">Não receber neste aparelho</button><button class="btn-outline" id="push-atualizar" type="button">Atualizar lista</button><button class="btn-outline" id="push-diagnosticar" type="button">Diagnosticar OneSignal</button></div>
 <p class="footer-hint" id="push-status" role="status">Preferência neste aparelho: ${enabled?'Permitir':'Não receber ou ainda não definida'}.</p></section>`+
 (isManager?`<section class="card card-pad"><h2>Aparelhos inscritos</h2><p class="footer-hint">A assinatura é voluntária e individual. O administrador pode enviar um teste, mas não autoriza outros aparelhos.</p>
 <div class="table-wrap"><table><thead><tr><th>Usuário</th><th>Dispositivo</th><th>Estado</th><th>Ações</th></tr></thead><tbody>${devices.map(v=>`<tr><td>${H(v.funcionario)}</td><td>${H(v.nome_dispositivo||'Navegador')}</td><td>${v.ativo&&v.consentimento_em?pill('Recebendo','green'):pill('Desativado','amber')}</td><td>${v.ativo&&v.consentimento_em?`<button type="button" class="btn-outline" data-push-test="${H(v.id)}">Testar</button>`:'—'}</td></tr>`).join('')||'<tr><td colspan="4">Nenhum aparelho cadastrado nesta loja.</td></tr>'}</tbody></table></div></section>`:
 `<section class="card card-pad"><h2>Meus aparelhos</h2><p class="footer-hint">${own.length?own.map(v=>(v.ativo&&v.consentimento_em?'Recebendo':'Desativado')+' · '+H(v.nome_dispositivo)).join('<br>'):'Nenhum aparelho vinculado à sua conta.'}</p></section>`);
 $('#push-ativar').onclick=async()=>{
   const btn=$('#push-ativar'),status=$('#push-status');btn.disabled=true;status.textContent='Solicitando permissão ao navegador…';
   try{const r=await ativarPush(state.user,request);status.textContent=r.detalhe||'Notificações ativadas.';toast(status.textContent);}
   catch(e){status.textContent=e.message;toast(e.message,true);}finally{btn.disabled=false;}
 };
 $('#push-desativar').onclick=async()=>{const btn=$('#push-desativar');btn.disabled=true;try{await recusarPush(state.user,request);toast('Notificações desativadas neste aparelho.');await renderRoute('notificacoes');}catch(e){toast(e.message,true);btn.disabled=false;}};
 $('#push-atualizar').onclick=()=>renderRoute('notificacoes');
 $('#push-diagnosticar').onclick=async()=>{
   const btn=$('#push-diagnosticar'),status=$('#push-status');btn.disabled=true;status.textContent='Verificando Site URL e Service Worker…';
   try{const d=await diagnosticarPush();status.textContent=`Origem: ${d.origem} · HTTPS: ${d.https?'sim':'não'} · Permissão: ${d.navegador} · SDK: ${d.sdk} · Worker: ${d.worker} · Assinatura: ${d.assinatura} · Push: ${d.canalPush}. Se usar Brave, confira também os serviços de mensagens push nas configurações de privacidade.`;}
   catch(err){status.textContent='Diagnóstico indisponível: '+err.message;}
   finally{btn.disabled=false;}
 };
 document.querySelectorAll('[data-push-test]').forEach(b=>b.onclick=async()=>{
   b.disabled=true;try{const r=await request('/notificacoes/teste',{method:'POST',body:{id:b.dataset.pushTest,...(isGeral()&&state.loja?{loja:state.loja}:{})}});toast(r.detalhe||'Mensagem aceita pelo OneSignal.');}catch(e){toast(e.message,true);}finally{b.disabled=false;}
 });
}
  return notificacoes(...args);
}
