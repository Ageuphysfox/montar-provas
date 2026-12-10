// Lê um .docx no navegador e devolve blocos (parágrafos) para separar.js.
// JSZip é passado de fora (no site: vendor/jszip.min.js; nos testes: node_modules).
import { parseXml, filhos, primeiro, textoDe, val } from './xml.js';
import { ommlParaLatex } from './omml.js';

const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml' };
export const AVISO_FORMULA_ANTIGA = '[fórmula antiga do Word: insira de novo]';

// largura útil de uma coluna da prova, em cm: a figura entra com a mesma proporção que tinha no Word
const COLUNA_CM = 9.5;

// vermelho ou marca-texto: é como o professor costuma marcar a resposta certa no gabarito
const marcado = rPr => {
  const cor = /^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(val(rPr, 'w:color') || '');
  if (cor && parseInt(cor[1], 16) >= 0xB0 && parseInt(cor[2], 16) <= 0x40 && parseInt(cor[3], 16) <= 0x40) return true;
  return ligado(rPr, 'w:highlight');
};

// tamanho e recorte que a figura tem no Word
function medidas(desenho) {
  const m = {};
  const cm = +(acha(desenho, 'wp:extent')?.attrs.cx || 0) / 360000;
  if (cm) { const p = cm / COLUNA_CM; m.tam = p >= 0.8 ? 'g' : p >= 0.42 ? 'm' : 'p'; }
  const r = acha(desenho, 'a:srcRect')?.attrs || {};
  const corte = ['l', 't', 'r', 'b'].map(k => Math.max(0, +(r[k] || 0) / 100000));
  if (corte.some(v => v > 0.005)) m.corte = corte.map(v => +v.toFixed(4)).join(',');
  return m;
}

const ligado = (rPr, nome) => {
  const v = val(rPr, nome);
  return v !== undefined && v !== '0' && v !== 'false' && v !== 'none';
};

export async function lerDocx(dados, JSZip) {
  const zip = await JSZip.loadAsync(dados);
  const ler = async nome => { const f = zip.file(nome); return f ? parseXml(await f.async('string')) : null; };
  const doc = await ler('word/document.xml');
  if (!doc) throw new Error('Este arquivo não parece ser um documento do Word (.docx).');

  // relações (imagens) e formatos de numeração
  const rels = {};
  for (const r of filhos(await ler('word/_rels/document.xml.rels'), 'Relationship')) rels[r.attrs.Id] = r.attrs.Target;
  const formatos = {};
  const num = await ler('word/numbering.xml');
  if (num) {
    const abstratos = {};
    for (const a of filhos(num, 'w:abstractNum')) {
      abstratos[a.attrs['w:abstractNumId']] = Object.fromEntries(filhos(a, 'w:lvl').map(l => [l.attrs['w:ilvl'], val(l, 'w:numFmt')]));
    }
    for (const n of filhos(num, 'w:num')) formatos[n.attrs['w:numId']] = abstratos[val(n, 'w:abstractNumId')] || {};
  }

  const avisos = new Set();
  const imagens = {};
  async function imagem(rid) {
    const alvo = rels[rid];
    if (!alvo) return null;
    const caminho = alvo.startsWith('/') ? alvo.slice(1) : 'word/' + alvo.replace(/^\.\//, '');
    const ext = caminho.split('.').pop().toLowerCase();
    if (!MIME[ext]) return { falta: true };
    if (!imagens[caminho]) {
      const f = zip.file(caminho);
      if (!f) return null;
      imagens[caminho] = `data:${MIME[ext]};base64,${await f.async('base64')}`;
    }
    return { src: imagens[caminho] };
  }

  async function runs(no, saida) {
    for (const f of no.filhos || []) {
      if (!f.nome) continue;
      switch (f.nome) {
        case 'w:r': {
          const rPr = primeiro(f, 'w:rPr');
          const fmt = {};
          if (ligado(rPr, 'w:b')) fmt.b = true;
          if (ligado(rPr, 'w:i')) fmt.i = true;
          if (ligado(rPr, 'w:u')) fmt.u = true;
          const va = val(rPr, 'w:vertAlign');
          if (va === 'superscript') fmt.sup = true;
          if (va === 'subscript') fmt.sub = true;
          if (marcado(rPr)) fmt.marca = true;
          for (const c of f.filhos) {
            if (c.nome === 'w:t') saida.push({ t: 'texto', s: textoDe(c), ...fmt });
            else if (c.nome === 'w:tab') saida.push({ t: 'texto', s: ' ', ...fmt });
            else if (c.nome === 'w:br' && c.attrs['w:type'] !== 'page') saida.push({ t: 'quebra' });
            else if (c.nome === 'w:drawing') {
              const blip = acha(c, 'a:blip');
              const im = blip && await imagem(blip.attrs['r:embed']);
              if (im?.src) saida.push({ t: 'img', src: im.src, ...medidas(c) });
              else if (im?.falta) { avisos.add('Há imagens em formato que o navegador não mostra (WMF/EMF): insira de novo.'); saida.push({ t: 'texto', s: '[imagem não lida]', falta: true }); }
            } else if (c.nome === 'w:object' || c.nome === 'w:pict') {
              const ole = acha(c, 'o:OLEObject');
              if (ole && /equation|mathtype/i.test(ole.attrs.ProgID || '')) {
                avisos.add('Há fórmula antiga do Word (Equation 3.0/MathType) que não dá para ler: ela fica marcada para inserir de novo.');
                saida.push({ t: 'texto', s: AVISO_FORMULA_ANTIGA, falta: true });
              } else {
                const im = acha(c, 'v:imagedata');
                const r = im && await imagem(im.attrs['r:id']);
                if (r?.src) saida.push({ t: 'img', src: r.src });
                else { avisos.add('Há objetos do Word que não dá para ler: confira as questões marcadas.'); saida.push({ t: 'texto', s: '[objeto não lido]', falta: true }); }
              }
            }
          }
          break;
        }
        case 'm:oMath': saida.push({ t: 'formula', tex: ommlParaLatex(f) }); break;
        case 'm:oMathPara': for (const m of filhos(f, 'm:oMath')) saida.push({ t: 'formula', tex: ommlParaLatex(m) }); break;
        case 'w:del': case 'w:pPr': case 'w:proofErr': case 'w:bookmarkStart': case 'w:bookmarkEnd': break;
        default: await runs(f, saida); // w:hyperlink, w:ins, w:smartTag, w:fldSimple, w:sdt...
      }
    }
  }

  const blocos = [];
  async function corpo(no) {
    for (const f of no.filhos || []) {
      if (f.nome === 'w:p') {
        const b = { runs: [] };
        const numPr = primeiro(primeiro(f, 'w:pPr'), 'w:numPr');
        if (numPr) {
          const fmt = (formatos[val(numPr, 'w:numId')] || {})[val(numPr, 'w:ilvl') || '0'];
          const tipo = fmt === 'decimal' || fmt === 'decimalZero' ? 'numero' : /Letter$/.test(fmt || '') ? 'letra' : null;
          if (tipo) b.lista = { tipo, nivel: +(val(numPr, 'w:ilvl') || 0) };
        }
        await runs(f, b.runs);
        blocos.push(b);
      } else if (f.nome === 'w:tbl' || f.nome === 'w:tr' || f.nome === 'w:tc' || f.nome === 'w:sdt' || f.nome === 'w:sdtContent') {
        if (f.nome === 'w:tbl') avisos.add('Tabelas do Word viram texto simples: confira as questões com tabela.');
        await corpo(f);
      }
    }
  }
  await corpo(primeiro(doc, 'w:body') || doc);
  return { blocos, avisos: [...avisos] };
}

function acha(no, nome) {
  for (const f of no.filhos || []) {
    if (f.nome === nome) return f;
    const r = f.nome && acha(f, nome);
    if (r) return r;
  }
  return null;
}
