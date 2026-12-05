/**
 * V139 — Som de bipe em todo o site.
 * - Câmera: o leitor (scanner.js) chama tocarBipe() quando confirma o código.
 * - Leitor físico (pistola/coletor): ele "digita" o código muito rápido e aperta Enter; reconhecido pelo ritmo
 *   das teclas (8+ caracteres, menos de 60 ms entre eles) em qualquer campo de texto do site.
 * O navegador só libera áudio depois de um toque/tecla na página: o contexto é ativado no primeiro gesto.
 */
let ctx = null;

function contexto(){
  try {
    const A = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!A) return null;
    ctx = ctx || new A();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch { return null; }
}

/** Bipe curto de leitor de código de barras (som opcional: sem áudio permitido, nada acontece). */
export function tocarBipe(){
  const c = contexto(); if (!c || c.state !== 'running') return;
  try {
    const t = c.currentTime, osc = c.createOscillator(), gain = c.createGain();
    osc.type = 'square'; osc.frequency.setValueAtTime(2700, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.06, t + 0.005);
    gain.gain.setValueAtTime(0.06, t + 0.075);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    osc.connect(gain).connect(c.destination); osc.start(t); osc.stop(t + 0.11);
  } catch { /* sem som */ }
}

/** Ritmo de leitor físico: true quando as teclas da sequência vieram rápidas como um leitor. */
export function pareceLeitor(tempos, minimo = 8, intervalo = 60){
  if (!Array.isArray(tempos) || tempos.length < minimo) return false;
  const ultimos = tempos.slice(-minimo);
  for (let i = 1; i < ultimos.length; i++) if (ultimos[i] - ultimos[i - 1] > intervalo) return false;
  return true;
}

export function iniciarSomBipe(){
  if (globalThis.__somBipe) return; globalThis.__somBipe = true;
  const ativar = () => { contexto(); };
  document.addEventListener('pointerdown', ativar, { capture:true, passive:true });
  document.addEventListener('keydown', ativar, { capture:true, passive:true });
  let tempos = [];
  document.addEventListener('keydown', e => {
    const alvo = e.target;
    if (!(alvo instanceof HTMLInputElement || alvo instanceof HTMLTextAreaElement)) { tempos = []; return; }
    if (e.key === 'Enter'){ if (pareceLeitor(tempos)) tocarBipe(); tempos = []; return; }
    if (e.key && e.key.length === 1) tempos.push(e.timeStamp || performance.now());
    else if (e.key !== 'Shift') tempos = [];
    if (tempos.length > 40) tempos = tempos.slice(-40);
  }, { capture:true, passive:true });
}
