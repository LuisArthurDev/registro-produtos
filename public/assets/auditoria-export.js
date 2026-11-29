// CSV de auditoria; campos potencialmente fornecidos por usuários não podem executar fórmulas no Excel.
export function campoCSV(valor){
 let texto=String(valor??'').replace(/\r\n?/g,'\n');
 if(/^[\s\u0000-\u001f]*[=+@-]/.test(texto))texto="'"+texto;
 return '"'+texto.replace(/"/g,'""')+'"';
}
export function csvAuditoria(registros=[]){
 const colunas=['Data (UTC)','Usuário','Operação','Detalhes (JSON)'];
 return '\uFEFF'+[colunas,...registros.map(r=>[r.criado_em||'',r.usuarios?.nome||r.usuario_id||'',r.acao||'',JSON.stringify(r.dados||{})])]
  .map(row=>row.map(campoCSV).join(';')).join('\r\n')+'\r\n';
}
