// Identificação da prova por código e QR. Usado pelo Corretor e pelo Montar Provas (copiado por montar.py).
// 1) Cartão do aluno: mini QR só com o código da prova ("CP1K7F3QM"). NUNCA leva respostas.
// 2) Gabarito do professor: QR com o link que importa o gabarito inteiro (respostas e pontos).
const SITE_CORRETOR = 'https://ageuphysfox.github.io/corretor-de-provas/';
const ALFABETO = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // sem 0, 1, I, L e O, que se confundem

// código curto da prova, sempre o mesmo para o mesmo id (cada tipo A–D tem id próprio, logo código próprio)
function codigoProva(id) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const ch of String(id)) {
    const c = ch.codePointAt(0);
    a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  let n = 4294967296 * (2097151 & b) + (a >>> 0), s = '';
  for (let i = 0; i < 6; i++) { s += ALFABETO[n % 31]; n = Math.floor(n / 31); }
  return s;
}
const codigoBonito = c => c.slice(0, 3) + '-' + c.slice(3); // K7F-3QM

// texto → matriz do QR: { n, preto(linha, coluna) }
function matrizQr(texto, nivel = 'M', modo = 'Byte') {
  const q = qrcode(0, nivel);
  q.addData(texto, modo); q.make();
  return { n: q.getModuleCount(), preto: (l, c) => q.isDark(l, c) };
}
const textoQrCartao = codigo => 'CP1' + codigo;

/* ---------- gabarito inteiro num link curto ---------- */
const comum = l => l.reduce((a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return a.slice(0, i); });
// letras do gabarito: A–E, V, F; "-" = sem resposta; "_" = V/F sem resposta. Pontos repetidos: "2.5*10"
const juntarPontos = pts => {
  const r = [];
  for (const p of pts) { const u = r[r.length - 1]; if (u && u[0] === p) u[1]++; else r.push([p, 1]); }
  return r.map(([p, n]) => n > 1 ? p + '*' + n : String(p)).join(',');
};
function empacotarGabarito(provas) {
  const id = comum(provas.map(p => p.id)), nome = comum(provas.map(p => p.nome));
  const dados = [1, id, nome, provas[0].info || '', provas.map(p => {
    const l = [p.id.slice(id.length), p.nome.slice(nome.length),
      Array.from({ length: p.nq }, (_, i) => p.key[i] || (p.vf && p.vf[i] ? '_' : '-')).join(''), juntarPontos(p.pts.slice(0, p.nq))];
    const anuladas = (p.anul || []).flatMap((v, i) => v && i < p.nq ? [i] : []);
    return anuladas.length ? [...l, anuladas] : l;
  })];
  let bin = ''; new TextEncoder().encode(JSON.stringify(dados)).forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const deBase64 = b64 => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
// devolve no formato da cópia de segurança
function desempacotarGabarito(b64) {
  const [v, id, nome, info, lista] = JSON.parse(deBase64(b64));
  if (v !== 1 || !Array.isArray(lista) || !lista.length) throw new Error('formato');
  const provas = lista.map(([i, n, chaves, pontos, anuladas = []]) => ({
    id: id + i, nome: nome + n, info, nq: chaves.length,
    key: [...chaves].map(c => c === '-' || c === '_' ? '' : c), vf: [...chaves].map(c => 'VF_'.includes(c)),
    pts: pontos.split(',').flatMap(x => { const [p, k = 1] = x.split('*'); return Array(Math.min(40, +k)).fill(+p); }),
    anul: Array.from(chaves, (_, k) => anuladas.includes(k)),
  }));
  return { app: 'corretor-de-provas', atual: provas[0].id, provas, notas: [] };
}
const linkGabarito = provas => SITE_CORRETOR + '#g=' + empacotarGabarito(provas);
// link do gabarito (novo #g= ou antigo #gab=) → dados para importar; null se o texto não é um link desses
function lerLinkGabarito(texto) {
  const m = /#(g|gab)=([A-Za-z0-9_-]+)\s*$/.exec(texto || '');
  return m && (m[1] === 'g' ? desempacotarGabarito(m[2]) : JSON.parse(deBase64(m[2])));
}
// QR do gabarito num canvas, com a margem branca; devolve o lado em módulos (com a margem)
function pintarQrGabarito(canvas, link, px = 8) {
  const { n, preto } = matrizQr(link, 'M'), lado = n + 8, x = canvas.getContext('2d');
  canvas.width = canvas.height = lado * px;
  x.fillStyle = '#fff'; x.fillRect(0, 0, lado * px, lado * px); x.fillStyle = '#000';
  for (let l = 0; l < n; l++) for (let c = 0; c < n; c++) if (preto(l, c)) x.fillRect((c + 4) * px, (l + 4) * px, px, px);
  return lado;
}

/* ---------- leitura ---------- */
// lê o mini QR do cartão já localizado (H de locateCard). tem = há um QR impresso; codigo = null se não deu para ler
function lerCodigoCartao(rgba, w, h, H) {
  const { u, v, lado } = CARD.qr, m = 1.4;
  const zona = warpRegion(rgba, w, h, H, u - m, v - m, u + lado + m, v + lado + m, 14);
  const g = toGray(zona.data, zona.width * zona.height);
  const papel = Uint8Array.from(g).sort()[Math.floor(g.length * 0.85)];
  if (g.reduce((s, x) => s + (x < papel * 0.68), 0) / g.length < 0.15) return { tem: false, codigo: null };
  const ler = (d, l, a) => { const q = jsQR(d, l, a, { inversionAttempts: 'dontInvert' }), c = q && /^CP1([2-9A-Z]{6})$/.exec(q.data); return c && c[1]; };
  const limpo = redesenharQr(g, zona.width, m * 14, lado * 14);
  return { tem: true, codigo: ler(limpo.d, limpo.l, limpo.l) || ler(zona.data, zona.width, zona.height) || null };
}
// O lugar do QR no cartão é conhecido: lê os 21 x 21 quadradinhos direto (ajustando a posição pelos três
// alvos dos cantos) e redesenha o QR limpo. O jsQR sozinho se perde com um QR tão pequeno na foto.
function redesenharQr(g, larg, margem, lado) {
  const n = 21, px = 6, q = 4;
  const alvo = (l, c) => { // 1 preto, 0 branco, -1 não é alvo
    const li = l > 12 ? l - 14 : l, ci = c > 12 ? c - 14 : c;
    if ((l > 12 && c > 12) || li < -1 || li > 7 || ci < -1 || ci > 7) return -1;
    const d = Math.max(Math.abs(li - 3), Math.abs(ci - 3));
    return d === 3 || d < 2 ? 1 : 0;
  };
  const ponto = (x, y) => { let t = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) t += g[Math.round(y + j) * larg + Math.round(x + i)] || 0; return t / 9; };
  let melhor = null;
  for (const k of [0.97, 1, 1.03]) for (let dy = -6; dy <= 6; dy += 2) for (let dx = -6; dx <= 6; dx += 2) {
    const mod = lado * k / n, x0 = margem + dx + lado * (1 - k) / 2, y0 = margem + dy + lado * (1 - k) / 2;
    const em = (l, c) => ponto(x0 + (c + 0.5) * mod, y0 + (l + 0.5) * mod);
    let p = 0, np = 0, b = 0, nb = 0;
    for (let l = 0; l < n; l++) for (let c = 0; c < n; c++) { const a = alvo(l, c); if (a === 1) { p += em(l, c); np++; } else if (a === 0) { b += em(l, c); nb++; } }
    const contraste = b / nb - p / np;
    if (!melhor || contraste > melhor.contraste) melhor = { contraste, corte: (b / nb + p / np) / 2, em };
  }
  const l = (n + 2 * q) * px, d = new Uint8ClampedArray(l * l * 4).fill(255);
  for (let i = 0; i < n; i++) for (let c = 0; c < n; c++) {
    const a = alvo(i, c);
    if (a < 0 ? melhor.em(i, c) >= melhor.corte : !a) continue;
    for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) { const o = 4 * (((i + q) * px + y) * l + (c + q) * px + x); d[o] = d[o + 1] = d[o + 2] = 0; }
  }
  return { d, l };
}
// procura na imagem inteira o QR do gabarito; devolve o texto do link ou null
function lerQrGabarito(rgba, w, h) {
  const q = jsQR(rgba, w, h, { inversionAttempts: 'dontInvert' });
  return q && /#(g|gab)=/.test(q.data) ? q.data : null;
}
