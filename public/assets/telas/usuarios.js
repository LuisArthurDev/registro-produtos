/* Tela "usuarios" — separada de app.js na V93, com o código da tela INALTERADO.
 * As dependências chegam do app.js por parâmetro (mesmo padrão de organizacao-secoes.js e visualizacao.js).
 * Lista gerada por análise de escopo: só constantes e funções do app.js, nunca variáveis mutáveis. */
/* V144: troca de mapas. Mesma chave do SQL 066: lower(btrim(...)). */
export const chaveTroca = v => String(v ?? '').trim().toLowerCase();
/** Seções e grupos presentes nos mapas dos dois (itens e unidades de cada um). */
export function classesTroca(registros){
 const juntar = campo => { const m = new Map();
  for (const r of registros || []){ const k = chaveTroca(r[campo]); if (!k) continue;
   const x = m.get(k) || { nome:String(r[campo]).trim(), a:{ itens:0, un:0 }, b:{ itens:0, un:0 } };
   const lado = r.dono === 'a' ? x.a : x.b; lado.itens++; lado.un += Number(r.quantidade) || 0; m.set(k, x); }
  return [...m.values()].sort((p, q) => p.nome.localeCompare(q.nome, 'pt-BR')); };
 return { secoes:juntar('secao'), grupos:juntar('grupo') };
}
/** O que cada um recebe com a escolha atual (seção OU grupo marcado; mapa inteiro = tudo). */
export function resumoTroca(registros, { todo, secoes = [], grupos = [] }){
 const s = new Set(secoes.map(chaveTroca)), g = new Set(grupos.map(chaveTroca));
 const vai = (registros || []).filter(r => todo || s.has(chaveTroca(r.secao)) || g.has(chaveTroca(r.grupo)));
 const de = d => vai.filter(r => r.dono === d);
 const un = l => l.reduce((t, r) => t + (Number(r.quantidade) || 0), 0);
 return { deA:de('a').length, deB:de('b').length, unA:un(de('a')), unB:un(de('b')) };
}

export function telaUsuarios(ctx, ...args) {
  const { $, H, abrirAtribuicaoPorSecao, confirmDialog, dataBR, dtBR, empty, getMaps, header, isAdmin, openPinReset, pill, printableTable, request, state, table, toast } = ctx;
async function usuarios(){
 if(!isAdmin())throw new Error('Funcionários podem ser gerenciados somente por administradores de loja.');
 const rotaAlvo=state.route;
 // V94: situação do mapa no ciclo atual (20 → 19). Se a consulta falhar, a tela abre normalmente sem a coluna preenchida.
 const [resp,mapasAtivos,ciclo]=await Promise.all([request('/usuarios'),getMaps(),request('/mapa-ciclo').catch(err=>({erro:err.message}))]);
 if(state.route!==rotaAlvo)return;   // trocou de aba enquanto carregava
 const finalizadoEm=new Map((ciclo?.funcionarios||[]).filter(x=>x.finalizado_em).map(x=>[x.usuario_id,x.finalizado_em]));
 // V96: pedidos de finalização feitos pelo próprio funcionário (aguardando aceite / revisão pedida).
 const pedidoDe=new Map((ciclo?.funcionarios||[]).filter(x=>x.pedido_situacao).map(x=>[x.usuario_id,{situacao:x.pedido_situacao,em:x.pedido_em}]));
 const aguardando=()=>[...pedidoDe.entries()].filter(([id,p])=>p.situacao==='pendente'&&!finalizadoEm.has(id)).length;
 const avisoAceite=()=>{const n=aguardando();return n?` <strong class="ciclo-aguardando">${n} mapa(s) aguardando seu aceite.</strong>`:'';};
 const usuarios=(resp.usuarios||[]).filter(u=>u.perfil==='funcionario');
 let ativos=usuarios.filter(u=>u.ativo);
 const counts=new Map();
 const contar=()=>{counts.clear();for(const m of mapasAtivos){if(m.tipo_mapa!=='funcionario')continue;
   const k=m.funcionario_id||`nome:${String(m.mapa_nome||'').toLowerCase()}`;
   counts.set(k,(counts.get(k)||0)+1);
 }};
 contar();
 const quantidadeUsuario=u=>(counts.get(u.id)||0)+(counts.get(`nome:${u.nome.toLowerCase()}`)||0);
 const semResponsavel=()=>mapasAtivos.filter(x=>x.tipo_mapa==='funcionario'&&!x.funcionario_id&&x.mapa_nome==='Sem responsável').length;
 const opUsuario=u=>`<option value="${H(u.id)}">${H(u.nome)}${u.ativo?'':' (inativo)'}</option>`;
 $('#content').innerHTML=header('Funcionários','Edite nomes, transfira lançamentos de qualquer mês e organize as seções sem alterar mapas operacionais.',
 '<button class="primary" id="staff-move-open" type="button">Transferir lançamentos</button><button class="btn-outline" id="staff-swap-open" type="button" data-icon-keep-label>Trocar mapas</button><button class="btn-outline" id="staff-sug-secoes" type="button" data-icon-keep-label>Sugestões sem responsável</button>')+
 `<section class="card card-pad"><div class="filter-row"><input id="staff-search" class="wide" placeholder="Buscar funcionário"><select id="staff-filter"><option value="">Todos</option><option value="ativo">Ativos</option><option value="inativo">Inativos</option><option value="com">Com lançamentos</option><option value="sem">Sem lançamentos</option></select><button class="btn-outline" id="staff-print" type="button">Imprimir</button></div>
 <p id="staff-total" class="footer-hint"></p><div class="notice" style="margin-bottom:14px"><strong>Lançamentos sem responsável:</strong> <span id="staff-sem-responsavel">${semResponsavel()}</span>. Utilize <strong>Transferir lançamentos</strong> para atribuí-los a um novo funcionário.</div><p id="staff-ciclo" class="footer-hint">${ciclo?.inicio?`<strong>Mapa do ciclo:</strong> ${dataBR(ciclo.inicio)} a ${dataBR(ciclo.fim)}. Quando o funcionário sinalizar que terminou, use <strong>Aceitar</strong> ou <strong>Recusar</strong>; também é possível <strong>Concluir mapa</strong> direto.<span id="staff-aguardando">${avisoAceite()}</span>`:`Mapa do ciclo indisponível: ${H(ciclo?.erro||'sem resposta do servidor')}.`}</p><div id="staff-list"></div></section>
 <section class="card card-pad secondary-card"><h2>Adicionar funcionário</h2><form id="user-form" class="form-grid"><label>Nome<input name="nome" maxlength="120" required></label><label>Matrícula (opcional)<input name="matricula" inputmode="numeric" pattern="[0-9]{1,20}" placeholder="0154575"></label><label>PIN inicial<input required type="password" name="pin" inputmode="numeric" pattern="[0-9]{6,12}" autocomplete="new-password"></label><div class="form-actions"><button class="primary">Cadastrar funcionário</button></div></form></section>
 <dialog id="staff-rename-dialog" class="dialog operational-dialog"><form id="staff-rename-form" class="dialog-inner"><h2>Editar nome do funcionário</h2><p class="footer-hint">Todos os lançamentos ativos do mapa acompanharão o novo nome, sem alterar os registros históricos de auditoria.</p><label>Novo nome<input name="nome" maxlength="120" minlength="2" required></label><p role="alert" id="staff-rename-error" class="error-note" hidden></p><div class="dialog-actions"><button class="btn-outline" type="button" data-close-staff>Cancelar</button><button class="primary" type="submit">Salvar nome</button></div></form></dialog>
 <dialog id="staff-delete-dialog" class="dialog operational-dialog"><form id="staff-delete-form" class="dialog-inner"><h2>Excluir funcionário</h2><p id="staff-delete-description" class="notice warn"></p><p class="footer-hint">A conta será desativada e o PIN deixará de funcionar. Nenhum lançamento será apagado. O histórico conservará o nome original.</p>
 <label>O que fazer com os lançamentos?<select name="modo" id="staff-delete-mode"><option value="flutuar">Deixar sem responsável (flutuando)</option><option value="transferir">Transferir todos para outro funcionário</option></select></label>
 <label id="staff-delete-destination-wrap" hidden>Funcionário de destino<select name="destino_id" id="staff-delete-destination"><option value="">Escolha um funcionário</option></select></label>
 <p id="staff-delete-error" role="alert" class="error-note" hidden></p><div class="dialog-actions"><button type="button" class="btn-outline" data-close-staff>Cancelar</button><button type="submit" class="btn-outline danger">Confirmar exclusão</button></div></form></dialog>
 <dialog id="staff-move-dialog" class="dialog operational-dialog staff-move-dialog"><div class="dialog-inner"><h2>Transferir lançamentos</h2><p class="footer-hint">O mês é opcional: deixe em branco para selecionar lançamentos de todos os meses. A seção e a escolha dos itens continuam disponíveis. Escolha um destino ou deixe sem responsável.</p>
 <div class="form-grid"><label>Origem<select id="staff-move-source"><option value="">Escolha um responsável</option>${usuarios.map(opUsuario).join('')}<option value="flutuando">Sem responsável (flutuando)</option></select></label>
 <label>Destino<select id="staff-move-target"><option value="">Escolha um destino</option>${ativos.map(opUsuario).join('')}<option value="flutuando">Sem responsável (flutuando)</option></select></label>
 <label>Mês do lançamento (opcional)<input type="month" id="staff-move-month" aria-describedby="staff-move-month-hint"><small id="staff-move-month-hint">Deixe vazio para considerar todos os meses.</small></label>
 <label>Seção<select id="staff-move-section"><option value="">Todas as seções</option></select></label><label>Grupo<select id="staff-move-group"><option value="">Todos os grupos</option></select></label></div>
 <div class="filter-row" style="margin-top:12px"><button class="btn-outline" id="staff-move-reload" type="button">Consultar lançamentos</button></div>
 <p id="staff-move-summary" class="footer-hint" role="status">Selecione a origem; o mês é opcional.</p>
 <label class="checkbox-label"><input id="staff-move-all" type="checkbox">Transferir <strong>todos</strong> os lançamentos filtrados por mês, seção ou grupo (mesmo os que não aparecem na prévia)</label>
 <div class="staff-move-items" id="staff-move-items"></div>
 <p id="staff-move-error" role="alert" class="error-note" hidden></p>
 <div class="dialog-actions"><button class="btn-outline" type="button" data-close-staff>Cancelar</button><button class="primary" id="staff-move-confirm" type="button">Transferir selecionados</button></div></div></dialog>
 <dialog id="staff-swap-dialog" class="dialog operational-dialog staff-move-dialog"><div class="dialog-inner"><h2>Trocar mapas entre funcionários</h2><p class="footer-hint">Troca definitiva de seções: o que é do primeiro vai para o segundo e o que é do segundo vai para o primeiro, ao mesmo tempo. Quantidade, lote, validade e mês não mudam.</p>
 <div class="form-grid"><label>Funcionário X<select id="staff-swap-a"><option value="">Escolha</option>${ativos.map(opUsuario).join('')}</select></label>
 <label>Funcionário Y<select id="staff-swap-b"><option value="">Escolha</option>${ativos.map(opUsuario).join('')}</select></label>
 <label>O que trocar<select id="staff-swap-mode"><option value="todo">O mapa inteiro</option><option value="partes">Só algumas seções / grupos</option></select></label></div>
 <label class="checkbox-label"><input id="staff-swap-board" type="checkbox" checked>Trocar também no quadro <strong>Seções por Grupo</strong> (no mapa inteiro: todos os grupos dos dois; por partes: os grupos marcados)</label>
 <p id="staff-swap-summary" class="footer-hint" role="status">Escolha os dois funcionários.</p>
 <div id="staff-swap-items"></div>
 <p id="staff-swap-error" role="alert" class="error-note" hidden></p>
 <div class="dialog-actions"><button class="btn-outline" type="button" data-close-staff>Cancelar</button><button class="primary" id="staff-swap-confirm" type="button">Trocar</button></div></div></dialog>`;
 const render=()=>{const q=$('#staff-search').value.toLowerCase().trim(),f=$('#staff-filter').value;
  const filtrados=usuarios.filter(u=>u.nome.toLowerCase().includes(q)&&(f==='ativo'?u.ativo:f==='inativo'?!u.ativo:f==='com'?quantidadeUsuario(u)>0:f==='sem'?quantidadeUsuario(u)===0:true));
  $('#staff-total').textContent=`${filtrados.length} funcionário(s) · ${usuarios.length} conta(s) cadastrada(s) nesta loja.`;
  const situacaoCiclo=u=>{
    if(!ciclo?.inicio||!u.ativo)return '—';
    if(finalizadoEm.has(u.id))return `${pill('Finalizado','green')}<span class="second">${dtBR(finalizadoEm.get(u.id))}</span>`;
    const p=pedidoDe.get(u.id);
    if(p?.situacao==='pendente')return `${pill('Aguardando aceite','amber')}<span class="second">sinalizado ${dtBR(p.em)}</span>`;
    if(p?.situacao==='recusado')return pill('Revisão pedida','red');
    return pill('Em andamento');
  };
  // Com texto visível (data-icon-keep-label): evita confundir com o ✓ de "Permitir celular".
  const botaoCiclo=(acao,id,rotulo,dica)=>`<button class="action-link staff-ciclo-btn" data-icon-keep-label data-staff-ciclo-${acao}="${H(id)}" aria-label="${rotulo}" title="${dica}">${rotulo}</button>`;
  const acaoCiclo=u=>{
    if(!ciclo?.inicio||!u.ativo)return '';
    if(finalizadoEm.has(u.id))return botaoCiclo('desfazer',u.id,'Retomar mapa','Desfazer a finalização: o mapa deste ciclo volta para em andamento');
    if(pedidoDe.get(u.id)?.situacao==='pendente')
      return botaoCiclo('concluir',u.id,'Aceitar','Aceitar a sinalização do funcionário: o mapa fica finalizado no ciclo atual')
        +botaoCiclo('negar',u.id,'Recusar','Recusar a sinalização: o funcionário é avisado para revisar o mapa');
    return botaoCiclo('concluir',u.id,'Concluir mapa','Marcar o mapa deste funcionário como finalizado no ciclo atual');
  };
  $('#staff-list').innerHTML=table(['Funcionário','Matrícula','Loja','Lançamentos','Mapa do ciclo','Situação','Celular próprio','Ações'],filtrados.map(u=>`<tr><td>${H(u.nome)}</td><td>${H(u.matricula||'—')}</td><td>${H(u.loja_id)}</td><td>${quantidadeUsuario(u)}</td><td>${situacaoCiclo(u)}</td><td>${pill(u.ativo?'Ativo':'Inativo',u.ativo?'green':'red')}</td><td>${H(u.celular_proprio?'Sim':'Não')}</td><td class="row-actions" data-acoes-visiveis="0">${acaoCiclo(u)}<button class="action-link" data-staff-matricula="${H(u.id)}">Matrícula</button><button class="action-link" data-staff-rename="${H(u.id)}">Editar nome</button><button class="action-link" data-staff-move="${H(u.id)}">Transferir lançamentos</button>${u.ativo?`<button class="action-link" data-staff-swap="${H(u.id)}">Trocar mapa</button>`:''}<button class="action-link danger-text" data-staff-delete="${H(u.id)}">Excluir</button><button class="action-link" data-user="${H(u.id)}" data-flag="ativo">${u.ativo?'Inativar':'Ativar'}</button><button class="action-link" data-user="${H(u.id)}" data-flag="celular_proprio">${u.celular_proprio?'Bloquear':'Permitir'} celular</button><button class="action-link" data-pin="${H(u.id)}">Redefinir PIN</button></td></tr>`));};
 $('#staff-search').oninput=render;$('#staff-filter').onchange=render;render();
 // V177: depois de cada alteração, contagens, listas de escolha e tabela saem dos dados que já estão na tela.
 const doFuncionario=u=>m=>m.tipo_mapa==='funcionario'&&(m.funcionario_id===u.id||!m.funcionario_id&&m.mapa_nome===u.nome);
 const passarPara=(quais,destino)=>{const d=usuarios.find(u=>u.id===destino);for(const m of mapasAtivos)if(quais(m))Object.assign(m,{funcionario_id:d?.id||null,mapa_nome:d?.nome||'Sem responsável'});};
 const redesenhar=()=>{
  usuarios.sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR'));ativos=usuarios.filter(u=>u.ativo);contar();
  const semDono='<option value="flutuando">Sem responsável (flutuando)</option>';
  $('#staff-move-source').innerHTML='<option value="">Escolha um responsável</option>'+usuarios.map(opUsuario).join('')+semDono;
  $('#staff-move-target').innerHTML='<option value="">Escolha um destino</option>'+ativos.map(opUsuario).join('')+semDono;
  for(const id of ['a','b'])$('#staff-swap-'+id).innerHTML='<option value="">Escolha</option>'+ativos.map(opUsuario).join('');
  $('#staff-sem-responsavel').textContent=semResponsavel();if($('#staff-aguardando'))$('#staff-aguardando').innerHTML=avisoAceite();
  render();
 };
 $('#staff-print').onclick=()=>printableTable('#staff-list',()=>$('#staff-list').innerHTML);
 document.querySelectorAll('[data-close-staff]').forEach(x=>x.onclick=()=>x.closest('dialog').close());
 const renomearDlg=$('#staff-rename-dialog'),renomearForm=$('#staff-rename-form');let renameId='';
 function abrirRenomear(user){renameId=user.id;renomearForm.reset();renomearForm.elements.nome.value=user.nome;$('#staff-rename-error').hidden=true;renomearDlg.showModal();renomearForm.elements.nome.focus();}
 renomearForm.onsubmit=async e=>{e.preventDefault();const novo=renomearForm.elements.nome.value.trim(),btn=renomearForm.querySelector('[type="submit"]');btn.disabled=true;
  try{const r=await request('/usuarios',{method:'PATCH',body:{id:renameId,nome:novo}});renomearDlg.close();toast(`${r.quantidade??0} lançamento(s) atualizado(s) com o novo nome.`);
   const u=usuarios.find(x=>x.id===renameId),quais=mapasAtivos.filter(doFuncionario(u));u.nome=novo;passarPara(m=>quais.includes(m),u.id);redesenhar();}
  catch(err){$('#staff-rename-error').textContent=err.message;$('#staff-rename-error').hidden=false;}finally{btn.disabled=false;}
 };
 const excluirDlg=$('#staff-delete-dialog'),excluirForm=$('#staff-delete-form');let deleteId='';
 function abrirExcluir(user){deleteId=user.id;excluirForm.reset();$('#staff-delete-error').hidden=true;
  $('#staff-delete-description').textContent=`Excluir a conta ${user.nome}? Os ${quantidadeUsuario(user)} lançamento(s) ativos do seu mapa precisam de um destino.`;
  $('#staff-delete-destination').innerHTML='<option value="">Escolha um funcionário</option>'+ativos.filter(x=>x.id!==user.id).map(opUsuario).join('');
  $('#staff-delete-mode').onchange=()=>{const transf=$('#staff-delete-mode').value==='transferir';$('#staff-delete-destination-wrap').hidden=!transf;$('#staff-delete-destination').required=transf;};
  $('#staff-delete-mode').dispatchEvent(new Event('change'));excluirDlg.showModal();
 }
 excluirForm.onsubmit=async e=>{e.preventDefault();const modo=$('#staff-delete-mode').value,destino=$('#staff-delete-destination').value;
  if(modo==='transferir'&&!destino){$('#staff-delete-error').textContent='Selecione um funcionário ativo.';$('#staff-delete-error').hidden=false;return;}
  const resumo=modo==='flutuar'?'sem responsável':`para ${ativos.find(u=>u.id===destino)?.nome||'outro funcionário'}`;
  if(!await confirmDialog('Confirmar exclusão',`Desativar a conta e mover todos os seus lançamentos ${resumo}? Esta operação será auditada.`))return;
  const btn=excluirForm.querySelector('[type="submit"]');btn.disabled=true;
  try{const r=await request('/usuarios',{method:'DELETE',body:{id:deleteId,modo,destino_id:modo==='transferir'?destino:null}});excluirDlg.close();toast(`Funcionário excluído. ${r.quantidade??0} lançamento(s) preservados e movidos.`);
   const u=usuarios.find(x=>x.id===deleteId);passarPara(doFuncionario(u),modo==='transferir'?destino:'');usuarios.splice(usuarios.indexOf(u),1);redesenhar();}
  catch(err){$('#staff-delete-error').textContent=err.message;$('#staff-delete-error').hidden=false;}finally{btn.disabled=false;}
 };
 let todosOsItens=[];let selecionados=new Set();let cacheOrigem='';let cacheMes='';
 const moveDlg=$('#staff-move-dialog'),selectOrigem=$('#staff-move-source'),selectDestino=$('#staff-move-target'),selectMes=$('#staff-move-month'),selectSecao=$('#staff-move-section'),selectGrupo=$('#staff-move-group');
 function abrirMover(usuario=null){selectOrigem.value=usuario?.id||'';selectDestino.value='';selectMes.value='';selectSecao.innerHTML='<option value="">Todas as seções</option>';selectGrupo.innerHTML='<option value="">Todos os grupos</option>';
  $('#staff-move-all').checked=false;$('#staff-move-error').hidden=true;$('#staff-move-summary').textContent='Escolha a origem. Se desejar, filtre por mês ou seção.';$('#staff-move-items').innerHTML='';todosOsItens=[];selecionados.clear();cacheOrigem='';cacheMes='';moveDlg.showModal();if(usuario)void consultarItens();}
 async function consultarItens(){const origem=selectOrigem.value,mes=selectMes.value;
  if(!origem||(mes&&!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes))){$('#staff-move-summary').textContent='Selecione uma origem e, se informado, um mês válido.';return;}
  const btn=$('#staff-move-reload');btn.disabled=true;$('#staff-move-summary').textContent='Consultando lançamentos…';$('#staff-move-error').hidden=true;
  try{const r=await request('/usuarios/lancamentos?origem='+encodeURIComponent(origem)+(mes?'&mes='+encodeURIComponent(mes):''));
   todosOsItens=r.registros||[];selecionados.clear();cacheOrigem=origem;cacheMes=mes;
   const grupoAnterior=selectGrupo.value;
   const grupos=[...new Set(todosOsItens.map(x=>x.grupo).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
   selectGrupo.innerHTML='<option value="">Todos os grupos</option>'+grupos.map(grupo=>`<option value="${H(grupo)}">${H(grupo)}</option>`).join('');
   if(grupos.includes(grupoAnterior))selectGrupo.value=grupoAnterior;
   const anterior=selectSecao.value;selectSecao.innerHTML='<option value="">Todas as seções</option>'+(r.secoes||[]).map(sec=>`<option value="${H(sec)}">${H(sec)}</option>`).join('');
   if([...selectSecao.options].some(o=>o.value===anterior))selectSecao.value=anterior;$('#staff-move-all').checked=false;desenharItens();
  }catch(err){todosOsItens=[];selecionados.clear();$('#staff-move-summary').textContent='Consulta indisponível.';$('#staff-move-error').textContent=err.message;$('#staff-move-error').hidden=false;}
  finally{btn.disabled=false;}
 }
 function itensFiltrados(){return todosOsItens.filter(x=>(!selectSecao.value||x.secao.toLowerCase().trim()===selectSecao.value.toLowerCase().trim())&&(!selectGrupo.value||x.grupo===selectGrupo.value));}
 function desenharItens(){const filtrados=itensFiltrados(),todos=$('#staff-move-all').checked;
  $('#staff-move-summary').textContent=`${filtrados.length} lançamento(s) · ${selecionados.size} selecionado(s) · ${cacheMes?'mês '+cacheMes:'todos os meses'}. ${filtrados.length>150?'Mostrando os primeiros 150; use “todos os filtrados” para incluir os demais.':''}`;
  $('#staff-move-items').innerHTML=filtrados.length?filtrados.slice(0,150).map(x=>`<label class="staff-move-item"><input type="checkbox" data-transfer-item="${H(x.id)}" ${selecionados.has(x.id)?'checked':''} ${todos?'disabled':''}><span><strong>${H(x.descricao||x.ean)}</strong><small>${H(x.secao||'Sem seção')} · EAN ${H(x.ean)} · Lote ${H(x.lote)} · Val. ${dataBR(x.validade)} · ${H(x.quantidade)} un.</small></span></label>`).join(''):empty('Nenhum lançamento encontrado para os filtros escolhidos.');
  $('#staff-move-confirm').textContent=todos?`Transferir todos (${filtrados.length})`:`Transferir selecionados (${selecionados.size})`;
 }
 $('#staff-move-items').onchange=e=>{const box=e.target.closest('[data-transfer-item]');if(!box)return;if(box.checked)selecionados.add(box.dataset.transferItem);else selecionados.delete(box.dataset.transferItem);desenharItens();};
 $('#staff-move-all').onchange=()=>{selecionados.clear();desenharItens();};
 selectSecao.onchange=()=>{selecionados.clear();$('#staff-move-all').checked=false;desenharItens();};
 selectGrupo.onchange=selectSecao.onchange;
 selectOrigem.onchange=()=>{cacheOrigem='';void consultarItens();};selectMes.onchange=()=>{cacheMes='';void consultarItens();};
 $('#staff-move-reload').onclick=consultarItens;
 $('#staff-move-open').onclick=()=>abrirMover();
 $('#staff-sug-secoes').onclick=()=>abrirAtribuicaoPorSecao('mapas',lotes=>{for(const l of lotes){const s=new Set(l.ids);passarPara(m=>s.has(m.id),l.responsavel_id);}redesenhar();});
 $('#staff-move-confirm').onclick=async()=>{
  const origem=selectOrigem.value,destino=selectDestino.value,mes=selectMes.value,secao=selectSecao.value,todos=$('#staff-move-all').checked;
  if(!origem||!destino||origem===destino){$('#staff-move-error').textContent='Escolha origem e destino diferentes.';$('#staff-move-error').hidden=false;return;}
  if(cacheOrigem!==origem||cacheMes!==mes){$('#staff-move-error').textContent='Atualize a consulta antes de transferir.';$('#staff-move-error').hidden=false;return;}
  const filtrados=itensFiltrados();const ids=filtrados.filter(x=>todos||selecionados.has(x.id)).map(x=>x.id);
  const todosNoServidor=todos&&!selectGrupo.value;
  if(!todosNoServidor&&ids.length>1000){toast('Selecione até 1000 itens por operação. Use o filtro de mês para dividir o grupo.',true);return;}
  if(!(todos?filtrados.length:ids.length)){$('#staff-move-error').textContent='Selecione pelo menos um produto ou todos os filtrados.';$('#staff-move-error').hidden=false;return;}
  const descricaoDestino=destino==='flutuando'?'Sem responsável':usuarios.find(u=>u.id===destino)?.nome;
  const total=todos?filtrados.length:ids.length;
  if(!await confirmDialog('Transferir lançamentos',`Transferir ${total} lançamento(s) de ${mes?'mês '+mes:'todos os meses'}, seção ${secao||'todas'}, grupo ${selectGrupo.value||'todos'}, para ${descricaoDestino}?`))return;
  const btn=$('#staff-move-confirm');btn.disabled=true;$('#staff-move-error').hidden=true;
  try{const r=await request('/usuarios/transferir',{method:'POST',body:{origem,destino,mes,secao,todos:todosNoServidor,ids:todosNoServidor?[]:ids}});
   moveDlg.close();toast(`${r.quantidade??0} lançamento(s) transferido(s).`);const s=new Set(ids);passarPara(m=>s.has(m.id),destino);redesenhar();
  }catch(err){$('#staff-move-error').textContent=err.message;$('#staff-move-error').hidden=false;}
  finally{btn.disabled=false;}
 };
 // V144: trocar mapas entre dois funcionários (mapa inteiro ou por seção/grupo).
 const swapDlg=$('#staff-swap-dialog'),swapA=$('#staff-swap-a'),swapB=$('#staff-swap-b'),swapModo=$('#staff-swap-mode');
 let swapRegs=[],swapChave='';const swapSec=new Set(),swapGru=new Set();
 const nomeDe=id=>usuarios.find(u=>u.id===id)?.nome||'?';
 const swapErro=msg=>{$('#staff-swap-error').textContent=msg||'';$('#staff-swap-error').hidden=!msg;};
 function abrirTroca(usuario=null){swapA.value=usuario?.id||'';swapB.value='';swapModo.value='todo';$('#staff-swap-board').checked=true;
  swapRegs=[];swapChave='';swapSec.clear();swapGru.clear();swapErro('');desenharTroca();swapDlg.showModal();}
 async function consultarTroca(){
  const a=swapA.value,b=swapB.value;swapErro('');
  if(!a||!b||a===b){swapRegs=[];swapChave='';desenharTroca();return;}
  const chave=a+'|'+b;$('#staff-swap-summary').textContent='Consultando os mapas dos dois…';
  try{const r=await request('/usuarios/troca-mapas?a='+encodeURIComponent(a)+'&b='+encodeURIComponent(b));
   if(swapA.value+'|'+swapB.value!==chave)return;                    // trocou a escolha durante a consulta
   swapRegs=r.registros||[];swapChave=chave;swapSec.clear();swapGru.clear();}
  catch(err){swapRegs=[];swapChave='';swapErro(err.message);}
  desenharTroca();
 }
 function desenharTroca(){
  const a=swapA.value,b=swapB.value,partes=swapModo.value==='partes',pronto=!!swapChave&&swapChave===a+'|'+b;
  const box=$('#staff-swap-items'),btn=$('#staff-swap-confirm');
  if(!pronto){box.innerHTML='';$('#staff-swap-summary').textContent=a&&b&&a===b?'Escolha dois funcionários diferentes.':'Escolha os dois funcionários.';btn.disabled=true;btn.textContent='Trocar';return;}
  const nA=nomeDe(a),nB=nomeDe(b),{secoes,grupos}=classesTroca(swapRegs);
  const lista=(titulo,itens,marcados,tipo)=>`<h3>${titulo}</h3>`+(itens.length?itens.map(x=>`<label class="staff-move-item"><input type="checkbox" data-swap-${tipo}="${H(x.nome)}" ${marcados.has(chaveTroca(x.nome))?'checked':''}><span><strong>${H(x.nome)}</strong><small>${H(nA)}: ${x.a.itens} item(ns), ${x.a.un} un. · ${H(nB)}: ${x.b.itens} item(ns), ${x.b.un} un.</small></span></label>`).join(''):empty('Nada nos mapas dos dois.'));
  box.innerHTML=partes?`<p class="footer-hint">Marque as seções e/ou os grupos que trocam de dono. Um item entra se a seção <strong>ou</strong> o grupo dele estiver marcado.</p>${lista('Seções',secoes,swapSec,'sec')}${lista('Grupos',grupos,swapGru,'gru')}`:'';
  const r=resumoTroca(swapRegs,{todo:!partes,secoes:[...swapSec],grupos:[...swapGru]});
  $('#staff-swap-summary').innerHTML=`<strong>${H(nB)}</strong> recebe ${r.deA} lançamento(s) (${r.unA} un.) de ${H(nA)} · <strong>${H(nA)}</strong> recebe ${r.deB} lançamento(s) (${r.unB} un.) de ${H(nB)}.`;
  btn.disabled=partes&&!swapSec.size&&!swapGru.size;
  btn.textContent=`Trocar (${r.deA+r.deB} lançamento(s))`;
 }
 swapA.onchange=consultarTroca;swapB.onchange=consultarTroca;swapModo.onchange=desenharTroca;
 $('#staff-swap-items').onchange=e=>{const s=e.target.closest('[data-swap-sec]'),g=e.target.closest('[data-swap-gru]');if(!s&&!g)return;
  const set=s?swapSec:swapGru,k=chaveTroca(s?s.dataset.swapSec:g.dataset.swapGru);if(e.target.checked)set.add(k);else set.delete(k);desenharTroca();};
 $('#staff-swap-open').onclick=()=>abrirTroca();
 $('#staff-swap-confirm').onclick=async()=>{
  const a=swapA.value,b=swapB.value,partes=swapModo.value==='partes',quadro=$('#staff-swap-board').checked;
  if(!a||!b||a===b||swapChave!==a+'|'+b){swapErro('Escolha dois funcionários diferentes.');return;}
  const nomes=(set,itens)=>itens.filter(x=>set.has(chaveTroca(x.nome))).map(x=>x.nome);
  const {secoes,grupos}=classesTroca(swapRegs),secSel=nomes(swapSec,secoes),gruSel=nomes(swapGru,grupos);
  const r=resumoTroca(swapRegs,{todo:!partes,secoes:secSel,grupos:gruSel});
  const oque=partes?[secSel.length?`seções: ${secSel.join(', ')}`:'',gruSel.length?`grupos: ${gruSel.join(', ')}`:''].filter(Boolean).join('; '):'o mapa inteiro';
  if(!await confirmDialog('Trocar mapas',`Trocar ${oque} entre ${nomeDe(a)} e ${nomeDe(b)}? ${nomeDe(b)} recebe ${r.deA} lançamento(s) de ${nomeDe(a)} e ${nomeDe(a)} recebe ${r.deB} de ${nomeDe(b)}.${quadro?' O quadro Seções por Grupo também é trocado.':''} A operação fica registrada na auditoria.`))return;
  const btn=$('#staff-swap-confirm');btn.disabled=true;swapErro('');
  try{const x=await request('/usuarios/trocar-mapas',{method:'POST',body:{a,b,modo:partes?'partes':'todo',secoes:secSel,grupos:gruSel,trocar_quadro:quadro},retries:0,timeout:58000});
   swapDlg.close();toast(`Mapas trocados: ${x.de_a_para_b??0} para ${nomeDe(b)}, ${x.de_b_para_a??0} para ${nomeDe(a)}${quadro?`; ${x.grupos_quadro??0} grupo(s) trocado(s) no quadro`:''}.`);
   const secs=new Set(secSel.map(chaveTroca)),grus=new Set(gruSel.map(chaveTroca)),vai=new Map(swapRegs.filter(y=>!partes||secs.has(chaveTroca(y.secao))||grus.has(chaveTroca(y.grupo))).map(y=>[y.id,y.dono]));
   passarPara(m=>vai.get(m.id)==='a',b);passarPara(m=>vai.get(m.id)==='b',a);redesenhar();}
  catch(err){swapErro(err.message);btn.disabled=false;}
 };
 $('#staff-list').onclick=async e=>{
  // V94/V96: concluir (ou aceitar a sinalização), recusar a sinalização, ou retomar o mapa no ciclo atual.
  const cicloBtn=e.target.closest('[data-staff-ciclo-concluir],[data-staff-ciclo-desfazer],[data-staff-ciclo-negar]');
  if(cicloBtn){
   const acao=cicloBtn.hasAttribute('data-staff-ciclo-concluir')?'concluir':cicloBtn.hasAttribute('data-staff-ciclo-negar')?'negar':'desfazer';
   const u=usuarios.find(x=>x.id===(cicloBtn.dataset.staffCicloConcluir||cicloBtn.dataset.staffCicloDesfazer||cicloBtn.dataset.staffCicloNegar));if(!u)return;
   const periodo=`${dataBR(ciclo.inicio)} a ${dataBR(ciclo.fim)}`,sinalizou=pedidoDe.get(u.id)?.situacao==='pendente';
   const textos={
    concluir:[sinalizou?'Aceitar finalização':'Concluir mapa do ciclo',`${sinalizou?`${u.nome} sinalizou que terminou o mapa. Aceitar e marcar`:`Marcar o mapa de ${u.nome}`} como finalizado no ciclo ${periodo}? A marcação não bloqueia novos lançamentos e fica registrada no histórico.`],
    negar:['Recusar finalização',`Recusar a sinalização de ${u.nome}? Ele(a) verá "revisão pedida" e poderá sinalizar de novo depois de conferir o mapa.`],
    desfazer:['Desfazer finalização',`Voltar o mapa de ${u.nome} para "em andamento" no ciclo ${periodo}? A correção fica registrada no histórico.`]};
   if(!await confirmDialog(...textos[acao]))return;
   cicloBtn.disabled=true;
   try{
    const r=await request(acao==='negar'?'/mapa-ciclo/recusar':'/mapa-ciclo',{method:acao==='desfazer'?'DELETE':'POST',body:{funcionario_id:u.id,confirmar:true}});
    toast(acao==='concluir'?`Mapa de ${u.nome} finalizado no ciclo ${periodo}.`:acao==='negar'?`Sinalização de ${u.nome} recusada: revisão pedida.`:`Mapa de ${u.nome} voltou para em andamento.`);
    if(acao==='concluir')finalizadoEm.set(u.id,r.finalizado_em||new Date().toISOString());
    else if(acao==='negar')pedidoDe.set(u.id,{...pedidoDe.get(u.id),situacao:'recusado'});
    else{finalizadoEm.delete(u.id);pedidoDe.delete(u.id);}
    redesenhar();
   }catch(err){toast(err.message,true);cicloBtn.disabled=false;}
   return;
  }
  const matricula=e.target.closest('[data-staff-matricula]');if(matricula){const u=usuarios.find(v=>v.id===matricula.dataset.staffMatricula);if(!u)return;const valor=prompt(`Matrícula de ${u.nome} (deixe vazio para remover):`,u.matricula||'');if(valor===null)return;try{await request('/usuarios',{method:'PATCH',body:{id:u.id,matricula:valor}});toast('Matrícula atualizada.');u.matricula=valor.trim()||null;render();}catch(err){toast(err.message,true);}return;}

  const rn=e.target.closest('[data-staff-rename]'),del=e.target.closest('[data-staff-delete]'),move=e.target.closest('[data-staff-move]');
  if(rn){const u=usuarios.find(x=>x.id===rn.dataset.staffRename);if(u)abrirRenomear(u);return;}
  if(del){const u=usuarios.find(x=>x.id===del.dataset.staffDelete);if(u)abrirExcluir(u);return;}
  if(move){const u=usuarios.find(x=>x.id===move.dataset.staffMove);if(u)abrirMover(u);return;}
  const swap=e.target.closest('[data-staff-swap]');if(swap){const u=usuarios.find(x=>x.id===swap.dataset.staffSwap);if(u)abrirTroca(u);return;}
  const pin=e.target.closest('[data-pin]');if(pin){const u=usuarios.find(x=>x.id===pin.dataset.pin);if(u)openPinReset(u);return;}
  const b=e.target.closest('[data-user]');if(!b)return;const u=usuarios.find(x=>x.id===b.dataset.user);if(!u)return;const flag=b.dataset.flag;
  if(!await confirmDialog('Alterar funcionário',`Confirmar alteração de ${flag==='ativo'?'situação':'autorização de celular'} de ${u.nome}?`))return;
  try{
   await request('/usuarios',{method:'PATCH',body:{id:u.id,[flag]:!u[flag]}});
   // Invalidar o cadastro local; o próximo seletor obterá a lista atualizada do servidor.
   state.staff=[];
   toast(flag==='ativo'?(u.ativo?'Funcionário inativado.':'Funcionário ativado e disponível nas listas.'):'Funcionário atualizado.');
   if(flag==='ativo'&&u.ativo)passarPara(doFuncionario(u),'');      // inativar deixa os lançamentos sem responsável
   u[flag]=!u[flag];redesenhar();
   if(flag==='ativo'&&u.ativo){
     // O filtro 'Inativos' escondia a conta recém-ativada.
     const filtro=$('#staff-filter');
     if(filtro){filtro.value='';filtro.dispatchEvent(new Event('change',{bubbles:true}));}
   }
  }catch(err){toast(err.message,true);}
 };
 $('#user-form').onsubmit=async e=>{e.preventDefault();const f=e.target;try{const r=await request('/usuarios',{method:'POST',body:{...Object.fromEntries(new FormData(f)),perfil:'funcionario'}});toast('Funcionário cadastrado.');f.reset();
  usuarios.push({...r.usuario,loja_id:r.usuario.loja,ativo:true,celular_proprio:false});state.staff=[];redesenhar();}catch(err){toast(err.message,true);}};
}
  return usuarios(...args);
}
