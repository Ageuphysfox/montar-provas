// Desenho do cartão-resposta em branco (prévia, imagem e PDF). Medidas em mm; usa a geometria de ../omr.js.
// vf[i] = true: questão de verdadeiro ou falso, só com duas bolinhas, com V e F em cinza claro dentro
// (claro o bastante para a leitura não contar como marca).
const VF_GRAY = 0.74;
// ident = { codigo, nome }: põe o mini QR com o código e, no pé do cartão, o nome da prova e o código
function cardShapes(nq, vf = [], ident = null) {
  const lay = layoutCard(nq, vf), rows = rowsFor(lay.np), ch = cardHeight(rows), m = CARD.marker, shapes = [];
  const box = (x, y, w, h) => shapes.push({ t: 'box', x, y, w, h });
  const line = (x1, y1, x2, y2, gray) => shapes.push({ t: 'line', x1, y1, x2, y2, gray });
  const text = (x, y, s, size, bold, align, gray = 0) => shapes.push({ t: 'text', x, y, s, size, bold, align, gray });
  for (const [u, v] of [[0, 0], [CARD.W, 0], [0, ch], [CARD.W, ch]]) box(u - m / 2, v - m / 2, m, m);
  box(12, -2, 18, 4); // barra de orientação
  CARD.codeU.forEach((u, i) => { if ((rows - 6) >> i & 1) box(u - 1.5, -1.5, 3, 3); }); // tamanho do cartão
  text(75, 1.1, 'CARTÃO-RESPOSTA', 3.2, true, 'center');
  text(5, 11.5, 'NOME:', 3.6, true, 'left');
  const fim = ident ? 126 : 145; // com o QR, a linha do nome termina antes dele
  line(19, 11.8, fim, 11.8, 0);
  line(6, 14.8, fim - 1, 14.8, 0.6);
  if (ident) {
    const { u, v, lado } = CARD.qr, { n, preto } = matrizQr(textoQrCartao(ident.codigo), 'H', 'Alphanumeric'), k = lado / n;
    for (let l = 0; l < n; l++) for (let c = 0; c < n; c++) {
      if (!preto(l, c)) continue;
      let f = c; while (f < n && preto(l, f)) f++;
      box(u + c * k, v + l * k, (f - c) * k, k);
      c = f;
    }
    const nome = ident.nome.length > 72 ? ident.nome.slice(0, 71).trim() + '…' : ident.nome;
    text(75, ch + 4.6, nome + ' · código ' + codigoBonito(ident.codigo), 2.5, false, 'center');
  }
  CARD.colX.forEach((xs, col) => {
    if (lay.np > col * rows) xs.forEach((u, o) => text(u, 19.9, LETTERS[o], 3.5, true, 'center'));
  });
  for (let q = 0; q < nq; q++) {
    const [first, v] = bubbleCenter(q, 0, rows, lay);
    text(first - 5, v + 1.25, String(q + 1), 3.5, true, 'right');
    for (let o = 0; o < (vf[q] ? 2 : LETTERS.length); o++) {
      const u = bubbleCenter(q, o, rows, lay)[0];
      shapes.push({ t: 'ring', x: u, y: v, r: CARD.r });
      if (vf[q]) text(u, v + 1.05, 'VF'[o], 2.9, true, 'center', VF_GRAY);
    }
  }
  line(75, 17, 75, ch - 3, 0.6);
  return { shapes, ch };
}

const cardsPerPage = (nq, vf = []) => Math.max(1, Math.floor(277 / (cardHeight(rowsFor(layoutCard(nq, vf).np)) + 28)));

// Um cartão num canvas, com margem branca de 7 mm até o centro dos quadrados.
function paintCard(canvas, nq, s, vf, ident) {
  const { shapes, ch } = cardShapes(nq, vf, ident);
  canvas.width = Math.round((CARD.W + 14) * s); canvas.height = Math.round((ch + 14) * s);
  const x = canvas.getContext('2d'), P = v => (v + 7) * s;
  x.fillStyle = '#fff'; x.fillRect(0, 0, canvas.width, canvas.height);
  for (const p of shapes) {
    x.fillStyle = '#000';
    if (p.t === 'box') { // cantos em pixels inteiros: sem frestas claras entre os quadradinhos do QR
      const x0 = Math.round(P(p.x)), y0 = Math.round(P(p.y));
      x.fillRect(x0, y0, Math.round(P(p.x + p.w)) - x0, Math.round(P(p.y + p.h)) - y0);
    }
    else if (p.t === 'text') {
      x.font = (p.bold ? 'bold ' : '') + p.size * s + 'px Helvetica, Arial, sans-serif';
      if (p.gray) x.fillStyle = `rgb(${[1, 1, 1].map(() => Math.round(p.gray * 255))})`;
      x.textAlign = p.align; x.fillText(p.s, P(p.x), P(p.y));
    } else {
      x.beginPath();
      if (p.t === 'ring') { x.arc(P(p.x), P(p.y), p.r * s, 0, 2 * Math.PI); x.lineWidth = 0.3 * s; x.strokeStyle = '#000'; }
      else { x.moveTo(P(p.x1), P(p.y1)); x.lineTo(P(p.x2), P(p.y2)); x.lineWidth = 0.2 * s; x.strokeStyle = p.gray ? '#999' : '#000'; }
      x.stroke();
    }
  }
}

// Larguras (milésimos) da Helvetica Bold usadas para centralizar; o resto usa 556.
const WIDTHS = { V: 667, F: 611, A: 722, B: 722, C: 722, D: 722, E: 667, M: 833, N: 722, O: 778, 'Ã': 722, P: 667, R: 722, S: 667, T: 611, '-': 333, ':': 333 };

// PDF vetorial: folha A4 com vários cartões (ou, com solo, só um cartão na página).
// letras fora do Latin-1 no código do WinAnsi do PDF; o que não existe nele vira "?"
const WINANSI = { '—': 0x97, '–': 0x96, '…': 0x85, '“': 0x93, '”': 0x94, '‘': 0x91, '’': 0x92, '•': 0x95 };
const winAnsi = s => [...s].map(c => c.charCodeAt(0) < 256 ? c : String.fromCharCode(WINANSI[c] || 63)).join('');
function cardPdf(nq, solo, vf, ident) {
  const { shapes, ch } = cardShapes(nq, vf, ident), K = 72 / 25.4;
  const pageW = solo ? CARD.W + 14 : 210, pageH = solo ? ch + 14 : 297, per = solo ? 1 : cardsPerPage(nq, vf);
  const out = [], n = v => +v.toFixed(3), X = u => n(u * K), Y = v => n((pageH - v) * K);
  const txt = (u, v, s, size, bold, gray = 0) =>
    out.push(`BT /${bold ? 'B' : 'R'} ${n(size * K)} Tf ${gray} g ${X(u)} ${Y(v)} Td (${winAnsi(s).replace(/[\\()]/g, '\\$&')}) Tj ET`);
  for (let i = 0; i < per; i++) {
    const slot = pageH / per, ox = solo ? 7 : 30, oy = solo ? 7 : i * slot + (slot - (ch + 28)) / 2 + 13;
    if (!solo) {
      txt(27, oy - 8, 'Disciplina: ______________________   Turma: ____________   Data: ____/____/______', 3.4);
      txt(27, oy + ch + 9, 'Pinte toda a bolinha de uma só alternativa por questão, com caneta azul ou preta. Não rabisque os quadrados pretos.', 2.7);
      if (i) out.push(`0.6 G [3 3] 0 d 0.5 w ${X(10)} ${Y(i * slot)} m ${X(200)} ${Y(i * slot)} l S [] 0 d`);
    }
    for (const p of shapes) {
      if (p.t === 'box') out.push(`0 g ${X(ox + p.x)} ${Y(oy + p.y + p.h)} ${X(p.w)} ${X(p.h)} re f`);
      else if (p.t === 'line') out.push(`${p.gray} G ${X(0.2)} w ${X(ox + p.x1)} ${Y(oy + p.y1)} m ${X(ox + p.x2)} ${Y(oy + p.y2)} l S`);
      else if (p.t === 'ring') {
        const cx = ox + p.x, cy = oy + p.y, r = p.r, k = 0.5523 * r;
        out.push(`0 G ${X(0.3)} w ${X(cx + r)} ${Y(cy)} m ` + [
          [r, k, k, r, 0, r], [-k, r, -r, k, -r, 0], [-r, -k, -k, -r, 0, -r], [k, -r, r, -k, r, 0],
        ].map(c => `${X(cx + c[0])} ${Y(cy + c[1])} ${X(cx + c[2])} ${Y(cy + c[3])} ${X(cx + c[4])} ${Y(cy + c[5])} c`).join(' ') + ' S');
      } else {
        const w = [...p.s].reduce((a, c) => a + (WIDTHS[c] || 556), 0) * p.size / 1000;
        txt(ox + p.x - (p.align === 'center' ? w / 2 : p.align === 'right' ? w : 0), oy + p.y, p.s, p.size, p.bold, p.gray);
      }
    }
  }
  const content = out.join('\n');
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${X(pageW)} ${n(pageH * K)}] /Resources << /Font << /R 5 0 R /B 6 0 R >> >> /Contents 4 0 R >>`,
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
  let pdf = '%PDF-1.4\n';
  const offsets = objs.map((o, i) => { const at = pdf.length; pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') +
    `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from(pdf, c => c.charCodeAt(0) & 255); // WinAnsi: um byte por letra
}
