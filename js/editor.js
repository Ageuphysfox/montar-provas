// Editor de texto da questão: negrito, itálico, sublinhado, x², x₂, lista, imagem e fórmula.
import { sanitizar } from './esquema.js';
import { desenharFormulas, editarFormula } from './formula.js';

const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const ICONES = {
  bold: '<b>N</b>', italic: '<i>I</i>', underline: '<u>S</u>', superscript: 'x²', subscript: 'x₂',
  lista: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="4" cy="5" r="1.6"/><circle cx="4" cy="10" r="1.6"/><circle cx="4" cy="15" r="1.6"/><path d="M8 5h9M8 10h9M8 15h9" stroke="currentColor" stroke-width="1.8" fill="none"/></svg>',
  imagem: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2.5" y="4" width="15" height="12" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="7" cy="8.5" r="1.6"/><path d="M3 15l5-5 3.5 3.5L14 11l3 3.5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
};

const TAMANHOS = [['p', 'Pequena'], ['m', 'Média'], ['g', 'Grande'], ['', 'Original']];
const POSICOES = [['e', 'Esquerda'], ['', 'Centro'], ['d', 'Direita'], ['lado-e', 'Ao lado, à esquerda'], ['lado', 'Ao lado, à direita'], ['linha', 'Na linha do texto']];

// Reduz a imagem (≤ 1000 px, ~120 KB) para caber no banco gratuito
// corte = [esquerda, topo, direita, base], em fração da imagem (o recorte feito no Word)
export async function comprimirImagem(blob, lado = 1000, alvo = 160000, corte = null) {
  let bmp = await createImageBitmap(blob);
  if (corte) {
    const [l, t, r, b] = corte, w = bmp.width, h = bmp.height;
    bmp = await createImageBitmap(bmp, Math.round(l * w), Math.round(t * h), Math.max(1, Math.round((1 - l - r) * w)), Math.max(1, Math.round((1 - t - b) * h)));
  }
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
    const corte = img.dataset.corte?.split(',').map(Number);
    delete img.dataset.corte;
    if (!corte && img.src.length < 60000 && /^data:image\/(webp|jpeg)/.test(img.src)) continue;
    try { img.src = await comprimirImagem(await (await fetch(img.src)).blob(), 1000, 160000, corte); } catch (e) { img.remove(); }
  }
  return d.innerHTML;
}

// lugar do texto embaixo do dedo/mouse (Chrome: caretRangeFromPoint; Firefox: caretPositionFromPoint)
function posicaoNoPonto(x, y) {
  if (document.caretRangeFromPoint) return document.caretRangeFromPoint(x, y);
  const c = document.caretPositionFromPoint?.(x, y);
  if (!c) return null;
  const r = document.createRange(); r.setStart(c.offsetNode, c.offset); return r;
}

let imagemArrastada = null; // imagem sendo arrastada dentro de algum editor da página

// Janela "Recortar ou girar": arrasta para marcar a parte que fica; devolve a nova imagem (ou null)
let dlgImagem;
export function editarImagem(src) {
  if (!dlgImagem) {
    dlgImagem = document.createElement('dialog');
    dlgImagem.id = 'dlg-imagem';
    dlgImagem.style.width = 'min(760px, 96vw)';
    dlgImagem.innerHTML = `
      <div class="dlg-cab"><h2>Recortar ou girar a imagem</h2></div>
      <div class="dlg-corpo">
        <p class="ajuda" style="margin:0">Arraste sobre a imagem para marcar a parte que fica. O resto é cortado.</p>
        <div class="tela-recorte"><canvas></canvas></div>
      </div>
      <div class="dlg-pe">
        <button type="button" class="bt" data-img="girar">↻ Girar</button>
        <button type="button" class="bt leve" data-img="desfazer">Desfazer</button>
        <span style="flex:1"></span>
        <button type="button" class="bt" data-img="cancelar">Cancelar</button>
        <button type="button" class="bt principal" data-img="usar">Usar imagem</button>
      </div>`;
    document.body.append(dlgImagem);
  }
  const tela = dlgImagem.querySelector('canvas');
  const g = tela.getContext('2d');
  let base, sel = null, ini = null;
  const desenhar = () => {
    const k = Math.min(1, 700 / base.width, 440 / base.height);
    tela.width = Math.round(base.width * k); tela.height = Math.round(base.height * k);
    tela.style.width = tela.width + 'px';
    g.drawImage(base, 0, 0, tela.width, tela.height);
    if (sel) {
      const [x, y, w, h] = [sel.x * k, sel.y * k, sel.w * k, sel.h * k];
      g.fillStyle = 'rgba(27,42,51,.55)';
      g.fillRect(0, 0, tela.width, y); g.fillRect(0, y + h, tela.width, tela.height - y - h);
      g.fillRect(0, y, x, h); g.fillRect(x + w, y, tela.width - x - w, h);
      g.strokeStyle = '#fff'; g.lineWidth = 2; g.setLineDash([6, 4]); g.strokeRect(x + 1, y + 1, w - 2, h - 2); g.setLineDash([]);
    }
  };
  const ponto = e => {
    const r = tela.getBoundingClientRect(), k = base.width / r.width;
    return { x: Math.max(0, Math.min(base.width, (e.clientX - r.left) * k)), y: Math.max(0, Math.min(base.height, (e.clientY - r.top) * k)) };
  };
  const carregar = () => new Promise(ok => {
    const im = new Image();
    im.onload = () => { base = document.createElement('canvas'); base.width = im.naturalWidth; base.height = im.naturalHeight; base.getContext('2d').drawImage(im, 0, 0); sel = null; desenhar(); ok(); };
    im.src = src;
  });
  tela.onpointerdown = e => { tela.setPointerCapture(e.pointerId); ini = ponto(e); sel = null; };
  tela.onpointermove = e => {
    if (!ini) return;
    const f = ponto(e);
    sel = { x: Math.min(ini.x, f.x), y: Math.min(ini.y, f.y), w: Math.abs(f.x - ini.x), h: Math.abs(f.y - ini.y) };
    desenhar();
  };
  tela.onpointerup = () => { ini = null; if (sel && (sel.w < 8 || sel.h < 8)) { sel = null; desenhar(); } };
  const aplicarRecorte = () => {
    if (!sel) return;
    const c = document.createElement('canvas');
    c.width = Math.round(sel.w); c.height = Math.round(sel.h);
    c.getContext('2d').drawImage(base, sel.x, sel.y, sel.w, sel.h, 0, 0, c.width, c.height);
    base = c; sel = null;
  };
  return new Promise(async ok => {
    await carregar();
    dlgImagem.showModal();
    const fim = async usar => {
      let r = null;
      if (usar) {
        aplicarRecorte();
        r = await comprimirImagem(await new Promise(v => base.toBlob(v, 'image/png')));
      }
      dlgImagem.close();
      ok(r);
    };
    dlgImagem.onclick = async e => {
      const b = e.target.closest('[data-img]');
      if (!b) return;
      if (b.dataset.img === 'girar') {
        aplicarRecorte();
        const c = document.createElement('canvas');
        c.width = base.height; c.height = base.width;
        const cg = c.getContext('2d');
        cg.translate(c.width, 0); cg.rotate(Math.PI / 2); cg.drawImage(base, 0, 0);
        base = c; desenhar();
      } else if (b.dataset.img === 'desfazer') await carregar();
      else fim(b.dataset.img === 'usar');
    };
    dlgImagem.oncancel = e => { e.preventDefault(); fim(false); };
  });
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
    <div class="barra-img" role="toolbar" aria-label="Imagem escolhida" hidden>
      <span class="grupo" aria-label="Tamanho">${TAMANHOS.map(([v, r]) => `<button type="button" data-tam="${v}">${r}</button>`).join('')}</span>
      <span class="grupo" aria-label="Posição">${POSICOES.map(([v, r]) => `<button type="button" data-pos="${v}">${r}</button>`).join('')}</span>
      <span class="grupo">
        <button type="button" data-img="recortar">Recortar ou girar</button>
        <button type="button" data-img="subir" title="Leva a imagem para antes do parágrafo de cima">↑ Subir</button>
        <button type="button" data-img="descer" title="Leva a imagem para depois do parágrafo de baixo">↓ Descer</button>
        <button type="button" data-img="mover">Mover</button>
        <button type="button" data-img="apagar" class="perigo">Apagar</button>
      </span>
      <span class="dica" hidden>Toque no texto, no lugar onde a imagem deve ficar. <b>Esc</b> cancela.</span>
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
    area.querySelectorAll('img').forEach(i => { i.draggable = false; i.title = 'Toque para ajustar; segure e arraste para mudar de lugar'; });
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
  // ---- imagem escolhida ----
  const barraImg = alvo.querySelector('.barra-img');
  let imgSel = null, movendo = false;
  // parágrafo (filho direto da área) onde está o nó
  const blocoDe = no => { while (no && no.parentNode !== area) no = no.parentNode; return no; };
  const temConteudo = b => !!(b.textContent.trim() || b.querySelector('img, span.f'));
  const limparVazio = b => { if (b && b.parentNode === area && !temConteudo(b)) b.remove(); };
  // move a imagem para o ponto do texto; o parágrafo que ficou vazio some
  const moverPara = (img, r) => {
    if (!r || !area.contains(r.startContainer) || img.contains(r.startContainer)) return false;
    const antigo = blocoDe(img);
    r.insertNode(img);
    if (antigo !== blocoDe(img)) limparVazio(antigo);
    return true;
  };
  // "ao lado do texto" numa imagem sozinha no parágrafo: vai para o começo do parágrafo com texto mais perto (o de cima, senão o de baixo)
  const encostarNoTexto = img => {
    const b = blocoDe(img);
    if (!b || b === img || b.textContent.trim()) return;
    let alvo = b.previousElementSibling;
    while (alvo && !alvo.textContent.trim()) alvo = alvo.previousElementSibling;
    if (!alvo) { alvo = b.nextElementSibling; while (alvo && !alvo.textContent.trim()) alvo = alvo.nextElementSibling; }
    if (!alvo || alvo.tagName === 'UL' || alvo.tagName === 'OL') return;
    alvo.prepend(img);
    limparVazio(b);
  };
  // Subir/Descer: um parágrafo por vez, sem precisar acertar o lugar com o dedo
  const comTexto = b => b && b.nodeType === 1 && !/^(UL|OL)$/.test(b.tagName) && !!b.textContent.trim();
  const vizinho = (b, passo) => { let x = b; do { x = passo < 0 ? x.previousElementSibling : x.nextElementSibling; } while (x && !comTexto(x)); return x; };
  const temAlgo = f => !!(f.textContent.trim() || f.querySelector('img, span.f'));
  const algoAntes = (b, img) => { const r = document.createRange(); r.setStart(b, 0); r.setEndBefore(img); return temAlgo(r.cloneContents()); };
  const algoDepois = (b, img) => { const r = document.createRange(); r.setStartAfter(img); r.setEnd(b, b.childNodes.length); return temAlgo(r.cloneContents()); };
  const levar = (img, destino, inicio) => {
    const b = blocoDe(img);
    if (inicio) destino.prepend(img); else destino.append(img);
    if (b !== img && b !== destino) limparVazio(b);
  };
  const subir = img => {
    const b = blocoDe(img);
    if (b !== img && algoAntes(b, img)) return levar(img, b, true);   // primeiro, para o começo do próprio parágrafo
    const alvo = vizinho(b, -1);
    if (alvo) levar(img, alvo, true);
  };
  const descer = img => {
    const b = blocoDe(img);
    const alvo = vizinho(b, 1);
    if (alvo) return levar(img, alvo, true);                            // começo do parágrafo de baixo
    if (b !== img && algoDepois(b, img)) levar(img, b, false);          // último parágrafo: vai para o fim dele
  };
  // arrasto feito pelo editor (o do navegador fica desligado: no Chrome ele duplicava a imagem)
  let arrasto = null;
  area.addEventListener('pointerdown', e => {
    if (e.target.tagName !== 'IMG' || e.button !== 0 || movendo) return;
    e.preventDefault(); // não começa seleção de texto
    arrasto = { img: e.target, x: e.clientX, y: e.clientY, fantasma: null };
  });
  document.addEventListener('pointermove', e => {
    if (!arrasto) return;
    if (!arrasto.fantasma) {
      if (Math.hypot(e.clientX - arrasto.x, e.clientY - arrasto.y) < 6) return;
      const f = arrasto.fantasma = arrasto.img.cloneNode();
      f.className = 'fantasma-img';
      f.style.width = Math.min(160, arrasto.img.getBoundingClientRect().width) + 'px';
      document.body.append(f);
      area.classList.add('movendo');
    }
    arrasto.fantasma.style.left = e.clientX + 12 + 'px';
    arrasto.fantasma.style.top = e.clientY + 12 + 'px';
  });
  document.addEventListener('pointerup', e => {
    if (!arrasto) return;
    const a = arrasto;
    arrasto = null;
    if (!a.fantasma) return; // foi só um toque: o clique escolhe a imagem
    a.fantasma.remove();
    area.classList.remove('movendo');
    moverPara(a.img, posicaoNoPonto(e.clientX, e.clientY));
    soltouAgora = true; setTimeout(() => { soltouAgora = false; }, 0);
    escolher(a.img);
  });
  let soltouAgora = false;
  const marcarBarra = () => {
    barraImg.querySelectorAll('[data-tam]').forEach(b => b.setAttribute('aria-pressed', (imgSel?.dataset.tam || '') === b.dataset.tam));
    barraImg.querySelectorAll('[data-pos]').forEach(b => b.setAttribute('aria-pressed', (imgSel?.dataset.pos || '') === b.dataset.pos));
  };
  const pararMover = () => { movendo = false; area.classList.remove('movendo'); barraImg.querySelector('.dica').hidden = true; barraImg.querySelectorAll('.grupo').forEach(g => { g.hidden = false; }); };
  const escolher = img => {
    if (imgSel && imgSel !== img) imgSel.classList.remove('sel');
    imgSel = img;
    if (img) img.classList.add('sel'); else pararMover();
    barraImg.hidden = !img;
    marcarBarra();
  };
  barraImg.addEventListener('mousedown', e => e.preventDefault());
  barraImg.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b || !imgSel) return;
    if ('tam' in b.dataset) { if (b.dataset.tam) imgSel.dataset.tam = b.dataset.tam; else delete imgSel.dataset.tam; }
    else if ('pos' in b.dataset) {
      if (b.dataset.pos) imgSel.dataset.pos = b.dataset.pos; else delete imgSel.dataset.pos;
      if (b.dataset.pos.startsWith('lado')) encostarNoTexto(imgSel);
    }
    else if (b.dataset.img === 'subir' || b.dataset.img === 'descer') {
      (b.dataset.img === 'subir' ? subir : descer)(imgSel);
      imgSel.scrollIntoView({ block: 'nearest' });
    }
    else if (b.dataset.img === 'apagar') { imgSel.remove(); escolher(null); return; }
    else if (b.dataset.img === 'recortar') { const novo = await editarImagem(imgSel.src); if (novo) imgSel.src = novo; }
    else if (b.dataset.img === 'mover') {
      movendo = true; area.classList.add('movendo');
      barraImg.querySelectorAll('.grupo').forEach(g => { g.hidden = true; });
      barraImg.querySelector('.dica').hidden = false;
      return;
    }
    marcarBarra();
  });
  // no modo "mover", o toque no texto escolhe o lugar
  area.addEventListener('click', e => {
    if (!movendo || !imgSel) return;
    e.preventDefault(); e.stopImmediatePropagation();
    moverPara(imgSel, posicaoNoPonto(e.clientX, e.clientY));
    pararMover(); escolher(imgSel);
  }, true);
  area.addEventListener('click', e => {
    if (soltouAgora) return;
    if (e.target.tagName === 'IMG') { escolher(e.target); return; }
    if (imgSel) escolher(null);
  });
  area.addEventListener('keydown', e => { if (e.key === 'Escape' && movendo) { e.preventDefault(); e.stopPropagation(); pararMover(); } });
  document.addEventListener('click', e => { if (imgSel && !alvo.contains(e.target) && !e.target.closest('#dlg-imagem')) escolher(null); });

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
  // arrastar: imagem do próprio editor é MOVIDA (o Chrome manda junto uma cópia como arquivo, que duplicava);
  // só um arquivo vindo de fora vira imagem nova
  area.addEventListener('dragstart', e => { if (e.target.tagName === 'IMG') { e.preventDefault(); imagemArrastada = e.target; } });
  area.addEventListener('dragend', () => { imagemArrastada = null; });
  area.addEventListener('drop', async e => {
    if (imagemArrastada) {
      e.preventDefault();
      const img = imagemArrastada;
      imagemArrastada = null;
      moverPara(img, posicaoNoPonto(e.clientX, e.clientY));
      prontas();
      escolher(img);
      return;
    }
    const img = [...(e.dataTransfer?.files || [])].find(f => f.type.startsWith('image/'));
    if (!img) return;
    e.preventDefault();
    inserirHtml(`<img src="${await comprimirImagem(img)}">`);
  });

  const api = {
    el: alvo,
    definirHtml(h) { escolher(null); area.innerHTML = sanitizar(h); prontas(); },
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
