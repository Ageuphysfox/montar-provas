// Leitura do cartão-resposta a partir de uma foto.
// Medidas em milímetros, com origem no centro do quadrado preto superior esquerdo.
// São as mesmas de \cartao em avaliacao_atrito_energia.tex.
const CARD = {
  W: 150, marker: 6, r: 2.3,
  rowY: i => 24 + 6.4 * i,
  colX: [[24, 34, 44, 54, 64], [94, 104, 114, 124, 134]],
  codeU: [112, 119, 126, 133], // quadradinhos no topo: linhas por coluna além de 6, em binário
  qr: { u: 131, v: 4, lado: 11.55 }, // mini QR com o código da prova (codigo.js), à direita do nome
};
const NQ = 12;
const LETTERS = ['A', 'B', 'C', 'D', 'E'];
const rowsFor = nq => Math.max(6, Math.ceil(nq / 2)); // linhas por coluna (até 12 questões: 6)
const cardHeight = rows => 62 + 6.4 * (rows - 6);
// Onde cada linha da prova fica no cartão. Verdadeiro ou falso seguidas dividem a linha do cartão:
// duas afirmativas por linha (V F nas bolinhas A–B e D–E), para gastar a metade do espaço.
// pos[q] = [linha do cartão, 0 ou 1 (qual metade)]; np = linhas usadas no cartão.
function layoutCard(nq, vf = []) {
  const pos = []; let row = 0;
  for (let i = 0; i < nq; row++) {
    if (vf[i] && i + 1 < nq && vf[i + 1]) { pos[i] = [row, 0]; pos[i + 1] = [row, 1]; i += 2; }
    else { pos[i] = [row, 0]; i++; }
  }
  return { pos, np: row };
}
// lay = layoutCard(...); sem ele, a questão q ocupa a linha q
const bubbleCenter = (q, o, rows = 6, lay) => {
  const [row, half] = lay ? lay.pos[q] : [q, 0];
  return [CARD.colX[row < rows ? 0 : 1][o + 3 * half], CARD.rowY(row % rows)];
};

// Peso maior no vermelho: caneta azul fica escura.
function toGray(rgba, n) {
  const g = new Uint8Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) g[i] = (rgba[j] * 154 + rgba[j + 1] * 90 + rgba[j + 2] * 12) >> 8;
  return g;
}

// Limiar adaptativo: escuro em relação à vizinhança (aguenta sombra na foto).
function binarize(g, w, h, k) {
  const W = w + 1, S = new Uint32Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) { row += g[y * w + x]; S[(y + 1) * W + x + 1] = S[y * W + x + 1] + row; }
  }
  const half = Math.round(Math.max(w, h) / 16), bin = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - half), y1 = Math.min(h, y + half + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - half), x1 = Math.min(w, x + half + 1);
      const sum = S[y1 * W + x1] - S[y0 * W + x1] - S[y1 * W + x0] + S[y0 * W + x0];
      bin[y * w + x] = g[y * w + x] * (y1 - y0) * (x1 - x0) < sum * k ? 1 : 0;
    }
  }
  return bin;
}

// Manchas escuras com formato de quadrado cheio (mesmo visto em perspectiva).
function squareBlobs(bin, w, h) {
  const seen = new Uint8Array(w * h), stack = new Int32Array(w * h), out = [];
  const M = Math.max(w, h), minA = (M * 0.006) ** 2, maxA = (M * 0.15) ** 2;
  const push = (i, s) => { if (bin[i] && !seen[i]) { seen[i] = 1; stack[s.top++] = i; } };
  for (let p = 0; p < w * h; p++) {
    if (!bin[p] || seen[p]) continue;
    const s = { top: 0 };
    push(p, s);
    let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
    while (s.top) {
      const i = stack[--s.top], x = i % w, y = (i - x) / w;
      n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
      if (x > 0) push(i - 1, s);
      if (x < w - 1) push(i + 1, s);
      if (y > 0) push(i - w, s);
      if (y < h - 1) push(i + w, s);
    }
    if (n < minA || n > maxA) continue;
    const cx = sx / n, cy = sy / n;
    const vxx = sxx / n - cx * cx, vyy = syy / n - cy * cy, vxy = sxy / n - cx * cy;
    const t = (vxx + vyy) / 2, d = Math.hypot((vxx - vyy) / 2, vxy);
    const l1 = t + d, l2 = t - d;
    if (l2 <= 0 || l2 / l1 < 0.35) continue;
    const q = n / (12 * Math.sqrt(l1 * l2));
    if (q < 0.82 || q > 1.18) continue;
    out.push({ x: cx, y: cy, n });
  }
  return out.sort((a, b) => b.n - a.n).slice(0, 40);
}

function homography(src, dst) {
  const A = [];
  for (let i = 0; i < 4; i++) {
    const [u, v] = src[i], [x, y] = dst[i];
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x, x]);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y, y]);
  }
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    if (Math.abs(A[c][c]) < 1e-10) return null;
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k];
    }
  }
  return A.map((row, i) => row[8] / row[i]);
}

function project(H, u, v) {
  const d = H[6] * u + H[7] * v + 1;
  return [(H[0] * u + H[1] * v + H[2]) / d, (H[3] * u + H[4] * v + H[5]) / d];
}

function darkFraction(bin, w, h, H, u, v, du, dv) {
  let dark = 0, total = 0;
  for (let i = 0; i <= 6; i++) for (let j = 0; j <= 4; j++) {
    const [x, y] = project(H, u - du + (2 * du * i) / 6, v - dv + (2 * dv * j) / 4);
    const xi = Math.round(x), yi = Math.round(y);
    total++;
    if (xi >= 0 && yi >= 0 && xi < w && yi < h) dark += bin[yi * w + xi];
  }
  return dark / total;
}

const quadArea = p => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % 4]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;

// Escolhe os 4 quadrados que formam o cartão e descobre qual canto é qual.
function findCard(blobs, bin, w, h) {
  const { W } = CARD, m = CARD.marker / 2;
  let best = null;
  const n = blobs.length;
  for (let a = 0; a < n - 3; a++) for (let b = a + 1; b < n - 2; b++) {
    if (blobs[a].n > blobs[b].n * 3) continue;
    for (let c = b + 1; c < n - 1; c++) {
      if (blobs[a].n > blobs[c].n * 3) continue;
      for (let d = c + 1; d < n; d++) {
        if (blobs[a].n > blobs[d].n * 3) break;
        const four = [blobs[a], blobs[b], blobs[c], blobs[d]];
        const cx = (four[0].x + four[1].x + four[2].x + four[3].x) / 4;
        const cy = (four[0].y + four[1].y + four[2].y + four[3].y) / 4;
        four.sort((p, q) => Math.atan2(p.y - cy, p.x - cx) - Math.atan2(q.y - cy, q.x - cx));
        let convex = true;
        for (let i = 0; i < 4; i++) {
          const p = four[i], q = four[(i + 1) % 4], r = four[(i + 2) % 4];
          if ((q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x) <= 0) convex = false;
        }
        if (!convex) continue;
        for (let s = 0; s < 4; s++) {
          const o = [0, 1, 2, 3].map(i => four[(i + s) % 4]);
          const len = (i, j) => Math.hypot(o[i].x - o[j].x, o[i].y - o[j].y);
          const top = len(0, 1), bottom = len(3, 2), left = len(0, 3), right = len(1, 2);
          if (top / bottom < 0.6 || top / bottom > 1.67 || left / right < 0.6 || left / right > 1.67) continue;
          const image = o.map(p => [p.x, p.y]);
          // a borda de cima não depende da altura: dá para ler a barra e o tamanho antes de saber a altura
          const top0 = homography([[0, 0], [W, 0], [W, 62], [0, 62]], image);
          if (!top0 || darkFraction(bin, w, h, top0, 21, 0, 7, 0.4) < 0.75) continue;
          const rows = 6 + CARD.codeU.reduce((v, u, i) => v + (darkFraction(bin, w, h, top0, u, 0, 0.8, 0.3) > 0.5 ? 1 << i : 0), 0);
          if (rows > 20) continue;
          const CH = cardHeight(rows), aspect = (top + bottom) / (left + right) / (W / CH);
          if (aspect < 0.6 || aspect > 1.65) continue;
          const corners = [[0, 0], [W, 0], [W, CH], [0, CH]];
          const white = [[7, 0], [W - 7, 0], [42, 0], [7, CH], [W - 7, CH], [21, CH], [W - 21, CH], [75, CH]];
          const Hm = homography(corners, image);
          if (!Hm) continue;
          // o tamanho de cada quadrado tem de combinar com a escala do cartão ali
          let misfit = 0, ok = true;
          for (let i = 0; i < 4; i++) {
            const [u, v] = corners[i];
            const expected = quadArea([[u - m, v - m], [u + m, v - m], [u + m, v + m], [u - m, v + m]].map(p => project(Hm, p[0], p[1])));
            const ratio = o[i].n / expected;
            if (ratio < 0.5 || ratio > 1.8) { ok = false; break; }
            misfit += Math.abs(Math.log(ratio));
          }
          if (!ok) continue;
          // a barra comprida (12 a 30 mm) também recusa o cartão antigo, de 4 alternativas
          const orient = darkFraction(bin, w, h, Hm, 21, 0, 7, 1.2);
          if (orient < 0.75 || darkFraction(bin, w, h, Hm, 27, 0, 1.5, 1.2) < 0.7) continue;
          let whiteSum = 0;
          for (const [u, v] of white) whiteSum += darkFraction(bin, w, h, Hm, u, v, 1.5, 1);
          const clean = whiteSum / white.length;
          if (clean > 0.15) continue;
          const score = orient - clean - 0.2 * misfit + 0.00002 * (top + left);
          if (!best || score > best.score) best = { score, H: Hm, rows };
        }
      }
    }
  }
  return best;
}

function grayAt(g, w, h, x, y) {
  if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) return 255;
  const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, i = yi * w + xi;
  return (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + w] * (1 - fx) + g[i + w + 1] * fx) * fy;
}

function disk(r0, r1, step) {
  const pts = [];
  for (let du = -r1; du <= r1 + 1e-9; du += step) for (let dv = -r1; dv <= r1 + 1e-9; dv += step) {
    const d = Math.hypot(du, dv);
    if (d >= r0 && d <= r1) pts.push([du, dv]);
  }
  return pts;
}
const CORE = disk(0, 1.7, 0.25), INNER = disk(0, 2.55, 0.45), AROUND = disk(2.75, 3.2, 0.4);

// Fração pintada de cada uma das bolinhas de uma questão.
function readBubbles(g, w, h, H, rows) {
  const result = [];
  for (let q = 0; q < rows * 2; q++) {
    const fills = [];
    for (let o = 0; o < LETTERS.length; o++) {
      const [cu, cv] = bubbleCenter(q, o, rows);
      const ring = [];
      for (const rad of [3.4, 3.8]) for (let k = 0; k < 24; k++) {
        const [x, y] = project(H, cu + rad * Math.cos(k * Math.PI / 12), cv + rad * Math.sin(k * Math.PI / 12));
        ring.push(grayAt(g, w, h, x, y));
      }
      ring.sort((a, b) => a - b);
      const paper = Math.max(40, ring[Math.floor(ring.length * 0.7)]);
      const darkness = (pts, u, v) => {
        let s = 0;
        for (const [du, dv] of pts) { const [x, y] = project(H, u + du, v + dv); s += Math.max(0, 1 - grayAt(g, w, h, x, y) / paper); }
        return s / pts.length;
      };
      // ajusta o centro (papel um pouco curvo desloca a bolinha)
      let bu = cu, bv = cv, bs = -Infinity;
      for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
        const du = i * 0.3, dv = j * 0.3;
        const s = darkness(INNER, cu + du, cv + dv) - darkness(AROUND, cu + du, cv + dv) - 0.012 * Math.hypot(du, dv);
        if (s > bs) { bs = s; bu = cu + du; bv = cv + dv; }
      }
      let dark = 0;
      for (const [du, dv] of CORE) { const [x, y] = project(H, bu + du, bv + dv); if (grayAt(g, w, h, x, y) < paper * 0.68) dark++; }
      fills.push(dark / CORE.length);
    }
    result.push(fills);
  }
  return result;
}

// '' = em branco, '*' = duas marcas; check = o professor deve conferir.
function decide(f) {
  const order = f.map((_, i) => i).sort((a, b) => f[b] - f[a]);
  const m1 = f[order[0]], m2 = f[order[1]];
  if (m1 >= 0.45) {
    if (m2 >= 0.45 && m2 >= m1 * 0.6) return { mark: '*', check: true };
    return { mark: LETTERS[order[0]], check: m2 >= 0.2 || m1 < 0.65 };
  }
  if (m1 >= 0.2) {
    if (m2 >= 0.2 && m2 > m1 * 0.6) return { mark: '*', check: true };
    return { mark: LETTERS[order[0]], check: true };
  }
  return { mark: '', check: m1 >= 0.1 };
}

// Verdadeiro ou falso: a linha só tem as duas primeiras bolinhas (V no lugar da A, F no da B).
const VF = ['V', 'F'];
function decideRow(f, vf) {
  if (!vf) return decide(f);
  const d = decide(f.slice(0, 2));
  if (d.mark === 'A' || d.mark === 'B') d.mark = VF[LETTERS.indexOf(d.mark)];
  return d;
}
// posição (0–4) da marca A–E, V ou F na linha
const markIndex = m => VF.includes(m) ? VF.indexOf(m) : LETTERS.indexOf(m);

// Acha o cartão na foto, sem precisar saber de que prova é: { H, rows, ch, g } ou null.
function locateCard(rgba, w, h, limiares = [0.72, 0.82, 0.62]) {
  const g = toGray(rgba, w * h);
  for (const k of limiares) {
    const bin = binarize(g, w, h, k), found = findCard(squareBlobs(bin, w, h), bin, w, h);
    if (found) return { H: found.H, rows: found.rows, ch: cardHeight(found.rows), g };
  }
  return null;
}
// Lê as respostas de um cartão já localizado.
// nq = questões da prova; um cartão de outro tamanho é recusado (ok: false, com rows)
// vf[i] = true quando a questão i é de verdadeiro ou falso
function readAnswers(loc, w, h, nq, vf = []) {
  const lay = layoutCard(nq, vf);
  if (loc.rows !== rowsFor(lay.np)) return { ok: false, rows: loc.rows };
  const fisicas = readBubbles(loc.g, w, h, loc.H, loc.rows);
  // uma entrada por linha da prova; nas de V/F, as duas bolinhas da metade dela
  const fills = Array.from({ length: Math.max(nq, fisicas.length) }, (_, i) => {
    if (i >= nq) return [0, 0, 0, 0, 0];
    const [row, half] = lay.pos[i];
    return vf[i] ? [...fisicas[row].slice(3 * half, 3 * half + 2), 0, 0, 0] : fisicas[row];
  });
  return { ok: true, H: loc.H, rows: loc.rows, ch: loc.ch, fills, answers: fills.map((f, i) => i < nq ? decideRow(f, vf[i]) : { mark: '', check: false }) };
}
function readCard(rgba, w, h, nq = NQ, limiares, vf = []) {
  const loc = locateCard(rgba, w, h, limiares);
  return loc ? readAnswers(loc, w, h, nq, vf) : { ok: false };
}

// Recorte "endireitado" de uma região do cartão, com s pixels por milímetro.
function warpRegion(rgba, w, h, H, u0, v0, u1, v1, s) {
  const W = Math.round((u1 - u0) * s), Hh = Math.round((v1 - v0) * s), out = new Uint8ClampedArray(W * Hh * 4);
  for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) {
    const [x, y] = project(H, u0 + (i + 0.5) / s, v0 + (j + 0.5) / s);
    const k = (j * W + i) * 4;
    if (x >= 0 && y >= 0 && x < w - 1 && y < h - 1) {
      const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, p = (yi * w + xi) * 4;
      for (let c = 0; c < 3; c++) {
        out[k + c] = (rgba[p + c] * (1 - fx) + rgba[p + 4 + c] * fx) * (1 - fy) +
          (rgba[p + w * 4 + c] * (1 - fx) + rgba[p + w * 4 + 4 + c] * fx) * fy;
      }
    } else out[k] = out[k + 1] = out[k + 2] = 255;
    out[k + 3] = 255;
  }
  return { width: W, height: Hh, data: out };
}
