// Gera o PDF da prova no próprio navegador e baixa direto (sem janela de impressão).
// Cada folha é dividida em páginas A4 (paginas.js, fora da tela); cada página vira uma imagem
// em alta resolução e entra numa página A4 do PDF. Assim o PDF sai igual à prévia, sem cabeçalho/rodapé do navegador.

import { PAGINA, paginarProva } from './paginas.js';

const VENDOR = new URL('../vendor/pdf/', import.meta.url);
const { largura: L, altura: A } = PAGINA;
const ESCALA = 2.5;        // ~240 dpi: nítido na impressão sem deixar o arquivo enorme

let carregando;
function carregarLibs() {
  const um = arq => new Promise((ok, erro) => {
    const s = document.createElement('script');
    s.src = new URL(arq, VENDOR).href;
    s.onload = ok;
    s.onerror = () => erro(new Error('Não consegui carregar ' + arq + '. Confira a internet e tente de novo.'));
    document.head.append(s);
  });
  carregando ||= Promise.all([um('html-to-image.js'), um('jspdf.umd.min.js')]).catch(e => { carregando = null; throw e; });
  return carregando;
}


// @font-face das famílias usadas na folha, com a fonte embutida (data URL). Só lê as folhas de estilo do próprio site:
// a do Google Fonts (letra da tela, não da prova) é de outro domínio e o navegador não deixa ler.
const embutidas = new Map();
const comoDataUrl = blob => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
const familias = valor => valor.split(',').map(f => f.trim().replace(/^["']|["']$/g, ''));
export async function fontesUsadas(el) {
  const usadas = new Set();
  for (const e of [el, ...el.querySelectorAll('*')]) familias(getComputedStyle(e).fontFamily).forEach(f => usadas.add(f));
  const regras = [];
  for (const folha of document.styleSheets) {
    if (folha.href && new URL(folha.href).origin !== location.origin) continue;
    let lista;
    try { lista = folha.cssRules; } catch { continue; }
    for (const r of lista) {
      if (!(r instanceof CSSFontFaceRule) || !usadas.has(familias(r.style.getPropertyValue('font-family'))[0])) continue;
      const url = r.style.getPropertyValue('src').match(/url\(["']?([^"')]+)["']?\)/)?.[1];
      if (!url) continue;
      const abs = new URL(url, folha.href || location.href).href;
      if (!embutidas.has(abs)) embutidas.set(abs, fetch(abs).then(x => x.blob()).then(comoDataUrl).catch(() => null));
      regras.push(embutidas.get(abs).then(d => d && r.cssText.replace(/src\s*:[^;]+;/, `src: url("${d}");`)));
    }
  }
  return (await Promise.all(regras)).filter(Boolean).join('\n');
}

// criar: função (ou lista, uma por versão) que faz a folha: criar(pt) → folha (pt 0 = letra padrão)
// opcoes: { letra, ajustar } — ajustar diminui a letra se isso poupar folha (paginas.js)
export async function baixarPdf(criar, nome, progresso = () => {}, opcoes = {}) {
  progresso('Preparando…');
  await carregarLibs();
  const { toCanvas } = window.htmlToImage;
  const { jsPDF } = window.jspdf;

  const palco = document.createElement('div');
  palco.className = 'palco-pdf';
  palco.setAttribute('aria-hidden', 'true');
  document.body.append(palco);
  try {
    const paginas = [];
    for (const c of [].concat(criar)) paginas.push(...(await paginarProva(palco, c, opcoes)).paginas);
    const fontes = await fontesUsadas(palco);

    const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
    for (const [i, pg] of paginas.entries()) {
      progresso(`Gerando página ${i + 1} de ${paginas.length}…`);
      const tela = await toCanvas(pg, { width: L, height: A, pixelRatio: ESCALA, backgroundColor: '#fff', fontEmbedCSS: fontes });
      if (i) doc.addPage('a4');
      doc.addImage(tela.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
    }
    progresso('Salvando…');
    doc.save(nome + '.pdf');
    return paginas.length;
  } finally {
    palco.remove();
  }
}
