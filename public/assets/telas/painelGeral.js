/* Tela "painelGeral" — separada de app.js na V93, com o código da tela INALTERADO.
 * As dependências chegam do app.js por parâmetro (mesmo padrão de organizacao-secoes.js e visualizacao.js).
 * Lista gerada por análise de escopo: só constantes e funções do app.js, nunca variáveis mutáveis. */
export function telaPainelGeral(ctx, ...args) {
  const { $, H, abrirMeuPin, header, isGeral, navigate, renderRoute, request, state, table, toast } = ctx;
async function painelGeral(){
 const rotaAlvo=state.route;
 const r=await request('/geral',{timeout:55000});const lojas=r.lojas||[],admins=r.administradores||[];
 if(state.route!==rotaAlvo)return;   // trocou de aba enquanto carregava
 $('#content').innerHTML=header('Painel Geral','Administração central. Somente o Administrador Geral pode gerenciar todas as lojas e seus administradores.',
 '<button class="btn-outline" id="geral-change-pin" type="button">Alterar minha senha</button><button class="btn-outline" id="geral-store-new" type="button">Cadastrar loja</button><button class="primary" id="geral-admin-new" type="button">Cadastrar administrador</button>')+
 `<div class="stat-grid"><div class="card stat"><small>Lojas cadastradas</small><strong>${lojas.length}</strong><p>Unidades no Supabase</p></div><div class="card stat"><small>Administradores de loja</small><strong>${admins.length}</strong><p>Contas com perfil administrativo</p></div><div class="card stat"><small>Funcionários</small><strong>${H(r.totais?.funcionarios||0)}</strong></div><div class="card stat"><small>Acesso</small><strong>Geral</strong><p>${state.user?.perfilBase==='admin'?'Acesso duplo: use o botão Painel Conferente no topo.':'Administração geral'}</p></div></div>
 <section class="card card-pad"><h2>Unidades cadastradas</h2>${table(['Loja','Nome','Administradores','Ações'],lojas.map(l=>`<tr><td>${H(l.id)}</td><td>${H(l.nome||'Loja '+l.id)}</td><td>${H(admins.filter(a=>a.loja_id===l.id).map(a=>a.nome).join(', ')||'Nenhum')}</td><td><button type="button" class="btn-outline danger btn-sm" data-excluir-loja="${H(l.id)}" data-loja-nome="${H(l.nome||'Loja '+l.id)}" data-icon-keep-label="true">Excluir</button></td></tr>`))}</section>
 <dialog id="geral-store-dialog" class="dialog" aria-labelledby="geral-store-title"><form id="geral-store-form" class="dialog-inner" autocomplete="off">
 <h2 id="geral-store-title">Cadastrar nova loja</h2><p class="footer-hint">O Painel Geral administra todas as lojas. O cadastro não muda a Loja 151 de origem da sua conta.</p>
 <label>Código da loja<input name="codigo" type="text" inputmode="numeric" pattern="[0-9]{1,12}" maxlength="12" placeholder="Ex.: 152" required></label>
 <label>Nome da loja<input name="nome" type="text" minlength="2" maxlength="120" placeholder="Ex.: Loja 152 - Centro" required></label>
 <p class="error-note" id="geral-store-error" role="alert" hidden></p>
 <div class="dialog-actions"><button type="button" class="btn-outline" id="geral-store-cancel">Cancelar</button><button type="submit" class="primary">Cadastrar loja</button></div>
 </form></dialog>
 <dialog id="geral-del-dialog" class="dialog" aria-labelledby="geral-del-title"><form id="geral-del-form" class="dialog-inner" autocomplete="off">
 <h2 id="geral-del-title">Excluir loja</h2>
 <p class="notice warn" role="alert"><strong>Ação irreversível.</strong> Isto apaga a loja <strong id="geral-del-nome"></strong> e <strong>todos os seus dados</strong>: mapas, lançamentos, funcionários, administradores, histórico, queima, vencidos e transferências. Não há como desfazer.</p>
 <label>Para confirmar, digite o número da loja (<strong id="geral-del-codigo"></strong>)<input name="confirmacao" type="text" inputmode="numeric" autocomplete="off" placeholder="Digite o número da loja" required></label>
 <p class="error-note" id="geral-del-error" role="alert" hidden></p>
 <div class="dialog-actions"><button type="button" class="btn-outline" id="geral-del-cancel">Cancelar</button><button type="submit" class="primary danger">Excluir definitivamente</button></div>
 </form></dialog>`;
 $('#geral-admin-new').onclick=()=>navigate('admins-geral');
 $('#geral-change-pin').onclick=abrirMeuPin;
 $('#geral-store-new').onclick=()=>{
   if(!isGeral())return toast('Acesso exclusivo do Administrador Geral.',true);
   const dlg=$('#geral-store-dialog'),form=$('#geral-store-form');
   form.reset();$('#geral-store-error').hidden=true;dlg.showModal();form.elements.codigo.focus();
 };
 $('#geral-store-cancel').onclick=()=>$('#geral-store-dialog').close();
 $('#geral-store-form').onsubmit=async event=>{
   event.preventDefault();
   if(!isGeral())return toast('Acesso exclusivo do Administrador Geral.',true);
   const form=event.currentTarget,save=form.querySelector('[type=submit]'),error=$('#geral-store-error');
   error.hidden=true;save.disabled=true;
   try{
     const codigo=form.elements.codigo.value.trim(),nome=form.elements.nome.value.trim();
     if(!/^\d{1,12}$/.test(codigo))throw new Error('O código deve ter de 1 a 12 números.');
     if(nome.length<2||nome.length>120)throw new Error('Informe um nome de 2 a 120 caracteres.');
     await request('/geral/lojas',{method:'POST',body:{codigo,nome}});
     $('#geral-store-dialog').close();toast(`Loja ${codigo} cadastrada.`);
     await renderRoute('painel-geral'); // atualiza lista e total; novo cadastro aparece no select dos administradores
   }catch(err){error.textContent=err.message;error.hidden=false;}finally{save.disabled=false;}
 };
 // Exclusão de loja em cascata (irreversível): exige digitar o número exato da loja.
 let lojaExcluir=null;
 $('#content').querySelectorAll('[data-excluir-loja]').forEach(btn=>{btn.onclick=()=>{
   if(!isGeral())return toast('Acesso exclusivo do Administrador Geral.',true);
   lojaExcluir={id:btn.dataset.excluirLoja,nome:btn.dataset.lojaNome};
   const dlg=$('#geral-del-dialog'),form=$('#geral-del-form');
   form.reset();$('#geral-del-error').hidden=true;
   $('#geral-del-nome').textContent=lojaExcluir.nome;$('#geral-del-codigo').textContent=lojaExcluir.id;
   dlg.showModal();form.elements.confirmacao.focus();
 };});
 $('#geral-del-cancel').onclick=()=>$('#geral-del-dialog').close();
 $('#geral-del-form').onsubmit=async event=>{
   event.preventDefault();
   if(!isGeral())return toast('Acesso exclusivo do Administrador Geral.',true);
   const form=event.currentTarget,save=form.querySelector('[type=submit]'),error=$('#geral-del-error');
   error.hidden=true;
   const confirmacao=form.elements.confirmacao.value.trim();
   if(!lojaExcluir||confirmacao!==lojaExcluir.id){error.textContent='Digite o número exato da loja para confirmar.';error.hidden=false;return;}
   save.disabled=true;
   try{
     const res=await request('/geral/lojas/excluir',{method:'POST',body:{codigo:lojaExcluir.id,confirmacao},timeout:55000});
     $('#geral-del-dialog').close();
     toast(`Loja ${lojaExcluir.id} excluída (${res?.resumo?.registros_apagados??0} registros apagados).`);
     lojaExcluir=null;
     await renderRoute('painel-geral');
   }catch(err){error.textContent=err.message;error.hidden=false;}finally{save.disabled=false;}
 };

}
  return painelGeral(...args);
}
