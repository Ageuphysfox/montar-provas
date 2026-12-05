// Gera o PDF da prova no próprio navegador e baixa direto (sem janela de impressão).
// Cada folha é paginada em colunas do tamanho de uma A4 (fora da tela); cada página vira uma imagem
// em alta resolução e entra numa página A4 do PDF. Assim o PDF sai igual à prévia, sem cabeçalho/rodapé do navegador.

const VENDOR = new URL('../vendor/pdf/', import.meta.url);
const L = 794, A = 1123;   // A4 em px CSS (96 dpi)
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

const imagensProntas = el => Promise.all([...el.querySelectorAll('img')].map(i => i.decode().catch(() => {})));

// @font-face das famílias usadas na folha, com a fonte embutida (data URL). Só lê as folhas de estilo do próprio site:
// a do Google Fonts (letra da tela, não da prova) é de outro domínio e o navegador não deixa ler.
const embutidas = new Map();
const comoDataUrl = blob => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
const familias = valor => valor.split(',').map(f => f.trim().replace(/^["']|["']$/g, ''));
async function fontesUsadas(el) {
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

// páginas de uma folha: cada coluna do paginador é uma página
function paginar(palco, folha) {
  const pag = document.createElement('div');
  pag.className = 'paginador';
  pag.append(folha);
  palco.append(pag);
  const total = Math.max(1, Math.round(pag.scrollWidth / L));
  return { pag, total };
}

export async function baixarPdf(folhas, nome, progresso = () => {}) {
  progresso('Preparando…');
  await carregarLibs();
  const { toCanvas } = window.htmlToImage;
  const { jsPDF } = window.jspdf;

  const palco = document.createElement('div');
  palco.className = 'palco-pdf';
  palco.setAttribute('aria-hidden', 'true');
  document.body.append(palco);
  try {
    const partes = [].concat(folhas).map(f => paginar(palco, f));
    await document.fonts.ready;
    await imagensProntas(palco);
    const fontes = await fontesUsadas(palco);
    const total = partes.reduce((s, p) => s + p.total, 0);

    const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
    let n = 0;
    for (const { pag, total: paginas } of partes) {
      for (let i = 0; i < paginas; i++) {
        progresso(`Gerando página ${++n} de ${total}…`);
        const tela = await toCanvas(pag, {
          width: L, height: A, pixelRatio: ESCALA, backgroundColor: '#fff', fontEmbedCSS: fontes,
          style: { transform: `translateX(${-i * L}px)`, position: 'static', left: '0', top: '0' },
        });
        if (n > 1) doc.addPage('a4');
        doc.addImage(tela.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
      }
    }
    progresso('Salvando…');
    doc.save(nome + '.pdf');
    return total;
  } finally {
    palco.remove();
  }
}
