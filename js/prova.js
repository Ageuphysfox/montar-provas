// Página A4 da prova e do gabarito, no visual das provas em LaTeX do IFTO Gurupi:
// cabeçalho em tabela, instruções, cartão-resposta, questões em 2 colunas, alternativas A–E.
import { sanitizar } from './esquema.js';
import { desenharFormulas } from './formula.js';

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
export const fmtPts = v => (+v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const rotPts = v => `${fmtPts(v)} ${+v === 1 ? 'ponto' : 'pontos'}`;

export const INSTRUCOES_PADRAO = 'Responda no cartão, com caneta azul ou preta, pintando toda a bolinha de uma só alternativa por questão. Questão com duas marcas ou rasurada será anulada. Não rabisque os quadrados pretos.';

// itens: [{ q: questão (objeto completo), pts }] na ordem escolhida; objetivas vêm primeiro na folha
export function ordenarItens(itens) {
  return [...itens.filter(i => i.q.tipo === 'objetiva'), ...itens.filter(i => i.q.tipo !== 'objetiva')];
}

let cacheCartao = {};
function imagemCartao(n) {
  if (typeof paintCard !== 'function' || n < 1 || n > 40) return null;
  if (!cacheCartao[n]) {
    const c = document.createElement('canvas');
    paintCard(c, n, 300 / 25.4); // 300 dpi
    cacheCartao[n] = c.toDataURL('image/png');
  }
  return cacheCartao[n];
}

// curso digitado pelo professor ou, vazio, uma linha para o aluno escrever
const campoCurso = c => c.curso ? ` <span class="curso">${esc(c.curso)}</span>` : '<span class="preencher"></span>';

function cabecalho(c, titulo, gabarito, comCartao, versao) {
  const linha = (a, b) => `<tr><td>${a}</td><td>${b}</td></tr>`;
  const inst = [c.instituicao, c.campus && `Campus ${c.campus}`].filter(Boolean).map(esc).join(' — ');
  // cada item inteiro; com letra grande a linha quebra depois de uma barra, nunca no meio de "1º Ano"
  const curso = [c.disciplina, c.serie, c.etapa].filter(Boolean).map(x => `<span class="nw">${esc(x)}</span>`).join('&nbsp;| ');
  const data = c.data ? new Date(c.data + 'T12:00').toLocaleDateString('pt-BR') : '&nbsp;&nbsp;&nbsp;/&nbsp;&nbsp;&nbsp;/&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;';
  return `<table class="cab">
    ${linha(`<b>${inst || '&nbsp;'}</b>`, `<b>${c.professor ? 'Prof. ' + esc(c.professor) : '&nbsp;'}</b>`)}
    ${linha(`<div class="linha-curso"><span>${curso ? curso + '&nbsp;| ' : ''}<b class="nw">Curso:</b></span>${campoCurso(c)}</div>`, `<b>Valor:</b> ${c.valor ? rotPts(c.valor) : '&nbsp;'}&nbsp;| <b class="nw">Nota:</b>`)}
    ${linha(`<b>${esc(titulo || 'Avaliação')}${gabarito ? ' — GABARITO' : ''}</b>${versao ? ` <span class="tipo">Tipo ${versao}</span>` : ''}`, `<b>Data:</b> ${data}`)}
    ${!comCartao ? `<tr class="nome"><td colspan="2"><b>Nome:</b></td></tr>` : ''}
  </table>`;
}

function questaoHtml(item, n, gabarito) {
  const q = item.q;
  const pts = item.pts ? ` <span class="pts">(${rotPts(item.pts)})</span>` : '';
  let h = `<section class="questao ${q.tipo}"><div class="enunciado"><span class="num">${n}.</span>${pts}${limpo(q.enunciado)}</div>`;
  if (q.tipo === 'objetiva') {
    if ((q.alternativas || []).every(semConteudo)) return h + '</section>'; // todas vazias = alternativas na imagem
    h += '<ol class="alts">' + LETRAS.map((L, i) => {
      const alt = q.alternativas?.[i];
      if (!alt && i >= 4 && !q.alternativas?.[4]) return '';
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
  return h + '</section>';
}

// prova: { titulo, cabecalho, letra: 'normal'|'grande'|'ampliada' }; tamanho: letra em pt no lugar da padrão
export function folhaProva(prova, itens, { gabarito = false, versao = '', tamanho = 0, compacta = false } = {}) {
  const c = prova.cabecalho || {};
  const ord = ordenarItens(itens);
  const obj = ord.filter(i => i.q.tipo === 'objetiva');
  const disc = ord.filter(i => i.q.tipo !== 'objetiva');
  const folha = document.createElement('article');
  folha.className = `folha letra-${prova.letra || 'normal'}`; folha.lang = 'pt-BR';
  if (compacta) folha.classList.add('compacta'); // espaços menores (paginas.js, para caber em menos folhas)
  if (tamanho) folha.style.setProperty('--t', tamanho + 'pt'); // letra diminuída para caber em menos folhas (paginas.js)
  const img = !gabarito && obj.length ? imagemCartao(obj.length) : null;
  let h = cabecalho(c, prova.titulo, gabarito, !!img, versao);
  if (gabarito) {
    h += '<h3 class="sub">Respostas das objetivas</h3><table class="grade-gab"><tr>' +
      obj.map((it, i) => `<td><b>${i + 1}</b> ${esc(it.q.correta || '—')}</td>`).join('') + '</tr></table>';
  } else {
    if (c.instrucoes !== '') h += `<p class="instrucoes"><b>Instruções:</b> ${esc(c.instrucoes || INSTRUCOES_PADRAO)}</p>`;
  }
  // cartão-resposta: no início (padrão), no fim ou sozinho numa folha separada (para destacar)
  const pos = gabarito || !img ? '' : prova.cartao || 'inicio';
  const cartao = img ? `<div class="cartao"><img src="${img}" alt="Cartão-resposta com ${obj.length} questões" style="width:${(CARD.W + 14).toFixed(1)}mm"></div>` : '';
  if (pos === 'inicio') h += cartao;
  if (obj.length) h += `<div class="colunas">${obj.map((it, i) => questaoHtml(it, i + 1, gabarito)).join('')}</div>`;
  if (disc.length) {
    h += `<h3 class="sub">Questões discursivas</h3><div class="discursivas">${disc.map((it, i) => questaoHtml(it, obj.length + i + 1, gabarito)).join('')}</div>`;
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
