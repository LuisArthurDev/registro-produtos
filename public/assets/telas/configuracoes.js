/* V170 — Configurações → Conector.
 * "Baixar o instalador do Conector": o site gera uma chave nova da loja (até 5 em uso; a que está há mais tempo sem uso
 * é apagada) e cola a configuração (site + chave) no fim do instalador. O instalador põe o Conector em Arquivos de
 * Programas, já configurado, e o deixa abrindo junto com o Windows. A chave nunca aparece na tela. */
export const INSTALADOR_BASE = '/conector/Instalar-Conector-base.exe';

/** Junta o instalador com a configuração: [exe][CFGCONECTOR1][json][tamanho com 10 dígitos][CFGFIM]. */
export function instaladorComConfig(exe, config){
 const enc = new TextEncoder();
 const json = enc.encode(JSON.stringify(config));
 return new Blob([exe, enc.encode('CFGCONECTOR1'), json, enc.encode(String(json.length).padStart(10, '0') + 'CFGFIM')], { type:'application/octet-stream' });
}

export function telaConfiguracoes(ctx) {
 const { $, H, confirmDialog, dtBR, header, pill, request, toast } = ctx;

 async function carregar(){
  const r = await request('/romaneios/agente/chaves');
  const c = r.conector;
  $('#content').innerHTML = header('Configurações', 'Conector Procfit do PC da loja.') +
  `<section class="card card-pad">
    <h2>Conector Procfit</h2>
    <p>${c.online ? pill('Ligado', 'green') : pill('Desligado', 'red')}
     <span class="footer-hint">Último contato: ${dtBR(c.ultimo_contato)}${c.versao ? ' · versão ' + H(c.versao) : ''}</span></p>
    <p class="footer-hint">O instalador já vem com o endereço do site e uma chave nova da loja ${H(r.loja)}. Ele instala o Conector em
     <b>Arquivos de Programas</b>, coloca para abrir junto com o Windows e já liga. Se houver um Conector aberto no PC, ele é fechado e
     reaberto pelo instalador (as configurações e o login do Estoque continuam).</p>
    <p class="footer-hint">Precisa do Python 3 instalado no PC. O Windows pode mostrar "O Windows protegeu o computador": toque em
     <b>Mais informações → Executar assim mesmo</b>.</p>
    <div class="form-actions"><button type="button" class="primary" id="cfg-baixar" ${r.sql074 ? '' : 'disabled'}>Baixar o instalador do Conector</button></div>
    ${r.sql074 ? '' : '<p class="footer-hint">Rode a SQL 074 no Supabase para liberar o download.</p>'}
   </section>
   <section class="card card-pad" style="margin-top:18px">
    <h2>Chaves em uso (${r.chaves.length} de ${r.max})</h2>
    <p class="footer-hint">Cada download gera uma chave. Passando de ${r.max}, a que está há mais tempo sem uso é apagada sozinha. Apague a de um PC que não usa mais o Conector.</p>
    ${r.chaves.length ? `<div class="table-wrap"><table><thead><tr><th>Criada</th><th>Por</th><th>Último uso</th><th>Versão</th><th></th></tr></thead><tbody>${
     r.chaves.map(k => `<tr><td>${dtBR(k.criado_em)}</td><td>${H(k.criado_por)}</td><td>${k.ultimo_uso ? dtBR(k.ultimo_uso) : pill('Nunca usada', 'amber')}</td><td>${H(k.versao || '—')}</td>
      <td><button type="button" class="action-link danger-text cfg-apagar" data-id="${H(k.id)}">Apagar</button></td></tr>`).join('')
    }</tbody></table></div>` : '<p class="footer-hint">Nenhuma chave.</p>'}
   </section>`;

  $('#cfg-baixar').onclick = baixar;
  document.querySelectorAll('.cfg-apagar').forEach(b => b.onclick = async () => {
   if (!await confirmDialog('Apagar chave', 'O Conector que usa esta chave para de funcionar na hora. Apagar?')) return;
   try { await request('/romaneios/agente/chaves/apagar', { method:'POST', body:{ id:b.dataset.id } }); toast('Chave apagada.'); await carregar(); }
   catch (err) { toast(err.message, true); }
  });

  async function baixar(){
   if (!await confirmDialog('Baixar o Conector', `Gerar uma chave nova da loja ${r.loja} e baixar o instalador? As outras chaves continuam valendo (até ${r.max}).`)) return;
   const b = $('#cfg-baixar'); b.disabled = true; b.textContent = 'Preparando…';
   try {
    const resp = await fetch(INSTALADOR_BASE, { cache:'no-store' });
    if (!resp.ok) throw new Error('Instalador não encontrado no site.');
    const exe = await resp.arrayBuffer();
    const k = await request('/romaneios/agente/chave', { method:'POST' });
    const blob = instaladorComConfig(exe, { url:location.origin, chave:k.chave, loja:r.loja });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `Instalar-Conector-Loja-${r.loja}.exe`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    toast('Instalador baixado. Abra o arquivo no PC da loja.');
    await carregar();
   } catch (err) { toast(err.message, true); b.disabled = false; b.textContent = 'Baixar o instalador do Conector'; }
  }
 }
 return carregar();
}
