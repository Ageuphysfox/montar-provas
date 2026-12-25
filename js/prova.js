// Página A4 da prova e do gabarito, no visual das provas em LaTeX do IFTO Gurupi:
// cabeçalho em tabela, instruções, cartão-resposta, questões em 2 colunas, alternativas A–E.
import { sanitizar } from './esquema.js';
import { desenharFormulas } from './formula.js';
import { idCorretor } from './corretor.js';

const LETRAS = ['A', 'B', 'C', 'D', 'E'];
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const semConteudo = h => !/<img|class="f"/.test(h || '') && !(h || '').replace(/<[^>]*>|&nbsp;|\s/g, '');
// tira linhas em branco do começo e do fim (vêm do Word ou da colagem) e junta várias seguidas numa só
const vazio = n => n.nodeName === 'BR' || (n.nodeType === 3 && !n.data.replace(/ /g, ' ').trim())
  || (/^(P|DIV)$/.test(n.nodeName) && !n.textContent.replace(/ /g, ' ').trim() && !n.querySelector('img, span.f'));
function aparar(html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  const c = t.content;
  const pontas = el => {
    while (el.firstChild && vazio(el.firstChild)) el.firstChild.remove();
    while (el.lastChild && vazio(el.lastChild)) el.lastChild.remove();
  };
  pontas(c);
  c.querySelectorAll('p, div').forEach(pontas); // "texto<br><br>" dentro do parágrafo
  let antes = false;
  [...c.childNodes].forEach(n => {
    if (n.nodeType === 3 && !n.data.trim()) return;
    const v = vazio(n);
    if (v && antes) n.remove();
    antes = v;
  });
  return t.innerHTML;
}
// "q₁ = 20 μC" não se parte no sinal de igual, nem "1 000" entre os grupos de algarismos
const limpo = h => aparar(sanitizar(h || '')).replace(/ = /g, '&nbsp;=&nbsp;').replace(/(\d) (?=\d{3}(?!\d))/g, '$1&nbsp;');
// quantas alternativas a questão tem: até a última com conteúdo (2 a 5); as vazias do fim não aparecem
export function nAlternativas(alts) {
  let n = 0;
  (alts || []).slice(0, 5).forEach((a, i) => { if (!semConteudo(a)) n = i + 1; });
  return Math.max(2, n);
}
export const fmtPts = v => (+v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const rotPts = v => `${fmtPts(v)} ${+v === 1 ? 'ponto' : 'pontos'}`;

export const INSTRUCOES_PADRAO = 'Responda no cartão, com caneta azul ou preta, pintando toda a bolinha de uma só alternativa por questão. Questão com duas marcas ou rasurada será anulada. Não rabisque os quadrados pretos.';

// itens: [{ q: questão (objeto completo), pts }] na ordem escolhida; objetivas vêm primeiro na folha
export function ordenarItens(itens) {
  return [...itens.filter(i => i.q.tipo === 'objetiva'), ...itens.filter(i => i.q.tipo !== 'objetiva')];
}

// Verdadeiro ou falso: objetiva com vf = true, afirmativas = [html] e correta = 'VFFV' (uma letra por afirmativa).
// Cada afirmativa vale uma linha do cartão (bolinhas V e F); no cartão, duas afirmativas seguidas dividem a mesma linha física.
export const ehVf = q => q.tipo === 'objetiva' && !!q.vf;
export const linhasCartao = q => ehVf(q) ? (q.afirmativas || []).length : 1;
// vf[i] = true nas linhas de verdadeiro ou falso do cartão
export const mascaraVf = itens => itens.flatMap(i => ehVf(i.q) ? Array(linhasCartao(i.q)).fill(true) : [false]);

let cacheCartao = {};
// ident = { codigo, nome }: mini QR com o código da prova (sem respostas), para o Corretor saber de que prova é o cartão
function imagemCartao(vf, ident) {
  const n = vf.length, chave = vf.map(Number).join('') + (ident ? ident.codigo + ident.nome : '');
  if (typeof paintCard !== 'function' || n < 1 || n > 40) return null;
  if (!cacheCartao[chave]) {
    const c = document.createElement('canvas');
    paintCard(c, n, 300 / 25.4, vf, ident); // 300 dpi
    cacheCartao[chave] = c.toDataURL('image/png');
  }
  return cacheCartao[chave];
}

// curso digitado pelo professor ou, vazio, uma linha para o aluno escrever
const campoCurso = c => c.curso ? ` <span class="curso">${esc(c.curso)}</span>` : '<span class="preencher"></span>';

// QR do PDF do gabarito: importa as respostas de todas as versões no Corretor
let cacheQr = {};
function blocoQr(link, codigo) {
  if (!cacheQr[link]) {
    const tela = document.createElement('canvas'), lado = pintarQrGabarito(tela, link);
    cacheQr = { [link]: { img: tela.toDataURL('image/png'), mm: Math.min(60, Math.max(30, lado * 0.62)) } };
  }
  const { img, mm } = cacheQr[link];
  return `<div class="qr-gab"><img src="${img}" alt="QR do gabarito" style="width:${mm.toFixed(1)}mm"><div>
    <b>Para corrigir com o celular</b><br>Abra o Corretor de Provas, toque em <b>Ler QR do gabarito</b> e aponte para este QR. O gabarito entra sozinho${codigo ? `, e o corretor passa a reconhecer os cartões desta prova pelo código <b>${codigo}</b>` : ''}.<br><i>Contém as respostas: não mostre aos alunos.</i></div></div>`;
}

function cabecalho(c, titulo, gabarito, comCartao, versao, codigo) {
  const linha = (a, b) => `<tr><td>${a}</td><td>${b}</td></tr>`;
  const inst = [c.instituicao, c.campus && `Campus ${c.campus}`].filter(Boolean).map(esc).join(' — ');
  // cada item inteiro; com letra grande a linha quebra depois de uma barra, nunca no meio de "1º Ano"
  const curso = [c.disciplina, c.serie, c.etapa].filter(Boolean).map(x => `<span class="nw">${esc(x)}</span>`).join('&nbsp;| ');
  const data = c.data ? new Date(c.data + 'T12:00').toLocaleDateString('pt-BR') : '&nbsp;&nbsp;&nbsp;/&nbsp;&nbsp;&nbsp;/&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;';
  return `<table class="cab">
    ${linha(`<b>${inst || '&nbsp;'}</b>`, `<b>${c.professor ? 'Prof. ' + esc(c.professor) : '&nbsp;'}</b>`)}
    ${linha(`<div class="linha-curso"><span>${curso ? curso + '&nbsp;| ' : ''}<b class="nw">Curso:</b></span>${campoCurso(c)}</div>`, `<b>Valor:</b> ${c.valor ? rotPts(c.valor) : '&nbsp;'}&nbsp;| <b class="nw">Nota:</b>`)}
    ${linha(`<b>${esc(titulo || 'Avaliação')}${gabarito ? ' — GABARITO' : ''}</b>${versao ? ` <span class="tipo">Tipo ${versao}</span>` : ''}${codigo ? ` <span class="codigo">Cód. ${codigo}</span>` : ''}`, `<b>Data:</b> ${data}`)}
    ${!comCartao ? `<tr class="nome"><td colspan="2"><b>Nome:</b></td></tr>` : ''}
  </table>`;
}

function questaoHtml(item, n, gabarito) {
  const q = item.q;
  // espaço para a resolução numa objetiva, pedido item a item na prova (altura em mm); o gabarito não precisa
  const calculo = !gabarito && q.tipo === 'objetiva' && item.calc > 0 ? `<div class="quadro calculo" style="height:${+item.calc}mm"></div>` : '';
  const pts = item.pts ? ` <span class="pts">(${rotPts(item.pts)})</span>` : '';
  let h = `<section class="questao ${q.tipo}"><div class="enunciado"><span class="num">${n}.</span>${pts}${limpo(q.enunciado)}</div>`;
  if (ehVf(q)) {
    const af = q.afirmativas || [];
    if (af.length > 1) h = h.replace(`<span class="num">${n}.</span>`, `<span class="num">${n} a ${n + af.length - 1}.</span>`);
    h += '<ol class="alts vf">' + af.map((a, i) => {
      const r = (q.correta || '')[i] || '';
      return `<li><span class="letra">${n + i})</span><div><span class="parenteses">(${gabarito ? `<b>${r || '?'}</b>` : '&ensp;&ensp;'})</span> ${limpo(a)}</div></li>`;
    }).join('') + '</ol>';
  } else if (q.tipo === 'objetiva') {
    if ((q.alternativas || []).every(semConteudo)) return h + calculo + '</section>'; // todas vazias = alternativas na imagem
    h += '<ol class="alts">' + LETRAS.slice(0, nAlternativas(q.alternativas)).map((L, i) => {
      const alt = q.alternativas?.[i];
      const certa = gabarito && q.correta === L;
      return `<li class="${certa ? 'certa' : ''}"><span class="letra">${certa ? '●' : L + ')'}</span><div>${limpo(alt)}</div></li>`;
    }).join('') + '</ol>';
  } else if (gabarito) {
    h += `<div class="esperada"><b>Resposta esperada:</b> ${limpo(q.esperada) || '<i>(não informada)</i>'}</div>`;
  } else {
    const n = Math.min(40, Math.max(1, +q.linhas || 6));
    h += q.espaco === 'quadro' ? `<div class="quadro" style="height:${n * 8}mm"></div>` // mesma altura das linhas (8 mm cada)
      : `<div class="pauta">${'<div></div>'.repeat(n)}</div>`;
  }
  return h + calculo + '</section>';
}

// prova: { titulo, cabecalho, letra: 'normal'|'grande'|'ampliada' }; tamanho: letra em pt no lugar da padrão
// link: no gabarito, o endereço que vai no QR (linkCorretor)
export function folhaProva(prova, itens, { gabarito = false, versao = '', tamanho = 0, compacta = false, link = '' } = {}) {
  const c = prova.cabecalho || {};
  const ord = ordenarItens(itens);
  const obj = ord.filter(i => i.q.tipo === 'objetiva');
  const disc = ord.filter(i => i.q.tipo !== 'objetiva');
  const folha = document.createElement('article');
  folha.className = `folha letra-${prova.letra || 'normal'}`; folha.lang = 'pt-BR';
  if (compacta) folha.classList.add('compacta'); // espaços menores (paginas.js, para caber em menos folhas)
  if (tamanho) folha.style.setProperty('--t', tamanho + 'pt'); // letra diminuída para caber em menos folhas (paginas.js)
  const vf = mascaraVf(obj), linhas = vf.length; // linhas do cartão (cada afirmativa de V ou F é uma)
  // prova ainda não salva não tem id, logo não tem código (o PDF salva a prova antes)
  const cod = prova.id && linhas && linhas <= 40 && typeof codigoProva === 'function' ? codigoProva(idCorretor(prova.id, versao)) : '';
  const codigo = cod && codigoBonito(cod);
  const ident = cod ? { codigo: cod, nome: (prova.titulo || 'Prova') + (versao ? ' — Tipo ' + versao : '') } : null;
  const img = !gabarito && linhas ? imagemCartao(vf, ident) : null;
  const inicio = []; obj.reduce((n, it) => { inicio.push(n); return n + linhasCartao(it.q); }, 1);
  let h = cabecalho(c, prova.titulo, gabarito, !!img, versao, codigo);
  if (gabarito) {
    h += '<h3 class="sub">Respostas das objetivas</h3><table class="grade-gab"><tr>' +
      obj.flatMap((it, i) => ehVf(it.q) ? (it.q.afirmativas || []).map((_, j) => `<td><b>${inicio[i] + j}</b> ${esc((it.q.correta || '')[j] || '—')}</td>`)
        : [`<td><b>${inicio[i]}</b> ${esc(it.q.correta || '—')}</td>`]).join('') + '</tr></table>';
    if (link) h += blocoQr(link, codigo);
  } else {
    const instr = (c.instrucoes || INSTRUCOES_PADRAO) + (!c.instrucoes && vf.includes(true) ? ' Nas questões de verdadeiro ou falso, cada afirmativa tem a sua linha no cartão: marque V ou F.' : '');
    if (c.instrucoes !== '') h += `<p class="instrucoes"><b>Instruções:</b> ${esc(instr)}</p>`;
  }
  // cartão-resposta: no início (padrão), no fim ou sozinho numa folha separada (para destacar)
  const pos = gabarito || !img ? '' : prova.cartao || 'inicio';
  const cartao = img ? `<div class="cartao"><img src="${img}" alt="Cartão-resposta com ${linhas} questões" style="width:${(CARD.W + 14).toFixed(1)}mm"></div>` : '';
  if (pos === 'inicio') h += cartao;
  if (obj.length) h += `<div class="colunas">${obj.map((it, i) => questaoHtml(it, inicio[i], gabarito)).join('')}</div>`;
  if (disc.length) {
    h += `<h3 class="sub">Questões discursivas</h3><div class="discursivas">${disc.map((it, i) => questaoHtml(it, linhas + i + 1, gabarito)).join('')}</div>`;
  }
  if (pos === 'fim') h += cartao;
  if (pos === 'separada') {
    const inst = [c.instituicao, c.campus && `Campus ${c.campus}`].filter(Boolean).map(esc).join(' — ');
    h += `<div class="pagina-cartao"><div class="cab-cartao">
      <div>${inst ? `<b>${inst}</b><br>` : ''}${esc(prova.titulo || 'Avaliação')}${versao ? ` <span class="tipo">Tipo ${versao}</span>` : ''}</div>
      <div class="linha-curso"><span><b>Curso:</b></span>${campoCurso(c)}<span>&emsp;<b>Data:</b> ${c.data ? new Date(c.data + 'T12:00').toLocaleDateString('pt-BR') : ''}</span></div>
    </div>${cartao}</div>`;
  }
  if (!ord.length) h += '<p class="vazia">As questões escolhidas aparecem aqui.</p>';
  folha.innerHTML = h;
  desenharFormulas(folha);
  return folha;
}
