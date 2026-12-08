// Conteúdo rico das questões: só estas marcas passam (ao salvar e ao mostrar).
//   p br b i u sub sup ul ol li · img (só data:image png/jpeg/gif/webp, com data-tam e data-pos) · span.f[data-tex] (fórmula)
const MANTER = { P: 'p', BR: 'br', B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', SUB: 'sub', SUP: 'sup', UL: 'ul', OL: 'ol', LI: 'li' };
const BLOCO = new Set(['DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'TABLE', 'TR']);
const APAGAR = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TEMPLATE', 'NOSCRIPT', 'SVG', 'MATH', 'TITLE', 'META', 'LINK', 'XML', 'HEAD']);
// tamanho (pequena/média/grande) e posição (esquerda/centro/direita/ao lado do texto, à direita ou à esquerda) da imagem
export const IMG_ATRIBUTOS = { 'data-tam': ['p', 'm', 'g'], 'data-pos': ['e', 'c', 'd', 'lado', 'lado-e', 'linha'] };
const IMG_OK = /^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=\s]+$/i;

function limpar(origem, destino, doc) {
  for (const no of [...origem.childNodes]) {
    if (no.nodeType === 3) { destino.append(doc.createTextNode(no.nodeValue)); continue; }
    if (no.nodeType !== 1) continue;
    const tag = no.tagName.toUpperCase();
    if (APAGAR.has(tag)) continue;
    if (tag === 'IMG') {
      const src = no.getAttribute('src') || '';
      if (IMG_OK.test(src)) {
        const i = doc.createElement('img');
        i.setAttribute('src', src.replace(/\s+/g, ''));
        for (const [atr, ok] of Object.entries(IMG_ATRIBUTOS)) if (ok.includes(no.getAttribute(atr))) i.setAttribute(atr, no.getAttribute(atr));
        destino.append(i);
      }
      continue;
    }
    if (tag === 'SPAN' && no.classList.contains('f') && no.hasAttribute('data-tex')) {
      const f = doc.createElement('span');
      f.className = 'f';
      f.setAttribute('data-tex', no.getAttribute('data-tex'));
      destino.append(f);
      continue;
    }
    const nome = MANTER[tag] || (BLOCO.has(tag) ? 'p' : null);
    if (nome) {
      const novo = doc.createElement(nome);
      limpar(no, novo, doc);
      if (nome === 'p' && destino.nodeName === 'P') { destino.append(...novo.childNodes); continue; }
      if (nome === 'br' || novo.childNodes.length || nome === 'li') destino.append(novo);
    } else limpar(no, destino, doc); // desembrulha (span, font, a, o:p...)
  }
}

export function sanitizar(html) {
  if (!html) return '';
  const doc = document.implementation.createHTMLDocument('');
  const fonte = doc.createElement('div');
  fonte.innerHTML = html; // documento inerte: nada roda, nada carrega
  const destino = doc.createElement('div');
  limpar(fonte, destino, doc);
  return destino.innerHTML.replace(/<p>\s*<\/p>/g, '');
}

export const textoPuro = html => {
  const d = document.createElement('div');
  d.innerHTML = sanitizar(html);
  d.querySelectorAll('.f').forEach(f => f.replaceWith(' [fórmula] '));
  return d.textContent.replace(/\s+/g, ' ').trim();
};
