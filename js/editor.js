// Editor de texto da questão: negrito, itálico, sublinhado, x², x₂, lista, imagem e fórmula.
import { sanitizar } from './esquema.js';
import { desenharFormulas, editarFormula } from './formula.js';

const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const ICONES = {
  bold: '<b>N</b>', italic: '<i>I</i>', underline: '<u>S</u>', superscript: 'x²', subscript: 'x₂',
  lista: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="4" cy="5" r="1.6"/><circle cx="4" cy="10" r="1.6"/><circle cx="4" cy="15" r="1.6"/><path d="M8 5h9M8 10h9M8 15h9" stroke="currentColor" stroke-width="1.8" fill="none"/></svg>',
  imagem: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2.5" y="4" width="15" height="12" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="7" cy="8.5" r="1.6"/><path d="M3 15l5-5 3.5 3.5L14 11l3 3.5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
};

// Reduz a imagem (≤ 1000 px, ~120 KB) para caber no banco gratuito
export async function comprimirImagem(blob, lado = 1000, alvo = 160000) {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, lado / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  let url = '';
  for (const q of [0.85, 0.75, 0.62, 0.5]) {
    url = c.toDataURL('image/webp', q);
    if (!url.startsWith('data:image/webp')) url = c.toDataURL('image/jpeg', q);
    if (url.length <= alvo) break;
  }
  return url;
}

export async function comprimirImagensDoHtml(html) {
  const d = document.createElement('div');
  d.innerHTML = html;
  for (const img of d.querySelectorAll('img')) {
    if (img.src.length < 60000 && /^data:image\/(webp|jpeg)/.test(img.src)) continue;
    try { img.src = await comprimirImagem(await (await fetch(img.src)).blob()); } catch (e) { img.remove(); }
  }
  return d.innerHTML;
}

export function criarEditor(alvo, { html = '', rotulo = 'Texto', compacto = false } = {}) {
  alvo.classList.add('editor');
  if (compacto) alvo.classList.add('compacto');
  alvo.innerHTML = `
    <div class="barra" role="toolbar" aria-label="Formatação de ${esc(rotulo)}">
      <button type="button" data-cmd="bold" title="Negrito (Ctrl+B)">${ICONES.bold}</button>
      <button type="button" data-cmd="italic" title="Itálico (Ctrl+I)">${ICONES.italic}</button>
      <button type="button" data-cmd="underline" title="Sublinhado (Ctrl+U)">${ICONES.underline}</button>
      <button type="button" data-cmd="superscript" title="Expoente">${ICONES.superscript}</button>
      <button type="button" data-cmd="subscript" title="Índice">${ICONES.subscript}</button>
      ${compacto ? '' : `<button type="button" data-cmd="insertUnorderedList" title="Lista">${ICONES.lista}</button>`}
      <button type="button" data-acao="imagem" title="Inserir imagem">${ICONES.imagem}<span>Imagem</span></button>
      <button type="button" data-acao="formula" title="Inserir fórmula" class="bt-formula"><span class="sigma">∑</span><span>Fórmula</span></button>
    </div>
    <div class="area" contenteditable="true" role="textbox" aria-multiline="true" aria-label="${esc(rotulo)}" spellcheck="true"></div>
    <input type="file" accept="image/*" hidden>`;
  const area = alvo.querySelector('.area');
  const arquivo = alvo.querySelector('input[type=file]');
  let faixa = null;
  const guardar = () => { const s = getSelection(); if (s.rangeCount && area.contains(s.anchorNode)) faixa = s.getRangeAt(0).cloneRange(); };
  const restaurar = () => { area.focus(); if (faixa) { const s = getSelection(); s.removeAllRanges(); s.addRange(faixa); } };
  const inserirHtml = h => { restaurar(); document.execCommand('insertHTML', false, h); prontas(); };
  const prontas = () => {
    area.querySelectorAll('span.f').forEach(f => { f.contentEditable = 'false'; f.tabIndex = 0; f.title = 'Clique para editar a fórmula'; });
    desenharFormulas(area);
  };
  ['keyup', 'mouseup', 'blur'].forEach(ev => area.addEventListener(ev, guardar));

  alvo.querySelector('.barra').addEventListener('mousedown', e => e.preventDefault()); // não tira o cursor do texto
  alvo.querySelector('.barra').addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.cmd) { restaurar(); document.execCommand(b.dataset.cmd); guardar(); return; }
    if (b.dataset.acao === 'imagem') { guardar(); arquivo.click(); return; }
    if (b.dataset.acao === 'formula') {
      guardar();
      const tex = await editarFormula('');
      if (tex) inserirHtml(`<span class="f" data-tex="${esc(tex)}"></span>&nbsp;`);
      else restaurar();
    }
  });
  arquivo.onchange = async () => {
    const f = arquivo.files[0];
    arquivo.value = '';
    if (f) inserirHtml(`<img src="${await comprimirImagem(f)}">`);
  };
  area.addEventListener('click', async e => {
    const f = e.target.closest('span.f');
    if (!f || !area.contains(f)) return;
    const tex = await editarFormula(f.dataset.tex);
    if (tex) { f.dataset.tex = tex; desenharFormulas(f.parentNode); }
  });
  area.addEventListener('keydown', async e => {
    const f = e.target.closest?.('span.f');
    if (f && e.key === 'Enter') { e.preventDefault(); f.click(); }
  });
  area.addEventListener('paste', async e => {
    const cd = e.clipboardData;
    const img = [...cd.files].find(f => f.type.startsWith('image/'));
    e.preventDefault();
    if (img) { guardar(); inserirHtml(`<img src="${await comprimirImagem(img)}">`); return; }
    const h = cd.getData('text/html');
    if (h) { guardar(); inserirHtml(await comprimirImagensDoHtml(sanitizar(h))); return; }
    document.execCommand('insertText', false, cd.getData('text/plain'));
  });
  area.addEventListener('drop', async e => {
    const img = [...(e.dataTransfer?.files || [])].find(f => f.type.startsWith('image/'));
    if (!img) return;
    e.preventDefault();
    inserirHtml(`<img src="${await comprimirImagem(img)}">`);
  });

  const api = {
    el: alvo,
    definirHtml(h) { area.innerHTML = sanitizar(h); prontas(); },
    obterHtml() {
      const c = area.cloneNode(true);
      c.querySelectorAll('span.f').forEach(f => { f.textContent = ''; });
      return sanitizar(c.innerHTML);
    },
    vazio() { return !api.obterHtml().replace(/<br>|<p><\/p>/g, '').trim(); },
    foco() { area.focus(); },
  };
  api.definirHtml(html);
  return api;
}
