/* Regras puras de validação (nomes, EAN, datas, prazo da Queima, matrícula). Separado na V93. */
import { bad, norm } from './supabase.js';

export const normalizarNome = s => norm(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ');
export const eanValido = ean => /^\d{8,14}$/.test(String(ean ?? ''));
export const dataValida = iso => { if(!/^\d{4}-\d\d-\d\d$/.test(String(iso)))return false; const dt = new Date(iso+'T00:00:00Z'); return !isNaN(dt) && dt.toISOString().slice(0,10)===iso; };
export function hojeSaoPaulo(data=new Date()){
 const v=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(data).map(x=>[x.type,x.value]));
 return `${v.year}-${v.month}-${v.day}`;
}
// Regra de calendário: o produto precisa vencer em 7 dias ou mais,
// contando a partir da data local da loja em São Paulo. Ex.: 14/11 -> 21/11.
export const limiteMinimoQueima=(hoje=hojeSaoPaulo())=>{
 if(!dataValida(hoje))throw bad('Data atual inválida para Queima.',422);
 const limite=new Date(`${hoje}T00:00:00Z`);
 limite.setUTCDate(limite.getUTCDate()+7);
 return limite.toISOString().slice(0,10);
};
export const prazoInsuficienteParaQueima=(validade,hoje=hojeSaoPaulo())=>!dataValida(validade)||validade<limiteMinimoQueima(hoje);
// Alias legado para clientes da v40; agora inclui validade de 0 a 6 dias.
export const validadeVencidaParaQueima=prazoInsuficienteParaQueima;
const validarRegistroQueima=valor=>{const registro=norm(valor);if(!/^\d{1,20}$/.test(registro))throw bad('Informe o Registro da Queima (número da solicitação Procfit).',422);return registro;};
const validarPrazoQueima=validade=>{if(prazoInsuficienteParaQueima(validade))throw bad('A Queima exige pelo menos 7 dias até a validade (data local de São Paulo).',409);return validade;};
const matriculaNormalizada=v=>{const n=String(v??'').trim();if(!n)return null;if(!/^\d{1,20}$/.test(n))throw bad('Matrícula deve conter somente números.',422);const normal=n.replace(/^0+(?=\d)/,'');if(normal==='0')throw bad('Matrícula não pode conter apenas zeros.',422);return normal;};

export { validarRegistroQueima, validarPrazoQueima, matriculaNormalizada };
