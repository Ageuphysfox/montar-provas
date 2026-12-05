// Equação do Word (OMML) → LaTeX, para o editor de fórmulas (MathLive).
import { primeiro, filhos, textoDe, val } from './xml.js';

const SIMBOLOS = {
  'α': '\\alpha ', 'β': '\\beta ', 'γ': '\\gamma ', 'δ': '\\delta ', 'ε': '\\varepsilon ', 'ζ': '\\zeta ', 'η': '\\eta ',
  'θ': '\\theta ', 'ϑ': '\\vartheta ', 'ι': '\\iota ', 'κ': '\\kappa ', 'λ': '\\lambda ', 'μ': '\\mu ', 'ν': '\\nu ',
  'ξ': '\\xi ', 'π': '\\pi ', 'ρ': '\\rho ', 'σ': '\\sigma ', 'τ': '\\tau ', 'υ': '\\upsilon ', 'φ': '\\phi ',
  'ϕ': '\\phi ', 'χ': '\\chi ', 'ψ': '\\psi ', 'ω': '\\omega ', 'Γ': '\\Gamma ', 'Δ': '\\Delta ', '∆': '\\Delta ',
  'Θ': '\\Theta ', 'Λ': '\\Lambda ', 'Ξ': '\\Xi ', 'Π': '\\Pi ', 'Σ': '\\Sigma ', 'Φ': '\\Phi ', 'Ψ': '\\Psi ',
  'Ω': '\\Omega ', '·': '\\cdot ', '⋅': '\\cdot ', '×': '\\times ', '÷': '\\div ', '±': '\\pm ', '∓': '\\mp ',
  '≤': '\\le ', '≥': '\\ge ', '≠': '\\ne ', '≈': '\\approx ', '≅': '\\cong ', '≡': '\\equiv ', '∝': '\\propto ',
  '→': '\\to ', '←': '\\leftarrow ', '⇒': '\\Rightarrow ', '⇔': '\\Leftrightarrow ', '∞': '\\infty ', '°': '^{\\circ}',
  '−': '-', '∂': '\\partial ', '∇': '\\nabla ', '∈': '\\in ', '∉': '\\notin ', '⊂': '\\subset ', '∪': '\\cup ',
  '∩': '\\cap ', '∅': '\\emptyset ', '∀': '\\forall ', '∃': '\\exists ', '…': '\\ldots ', '⋯': '\\cdots ', '′': "'",
  '%': '\\%', '#': '\\#', '&': '\\&', '$': '\\$', '{': '\\{', '}': '\\}', '\\': '\\backslash ', '_': '\\_', '^': '\\^{}',
  ' ': ' ', ' ': ' ',
};
const NARY = { '∑': '\\sum', '∏': '\\prod', '∫': '\\int', '∬': '\\iint', '∭': '\\iiint', '∮': '\\oint', '⋃': '\\bigcup', '⋂': '\\bigcap' };
const ACENTO = { '⃗': '\\vec', '→': '\\vec', '̂': '\\hat', '^': '\\hat', '̇': '\\dot', '̈': '\\ddot', '̅': '\\overline', '¯': '\\overline', '̃': '\\tilde', '~': '\\tilde' };
const FUNCOES = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'log', 'ln', 'exp', 'lim', 'max', 'min', 'sen', 'tg']);
const DELIM = { '(': '(', ')': ')', '[': '[', ']': ']', '{': '\\{', '}': '\\}', '|': '|', '‖': '\\|', '⌊': '\\lfloor ', '⌋': '\\rfloor ', '⌈': '\\lceil ', '⌉': '\\rceil ', '⟨': '\\langle ', '⟩': '\\rangle ', '': '.' };

const simb = s => [...s].map(c => SIMBOLOS[c] ?? c).join('');
const filhosDe = (no, nome) => conv(primeiro(no, nome));
const grupo = s => (s.length === 1 ? s : `{${s}}`);

function run(no) {
  const t = filhos(no, 'm:t').map(textoDe).join('');
  const rPr = primeiro(no, 'm:rPr');
  const normal = rPr && (primeiro(rPr, 'm:nor') || val(rPr, 'm:sty') === 'p');
  if (normal && /[A-Za-z]/.test(t)) return `\\mathrm{${simb(t)}}`;
  return simb(t);
}

function conv(no) {
  if (!no) return '';
  if (no.texto !== undefined) return '';
  switch (no.nome) {
    case 'm:r': return run(no);
    case 'm:f': {
      const n = filhosDe(no, 'm:num'), d = filhosDe(no, 'm:den');
      return val(primeiro(no, 'm:fPr'), 'm:type') === 'lin' ? `${grupo(n)}/${grupo(d)}` : `\\frac{${n}}{${d}}`;
    }
    case 'm:sSup': return `${grupo(filhosDe(no, 'm:e'))}^{${filhosDe(no, 'm:sup')}}`;
    case 'm:sSub': return `${grupo(filhosDe(no, 'm:e'))}_{${filhosDe(no, 'm:sub')}}`;
    case 'm:sSubSup': return `${grupo(filhosDe(no, 'm:e'))}_{${filhosDe(no, 'm:sub')}}^{${filhosDe(no, 'm:sup')}}`;
    case 'm:sPre': return `{}_{${filhosDe(no, 'm:sub')}}^{${filhosDe(no, 'm:sup')}}${filhosDe(no, 'm:e')}`;
    case 'm:rad': {
      const g = filhosDe(no, 'm:deg'), e = filhosDe(no, 'm:e');
      const esconde = val(primeiro(no, 'm:radPr'), 'm:degHide');
      return g && esconde !== '1' && esconde !== 'on' ? `\\sqrt[${g}]{${e}}` : `\\sqrt{${e}}`;
    }
    case 'm:d': {
      const pr = primeiro(no, 'm:dPr');
      const ab = val(pr, 'm:begChr'), fe = val(pr, 'm:endChr'), sep = val(pr, 'm:sepChr');
      const partes = filhos(no, 'm:e').map(conv).join(simb(sep ?? '|'));
      return `\\left${DELIM[ab ?? '('] ?? simb(ab)}${partes}\\right${DELIM[fe ?? ')'] ?? simb(fe)}`;
    }
    case 'm:nary': {
      const pr = primeiro(no, 'm:naryPr');
      const c = val(pr, 'm:chr');
      let s = NARY[c ?? '∫'] ?? simb(c);
      const sub = filhosDe(no, 'm:sub'), sup = filhosDe(no, 'm:sup');
      if (sub && val(pr, 'm:subHide') !== '1') s += `_{${sub}}`;
      if (sup && val(pr, 'm:supHide') !== '1') s += `^{${sup}}`;
      return `${s}{${filhosDe(no, 'm:e')}}`;
    }
    case 'm:acc': {
      const c = val(primeiro(no, 'm:accPr'), 'm:chr');
      return `${ACENTO[c ?? '̂'] ?? '\\hat'}{${filhosDe(no, 'm:e')}}`;
    }
    case 'm:bar': {
      const pos = val(primeiro(no, 'm:barPr'), 'm:pos');
      return `${pos === 'top' ? '\\overline' : '\\underline'}{${filhosDe(no, 'm:e')}}`;
    }
    case 'm:func': {
      const nome = textoDe(primeiro(no, 'm:fName')).trim();
      const cab = FUNCOES.has(nome) ? `\\${nome === 'sen' ? 'operatorname{sen}' : nome === 'tg' ? 'operatorname{tg}' : nome}` : `\\operatorname{${simb(nome)}}`;
      return `${cab}{${filhosDe(no, 'm:e')}}`;
    }
    case 'm:limLow': {
      const e = filhosDe(no, 'm:e'), l = filhosDe(no, 'm:lim');
      return /^(\\lim|lim|\\mathrm\{lim\})$/.test(e) ? `\\lim_{${l}}` : `\\underset{${l}}{${e}}`;
    }
    case 'm:limUpp': return `\\overset{${filhosDe(no, 'm:lim')}}{${filhosDe(no, 'm:e')}}`;
    case 'm:groupChr': return `\\underbrace{${filhosDe(no, 'm:e')}}`;
    case 'm:eqArr': return `\\begin{aligned}${filhos(no, 'm:e').map(conv).join('\\\\')}\\end{aligned}`;
    case 'm:m': return `\\begin{matrix}${filhos(no, 'm:mr').map(l => filhos(l, 'm:e').map(conv).join('&')).join('\\\\')}\\end{matrix}`;
    default:
      if (no.nome.endsWith('Pr')) return '';
      return no.filhos.map(conv).join('');
  }
}

export function ommlParaLatex(oMath) {
  return conv(oMath).replace(/\s+$/, '').replace(/ {2,}/g, ' ');
}
