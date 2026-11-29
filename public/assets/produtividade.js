// Resumo operacional por mapa de funcionário. Não contabiliza abas especiais nem registros excluídos.
const especiais=new Set(['estoque','termolabil','psicotropicos','antibioticos','sem responsável','sem responsavel']);
export function resumoLancamentosPorFuncionario(registros=[]){
 const grupos=new Map();
 for(const r of registros){
  if(r?.excluido_em||Number(r?.quantidade)<=0||r?.tipo_mapa&&r.tipo_mapa!=='funcionario')continue;
  const nome=String(r?.mapa_nome||'').trim();if(!nome||especiais.has(nome.toLocaleLowerCase('pt-BR')))continue;
  const chave=nome.toLocaleLowerCase('pt-BR');let g=grupos.get(chave);
  if(!g){g={funcionario:nome,registros:0,unidades:0};grupos.set(chave,g);}
  g.registros++;g.unidades+=Number(r.quantidade);
 }
 return [...grupos.values()].sort((a,b)=>b.registros-a.registros||a.funcionario.localeCompare(b.funcionario,'pt-BR'));
}
