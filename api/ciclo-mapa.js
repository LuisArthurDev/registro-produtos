// Ciclos operacionais iniciam no dia 20, hora local de São Paulo.
export function inicioCicloMapa(hoje) {
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(String(hoje))) throw new Error('Data inválida');
  const [ano,mes,dia]=hoje.split('-').map(Number);
  const dt=new Date(Date.UTC(ano,mes-1-(dia<20?1:0),20));
  return dt.toISOString().slice(0,10);
}
export function fimCicloMapa(inicio) {
  const [ano,mes]=inicio.split('-').map(Number);
  return new Date(Date.UTC(ano,mes,19)).toISOString().slice(0,10);
}
