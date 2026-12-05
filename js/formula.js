// Fórmulas: desenho (MathLive, mesmo visual do LaTeX) e janela de edição com teclado de botões.
import * as ML from '../vendor/mathlive/mathlive.min.mjs';

ML.MathfieldElement.fontsDirectory = new URL('../vendor/mathlive/fonts/', import.meta.url).href;
ML.MathfieldElement.soundsDirectory = null;
ML.MathfieldElement.locale = 'pt-BR';
ML.MathfieldElement.decimalSeparator = ',';

// Tira comandos do MathLive que criam link, id, classe ou estilo (uma fórmula pode vir de um colega).
// O comando e o 1º argumento somem; o 2º (o conteúdo) fica.
const PERIGOSOS = /\\(href|url|htmlStyle|htmlData|htmlId|htmlClass|cssId|class|style)(?![a-zA-Z])\s*/g;
function argumento(tex, i) {
  if (tex[i] !== '{') return i; // sem chaves: ignora só o comando
  for (let n = 0, k = i; k < tex.length; k++) {
    if (tex[k] === '\\') { k++; continue; }
    if (tex[k] === '{') n++;
    else if (tex[k] === '}' && --n === 0) return k + 1;
  }
  return tex.length;
}
export function limparTex(tex) {
  let saida = '', i = 0, m;
  PERIGOSOS.lastIndex = 0;
  while ((m = PERIGOSOS.exec(tex))) {
    saida += tex.slice(i, m.index);
    i = argumento(tex, m.index + m[0].length);
    PERIGOSOS.lastIndex = i;
  }
  return saida + tex.slice(i);
}

export function desenharFormulas(raiz) {
  for (const s of raiz.querySelectorAll('span.f[data-tex]')) {
    try {
      s.innerHTML = ML.convertLatexToMarkup(limparTex(s.dataset.tex));
      s.querySelectorAll('a').forEach(a => a.replaceWith(...a.childNodes)); // garantia extra
    }
    catch (e) { s.textContent = s.dataset.tex; }
  }
}

// Abre a janela de fórmula; devolve o LaTeX escolhido (ou null se cancelou)
export function editarFormula(texInicial = '') {
  const dlg = document.getElementById('dlg-formula');
  const campo = dlg.querySelector('math-field');
  campo.value = texInicial;
  campo.mathVirtualKeyboardPolicy = 'manual';
  dlg.showModal();
  requestAnimationFrame(() => { campo.focus(); window.mathVirtualKeyboard?.show(); });
  return new Promise(ok => {
    const fim = valor => {
      window.mathVirtualKeyboard?.hide();
      dlg.close();
      dlg.querySelector('[data-ok]').onclick = dlg.querySelector('[data-cancelar]').onclick = null;
      ok(valor);
    };
    dlg.querySelector('[data-ok]').onclick = () => fim(campo.value.trim() || null);
    dlg.querySelector('[data-cancelar]').onclick = () => fim(null);
    dlg.oncancel = e => { e.preventDefault(); fim(null); };
  });
}
