// Divide a folha da prova em páginas A4 (para o PDF), sem depender da quebra automática do navegador
// (no Chrome, colunas dentro de colunas e imagem "ao lado do texto" saíam com coluna vazia e figura longe do texto).
// Regras: a coluna/página é preenchida até o fim; a questão que não cabe continua
// na seguinte, cortada só num ponto seguro (entre linhas, nunca no meio de figura, fórmula ou alternativa);
// título "Questões discursivas" não fica sozinho no pé da página; na última página as duas colunas ficam com a
// mesma altura (pedido do dono, 2026-12-08: espaço em branco só no fim da última página).

export const PAGINA = { largura: 794, altura: 1123 };   // A4 em px CSS
const MM = 96 / 25.4;
export const UTIL = PAGINA.altura - (8 + 8) * MM;       // altura útil (margens 8 mm em cima e embaixo; iguais a .pagina-pdf)
const MIN_TRECHO = 40;     // não deixa só uma linha solta no pé da coluna (2 linhas, no mínimo)
const ENCOLHE = 0.4;       // figura que não cabe no fim da coluna pode diminuir até 40% do tamanho para caber

const caixa = e => e.getBoundingClientRect();
const SEM_ESPACO = Symbol('sem espaço');
// altura ocupada na coluna (até o fim do último item, sem a margem de baixo dele)
const usado = col => (col.lastElementChild ? caixa(col.lastElementChild).bottom - caixa(col).top : 0);

// pedaços que não podem ser cortados: linhas de texto, figuras, fórmulas, quadro, linhas de resposta
// (alternativa longa pode continuar na outra coluna, entre uma linha e outra)
function blocosInteiros(conteudo, base) {
  const r = document.createRange(), lista = [];
  // questão com espaço para cálculo fica inteira (pergunta, alternativas e quadro juntos), se couber numa coluna
  if (conteudo.querySelector('.quadro.calculo') && caixa(conteudo).height <= 0.9 * UTIL) return [[0, caixa(conteudo).height]];
  const tw = document.createTreeWalker(conteudo, NodeFilter.SHOW_TEXT);
  for (let t; (t = tw.nextNode());) {
    if (!t.data.trim()) continue;
    r.selectNodeContents(t);
    for (const x of r.getClientRects()) lista.push([x.top - base, x.bottom - base]);
  }
  conteudo.querySelectorAll('img, .ML__latex, .alts .letra, .quadro, .pauta > div, table, svg, canvas').forEach(e => {
    const x = caixa(e);
    if (x.height) lista.push([x.top - base, x.bottom - base]);
  });
  return lista;
}

// maior ponto seguro de corte entre min e max (medido do topo do item inteiro), ou null
function pontoDeCorte(conteudo, min, max) {
  const base = caixa(conteudo).top;
  const blocos = blocosInteiros(conteudo, base);
  const seguro = y => !blocos.some(([a, b]) => a < y - 0.5 && b > y + 0.5);
  let melhor = null;
  for (const [a, b] of blocos) for (const y of [a, b]) {
    if (y >= min && y <= max && (melhor === null || y > melhor) && seguro(y)) melhor = y;
  }
  return melhor;
}

// continuação de um item já cortado: cópia deslocada para cima, mostrando a partir de "desde"
function trecho(el, desde) {
  const w = document.createElement('div');
  w.className = 'trecho';
  const c = el.cloneNode(true);
  c.style.marginTop = -desde + 'px';
  w.append(c);
  return w;
}

// alternativas curtas vão lado a lado, em colunas alinhadas: o maior número que cabe sem quebrar nenhuma
// (5 alternativas: numa linha, em 3 ou em 2 colunas). Mede já na coluna da página e confere depois de aplicar,
// porque ao lado de uma figura sobra menos largura. Se nada couber, ficam uma embaixo da outra.
function ladoALado(questao) {
  const ol = questao.querySelector(':scope > ol.alts:not(.vf)');
  if (!ol || ol.dataset.medida || ol.querySelector('img:not([data-pos=linha])')) return;
  ol.dataset.medida = '1';
  const itens = [...ol.children], n = itens.length;
  ol.classList.add('medindo'); // cada alternativa na sua largura natural, sem quebrar
  const natural = itens.map(li => caixa(li));
  ol.classList.remove('medindo');
  const maior = Math.max(...natural.map(r => r.width));
  for (const k of [n, n === 5 ? 3 : 0, 2]) {
    if (k < 2 || k > n) continue;
    ol.classList.add('lado-a-lado');
    ol.style.gridTemplateColumns = `repeat(${k}, minmax(0, 1fr))`;
    if (itens.every((li, i) => caixa(li).width >= Math.min(maior, natural[i].width) - 0.5 && caixa(li).height <= natural[i].height + 2)) return;
  }
  ol.classList.remove('lado-a-lado');
  ol.style.gridTemplateColumns = '';
}

class Fluxo {
  constructor(palco, classe, estilo) {
    this.palco = palco;
    this.classe = classe;
    this.estilo = estilo;  // ex.: --t (letra diminuída)
    this.paginas = [];
    this.novaPagina();
  }
  novaPagina() {
    const pg = document.createElement('div');
    pg.className = 'pagina-pdf'; pg.lang = 'pt-BR';  // sem lang o PDF (html-to-image) não hifeniza e o texto justificado abre buracos
    this.folha = document.createElement('article');
    this.folha.className = this.classe;
    this.folha.style.cssText = this.estilo;
    pg.append(this.folha);
    this.palco.append(pg);
    this.paginas.push(pg);
    this.seg = null;
  }
  // abre uma faixa com 1 ou 2 colunas na página atual
  abrir(ncol, { classe = '', margem = '' } = {}) {
    this.ncol = ncol;
    this.classeSeg = classe;
    this.criarSeg(margem);
  }
  criarSeg(margem = '') {
    const s = document.createElement('div');
    s.className = 'seg' + (this.ncol === 2 ? ' duo' : '') + (this.classeSeg ? ' ' + this.classeSeg : '');
    if (margem) s.style.marginTop = margem;
    for (let i = 0; i < this.ncol; i++) s.append(Object.assign(document.createElement('div'), { className: 'col' }));
    this.folha.append(s);
    this.seg = s;
    this.ci = 0;
    this.entradas = [];  // o que foi posto nesta faixa: { el, desde } (para refazer no equilíbrio)
  }
  get col() { return this.seg.children[this.ci]; }
  // espaço até o pé da página; no equilíbrio, também limitado pela altura de coluna em teste (teto)
  livre(col) { return Math.min(UTIL - (caixa(col).top - caixa(this.folha).top), this.teto ?? Infinity); }
  cabe(col) { return usado(col) <= this.livre(col) + 0.5; }
  // próxima coluna; na última, página nova (levando junto um título que ficaria sozinho no pé)
  avancar() {
    const col = this.col;
    const ult = col.lastElementChild;
    // vale também quando o título é o primeiro da faixa dele, mas há conteúdo antes na mesma página
    const titulo = ult?.matches('h3.sub') && (col.children.length > 1 || this.seg.previousElementSibling) ? ult : null;
    titulo?.remove();
    if (this.ci < this.ncol - 1) this.ci++;
    else if (this.teto != null) throw SEM_ESPACO;   // equilíbrio: não cabe nesta altura
    else { this.novaPagina(); this.criarSeg(); }
    if (titulo) { this.col.append(titulo); if (!this.entradas.length) this.entradas.push({ el: titulo, desde: 0 }); }
  }
  colocar(el, desde = 0) {
    for (let voltas = 0; voltas < 200; voltas++) {
      const col = this.col;
      const no = desde ? trecho(el, desde) : el;
      col.append(no);
      if (!desde) ladoALado(el);
      if (this.entradas.at(-1)?.el !== el) this.entradas.push({ el, desde });
      if (this.cabe(col)) return;
      const conteudo = desde ? no.firstChild : el;
      const topo = caixa(no).top - caixa(col).top;
      const espaco = this.livre(col) - topo;                   // quanto do item cabe aqui
      const inteiro = caixa(conteudo).height;                   // altura do item todo
      const cheia = this.livre(col) > 0.85 * UTIL && col.firstElementChild === no;  // coluna vazia no alto da página
      // pedido do dono (2026-12-08): só passa para a próxima coluna/página depois de encher esta; a questão
      // que não cabe continua na seguinte, cortada num ponto seguro (nunca no meio de figura ou alternativa)
      let y = pontoDeCorte(conteudo, desde + (cheia ? 1 : MIN_TRECHO), desde + espaco);
      if (this.teto == null && this.encolher(el, conteudo, y ?? desde, desde + espaco)) { no.remove(); continue; }
      if (y === null && cheia) y = desde + espaco;               // nem numa página inteira cabe: corta assim mesmo
      if (y === null) { no.remove(); this.avancar(); continue; }
      // corta: este pedaço fica aqui com altura fixa; o resto segue na próxima coluna
      let pedaco = no;
      if (!desde) { pedaco = Object.assign(document.createElement('div'), { className: 'trecho' }); no.replaceWith(pedaco); pedaco.append(no); }
      pedaco.style.height = (y - desde) + 'px';
      desde = y;
      if (desde >= inteiro - 0.5) return;
      this.avancar();
    }
  }
  // figura que começa no espaço livre mas não cabe até o pé: diminui (até ENCOLHE) para caber, em vez de deixar branco
  encolher(el, conteudo, ate, fim) {
    if (fim - ate < 40) return false;
    const base = caixa(conteudo).top;
    const imgs = [...conteudo.querySelectorAll('img:not([data-pos=linha])')];
    const k = imgs.findIndex(im => { const r = caixa(im); return r.top - base >= ate - 2 && r.top - base < fim - 30 && r.bottom - base > fim; });
    if (k < 0) return false;
    const orig = el.querySelectorAll('img:not([data-pos=linha])')[k];
    if (!orig || orig.dataset.encolhida) return false;
    const r = caixa(imgs[k]), alvo = fim - (r.top - base) - 6;
    if (alvo < ENCOLHE * r.height) return false;
    Object.assign(orig.style, { height: alvo + 'px', width: 'auto', maxHeight: 'none', maxWidth: '100%' });
    orig.dataset.encolhida = '1';
    return true;
  }
  // na última página das colunas, deixa as duas colunas com a mesma altura: refaz a faixa com uma altura de
  // coluna cada vez menor (busca binária) e fica com a menor em que tudo cabe; a questão pode continuar na outra coluna
  equilibrar() {
    if (this.ncol !== 2) return;
    this.seg.dataset.equilibrada = '1';
    const entradas = this.entradas.slice();
    if (!entradas.length) return;
    const [c1, c2] = this.seg.children;
    const atual = [[...c1.children], [...c2.children]];
    const alto = Math.max(usado(c1), usado(c2));
    const tenta = teto => {
      c1.replaceChildren(); c2.replaceChildren();
      this.ci = 0; this.teto = teto; this.entradas = [];
      try { for (const { el, desde } of entradas) this.colocar(el, desde); return true; }
      catch (e) { if (e === SEM_ESPACO) return false; throw e; }
      finally { this.teto = null; }
    };
    let lo = alto / 2 - 1, hi = alto, ok = null;
    for (let i = 0; i < 14 && hi - lo > 1; i++) {
      const meio = (lo + hi) / 2;
      if (tenta(meio)) { hi = meio; ok = meio; } else lo = meio;
    }
    if (ok === null || !tenta(ok)) {  // nada melhor: volta ao que era
      c1.replaceChildren(...atual[0]); c2.replaceChildren(...atual[1]);
      this.entradas = entradas;
    }
  }
}

// como o lushcolumns do LaTeX: o resto que sobra no pé de cada coluna (corte só entre linhas ou antes de figura)
// vira espaço igual entre as questões, para as colunas terminarem alinhadas: no pé da página ou, na última faixa
// (equilibrada), na altura da coluna mais alta. Pedido do dono (2026-12-08): formatação sempre proporcional.
const MAX_ESTICA = 6 * MM;    // espaço extra máximo em cada vão
function esticar(paginas) {
  for (const pg of paginas) {
    const folha = pg.firstElementChild;
    for (const seg of pg.querySelectorAll('.seg.duo')) {
      const cols = [...seg.children];
      const alvo = seg.dataset.equilibrada ? Math.max(...cols.map(usado)) : UTIL - (caixa(seg).top - caixa(folha).top);
      for (const col of cols) {
        const sobra = alvo - usado(col);
        if (sobra < 2) continue;
        // onde pôr o espaço: entre as questões; se a coluna tem uma questão inteira só, entre os parágrafos e as alternativas dela
        // entre as questões e, dentro das questões inteiras, entre os parágrafos e as alternativas
        const filhos = [...col.children];
        const vaos = [...filhos.slice(1), ...filhos.filter(q => q.matches('.questao')).flatMap(q =>
          [...q.querySelectorAll(':scope > .enunciado > :not(:first-child), :scope > .alts, :scope > .alts:not(.lado-a-lado) > li + li')])];
        if (!vaos.length) continue;
        const extra = Math.min(sobra / vaos.length, MAX_ESTICA);
        for (const it of vaos) {
          const ant = it.previousElementSibling;
          const antes = ant ? parseFloat(getComputedStyle(ant).marginBottom) || 0 : 0;  // margens entre irmãos se juntam
          it.style.marginTop = (Math.max(antes, parseFloat(getComputedStyle(it).marginTop) || 0) + extra) + 'px';
        }
      }
    }
  }
}

// folha (de folhaProva) → páginas .pagina-pdf dentro do palco (o palco precisa estar no documento)
export function paginarFolha(palco, folha) {
  const f = new Fluxo(palco, folha.className, folha.style.cssText);
  const ampliada = folha.classList.contains('letra-ampliada');
  for (const b of [...folha.children]) {
    if (b.matches('.colunas')) {
      f.abrir(ampliada ? 1 : 2, { margem: '3mm' });
      for (const q of [...b.children]) f.colocar(q);
      f.equilibrar();
      f.seg = null;
      continue;
    }
    if (b.matches('.pagina-cartao')) { // cartão em folha separada: sempre numa página só dele
      f.novaPagina();
      f.abrir(1);
      f.colocar(b);
      f.seg = null;
      continue;
    }
    if (!f.seg) f.abrir(1);
    if (b.matches('.discursivas')) {
      f.seg.classList.add('discursivas');
      f.classeSeg = 'discursivas';
      for (const q of [...b.children]) f.colocar(q);
      continue;
    }
    f.colocar(b);
  }
  esticar(f.paginas);
  return f.paginas;
}

// monta as páginas de uma folha nova: espera imagens e fontes para medir certo
async function montar(palco, folha) {
  const molde = document.createElement('div');
  molde.className = 'pagina-pdf'; molde.lang = 'pt-BR';
  molde.append(folha);
  palco.append(molde);
  await Promise.all([...folha.querySelectorAll('img')].map(i => i.decode().catch(() => {})));
  // tamanho fixo em cada figura: as cópias feitas ao partir uma questão já nascem com a altura certa
  // (sem isso, uma figura ainda carregando media 0 e o corte caía no meio dela)
  for (const i of folha.querySelectorAll('img')) if (i.naturalWidth && !i.getAttribute('width')) { i.setAttribute('width', i.naturalWidth); i.setAttribute('height', i.naturalHeight); }
  await document.fonts.ready;
  const paginas = paginarFolha(palco, folha);
  molde.remove();
  return paginas;
}

// letra padrão, a menor só diminuindo a letra e a menor com espaços menores (a ampliada, de baixa visão, nunca diminui)
export const LETRA_AJUSTE = { normal: [11, 9, 8.5], grande: [13, 11, 10.5] };

// criar(pt, compacta) → folha nova (pt 0 = letra padrão). Com "ajustar", procura a MAIOR letra (de 0,25 em 0,25 pt)
// que deixa a prova com menos páginas: primeiro só diminuindo a letra; se nem a menor bastar, também com
// espaços menores (compacta). Se nada poupa folha, fica tudo padrão. Devolve { paginas, pt, compacta }
// (pt 0 = sem ajuste). As páginas escolhidas ficam no palco.
export async function paginarProva(palco, criar, { letra = 'normal', ajustar = false } = {}) {
  const padrao = await montar(palco, criar(0, false));
  const faixa = ajustar && LETRA_AJUSTE[letra];
  if (!faixa || padrao.length < 2) return { paginas: padrao, pt: 0, compacta: false };
  const [cheia, menorSo, menorCompacta] = faixa;
  const tirar = ps => ps.forEach(p => p.remove());
  for (const compacta of [false, true]) {
    const menor = compacta ? menorCompacta : menorSo;
    let melhor = { paginas: await montar(palco, criar(menor, compacta)), pt: menor, compacta };
    const alvo = melhor.paginas.length;
    if (alvo >= padrao.length) { tirar(melhor.paginas); continue; }
    tirar(padrao);
    // busca binária: passos de 0,25 pt entre a menor (cabe) e a padrão
    let lo = 0, hi = Math.round((cheia - menor) / 0.25) + (compacta ? 1 : 0);
    while (hi - lo > 1) {
      const meio = (lo + hi) >> 1, pt = menor + meio * 0.25;
      const ps = await montar(palco, criar(pt, compacta));
      if (ps.length <= alvo) { tirar(melhor.paginas); melhor = { paginas: ps, pt, compacta }; lo = meio; }
      else { tirar(ps); hi = meio; }
    }
    return melhor;
  }
  return { paginas: padrao, pt: 0, compacta: false };
}
