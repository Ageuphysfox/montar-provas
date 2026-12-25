// Montar Provas: telas e eventos.
import * as nuvem from './nuvem.js';
import { VERSAO } from './config.js';
import { sanitizar, textoPuro } from './esquema.js';
import { desenharFormulas } from './formula.js';
import { criarEditor, comprimirImagensDoHtml } from './editor.js';
import { lerDocx } from './docx.js';
import { separar, textoParaBlocos } from './separar.js';
import { sortear, distribuirPontos } from './sorteio.js';
import { paraCorretor, enviarAoCorretor, arquivoCorretor, linkCorretor } from './corretor.js';
import { folhaProva, ordenarItens, fmtPts, INSTRUCOES_PADRAO, ehVf, linhasCartao, nAlternativas } from './prova.js';
import { baixarPdf } from './pdf.js';
import { paginarProva, PAGINA, LETRA_AJUSTE } from './paginas.js';
import { gerarVersoes } from './versoes.js';

const $ = id => document.getElementById(id);
const LETRAS = ['A', 'B', 'C', 'D', 'E'];
const NOME_NIVEL = { F: 'Fácil', M: 'Médio', D: 'Difícil' };
const DISCIPLINAS = ['Física', 'Matemática', 'Química', 'Biologia', 'Língua Portuguesa', 'Literatura', 'Inglês', 'Espanhol', 'História', 'Geografia', 'Filosofia', 'Sociologia', 'Arte', 'Educação Física', 'Informática'];
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unicos = lista => [...new Set(lista.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

let eu = null;
let minhas = [];
const porId = () => new Map(minhas.map(q => [q.id, q]));
let campus = [];
let provaAtual = novaProva();
let provasSalvas = [];

/* ---------- utilidades de tela ---------- */
let tempoToast;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(tempoToast);
  tempoToast = setTimeout(() => { t.hidden = true; }, 4200);
}
function confirmar(texto, sim = 'Confirmar') {
  const d = $('dlg-confirmar');
  $('conf-texto').textContent = texto;
  d.querySelector('[data-sim]').textContent = sim;
  d.showModal();
  return new Promise(ok => {
    const fim = v => { d.close(); ok(v); };
    d.querySelector('[data-sim]').onclick = () => fim(true);
    d.querySelector('[data-nao]').onclick = () => fim(false);
    d.oncancel = e => { e.preventDefault(); fim(false); };
  });
}
const tentar = fn => async (...a) => { try { return await fn(...a); } catch (e) { console.error(e); toast(e.message || 'Algo deu errado. Tente de novo.'); } };
function preencherSelect(sel, opcoes, primeira) {
  const atual = sel.value;
  sel.innerHTML = `<option value="">${esc(primeira)}</option>` + opcoes.map(o => `<option>${esc(o)}</option>`).join('');
  if (opcoes.includes(atual)) sel.value = atual;
}
document.addEventListener('click', e => {
  const f = e.target.closest('[data-fechar]');
  if (f) f.closest('dialog').close();
});

/* ---------- entrada ---------- */
$('bt-entrar').onclick = tentar(async () => {
  try { await nuvem.entrar(); }
  catch (e) {
    if (/popup-closed|cancelled-popup/.test(e.code || '')) return;
    if (/popup-blocked/.test(e.code || '')) throw new Error('O navegador bloqueou a janela de login. Permita pop-ups para este site.');
    throw e;
  }
});
$('bt-sair').onclick = () => nuvem.sair();
$('versao-site').textContent = 'versão ' + VERSAO;
if (nuvem.local) window.__teste = { entrar: nuvem.entrarTeste };

if (!nuvem.configurado) $('tela-config').hidden = false;
nuvem.aoMudarUsuario(tentar(async (u, erro) => {
  // saiu ou trocou de conta (inclusive em outra aba): recarrega, para nada do professor anterior ficar na memória
  if (eu && u?.uid !== eu.uid) { location.reload(); return; }
  eu = u;
  $('tela-entrada').hidden = !!u;
  $('app').hidden = !u;
  if (erro) { $('nota-entrada').textContent = erro; $('nota-entrada').classList.add('erro'); }
  if (!u) return;
  $('nome-usuario').textContent = u.nome;
  $('email-usuario').textContent = u.email;
  mostrarAvatar(u);
  await carregarPerfil();
  await recarregarQuestoes();
  restaurarRascunho();
}));

// a inicial do nome numa bolinha marcada; com foto na conta Google, a foto
function mostrarAvatar(u) {
  for (const a of document.querySelectorAll('.avatar')) {
    const img = a.querySelector('img'), letra = a.querySelector('span');
    letra.textContent = (u.nome || u.email || '?').trim().charAt(0).toUpperCase();
    if (!u.foto) continue;
    img.onerror = () => { img.hidden = true; letra.hidden = false; };
    img.src = u.foto; img.hidden = false; letra.hidden = true;
  }
  $('bt-conta').setAttribute('aria-label', `Sua conta: ${u.email}`);
}
// no celular, o avatar abre o menu da conta (nome, e-mail e Sair)
function menuConta(abrir) {
  $('usuario').classList.toggle('aberto', abrir);
  $('bt-conta').setAttribute('aria-expanded', abrir);
}
$('bt-conta').onclick = () => menuConta(!$('usuario').classList.contains('aberto'));
document.addEventListener('click', e => { if (!e.target.closest('#usuario')) menuConta(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') menuConta(false); });

/* ---------- abas ---------- */
function mostrarAba(nome) {
  // os bancos (vestibulares e público) dividem uma aba só
  for (const b of document.querySelectorAll('.abas [data-aba]')) b.setAttribute('aria-selected', b.dataset.aba === (nome === 'campus' ? 'enem' : nome));
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== 'v-' + nome;
  if (nome === 'montar') atualizarPrevia(true);
  if (nome === 'provas') carregarProvas();
  if (nome === 'campus') prepararCampus();
  if (nome === 'enem') prepararEnem();
  scrollTo({ top: 0 });
}
document.querySelector('.abas').onclick = e => { const b = e.target.closest('[data-aba]'); if (b) mostrarAba(b.dataset.aba); };
document.addEventListener('click', e => { const b = e.target.closest('[data-ir]'); if (b) mostrarAba(b.dataset.ir); });

/* ---------- cartão (tira) de questão ---------- */
// nível na bolinha cheia (F, M, D); sem nível, uma bolinha tracejada vazia
const bolinhaNivel = nivel => nivel
  ? `<span class="bolinha cheia ${esc(nivel)}" title="${NOME_NIVEL[nivel] || esc(nivel)}">${esc(nivel)}</span>`
  : '<span class="bolinha sem-nivel" title="Sem nível"></span>';
// folha em branco com bolinhas, nos estados vazios
const ILUSTRA = '<svg class="ilustra" aria-hidden="true"><use href="#ilustra-folha"/></svg>';
function tira(q, botoes = [], extras = {}) {
  const el = document.createElement('article');
  el.className = 'tira' + (extras.naProva ? ' na-prova' : '');
  const etiquetas = [q.disciplina, q.serie, q.conteudo].filter(Boolean).map(t => `<span class="etiqueta">${esc(t)}</span>`).join('');
  const altsVazias = q.tipo === 'objetiva' && !q.vf && (q.alternativas || []).every(x => !textoPuro(x || '').trim() && !/<img|class="f"/.test(x || ''));
  const alts = q.vf ? `<ol class="alts-q vf">${(q.afirmativas || []).map((a, i) => `<li><span class="bolinha">${esc((q.correta || '')[i] || '?')}</span><div>${sanitizar(a)}</div></li>`).join('')}</ol>`
    : altsVazias ? `<p class="ajuda" style="margin-top:.4rem">Alternativas na imagem (só a letra certa vai para o cartão).</p>`
    : q.tipo === 'objetiva'
    ? `<ol class="alts-q${(q.alternativas || []).every(x => textoPuro(x).length <= 28 && !/<img|class="f"/.test(x)) ? ' curtas' : ''}">${LETRAS.slice(0, nAlternativas(q.alternativas)).map((L, i) => `<li class="${q.correta === L ? 'certa' : ''}"><span class="bolinha">${L}</span><div>${sanitizar(q.alternativas?.[i] || '<i>(vazia)</i>')}</div></li>`).join('')}</ol>`
    : `<p class="ajuda" style="margin-top:.4rem">Discursiva, ${q.espaco === 'quadro' ? `quadro em branco da altura de ${q.linhas || 6} linhas` : `${q.linhas || 6} linhas para resposta`}.</p>`;
  el.innerHTML = `
    <div class="lado">${bolinhaNivel(q.nivel)}</div>
    <div class="corpo">
      <div class="meta">${extras.naProva ? '<span class="etiqueta selo">Na prova</span>' : ''}${etiquetas}
        ${extras.autor ? `<span>por ${esc(q.autor || 'colega')}</span>` : ''}
        ${q.compartilhada && !extras.autor ? '<span class="etiqueta campus">No banco público</span>' : ''}
        ${q.criado && !extras.autor ? `<span class="quando">salva em ${new Date(q.criado).toLocaleDateString('pt-BR')} às ${new Date(q.criado).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} por ${esc(q.autor || '?')}</span>` : ''}
        ${q.tipo === 'objetiva' && !q.correta ? '<span class="etiqueta alerta">Sem resposta marcada</span>' : ''}
        ${(q.avisos || []).map(a => `<span class="etiqueta alerta">${esc(a)}</span>`).join('')}
      </div>
      <div class="texto-q">${sanitizar(q.enunciado) || '<i>(sem enunciado)</i>'}</div>
      ${alts}
      <div class="acoes"></div>
    </div>`;
  const acoes = el.querySelector('.acoes');
  for (const b of botoes) {
    const bt = document.createElement('button');
    bt.className = 'bt pequeno ' + (b.classe || '');
    bt.textContent = b.texto;
    bt.onclick = tentar(b.acao);
    acoes.append(bt);
  }
  desenharFormulas(el);
  return el;
}

/* ---------- minhas questões ---------- */
async function recarregarQuestoes() {
  $('lista-questoes').innerHTML = '<p class="carregando">Carregando suas questões…</p>';
  minhas = await nuvem.minhasQuestoes();
  for (const q of minhas) q._texto = textoPuro(q.enunciado + ' ' + (q.alternativas || []).join(' ') + ' ' + q.conteudo).toLowerCase();
  atualizarListasAuxiliares();
  mostrarQuestoes();
  atualizarItens();
}

function atualizarListasAuxiliares() {
  const disc = unicos([...DISCIPLINAS, ...minhas.map(q => q.disciplina)]);
  $('dl-disciplinas').innerHTML = disc.map(d => `<option value="${esc(d)}">`).join('');
  $('dl-series').innerHTML = unicos(['1º Ano', '2º Ano', '3º Ano', ...minhas.map(q => q.serie)]).map(d => `<option value="${esc(d)}">`).join('');
  $('dl-conteudos').innerHTML = unicos(minhas.map(q => q.conteudo)).map(d => `<option value="${esc(d)}">`).join('');
  preencherSelect($('f-disciplina'), unicos(minhas.map(q => q.disciplina)), 'Todas as disciplinas');
  preencherSelect($('f-serie'), unicos(minhas.map(q => q.serie)), 'Todas as séries');
  preencherSelect($('f-conteudo'), unicos(minhas.map(q => q.conteudo)), 'Todos os conteúdos');
  preencherSelect($('s-disciplina'), unicos(minhas.map(q => q.disciplina)), 'Todas');
  preencherSelect($('s-conteudo'), unicos(minhas.map(q => q.conteudo)), 'Todos');
}

function filtrar(lista, { busca = '', disciplina = '', serie = '', conteudo = '', nivel = '' }) {
  const b = busca.trim().toLowerCase();
  return lista.filter(q => (!disciplina || q.disciplina === disciplina) && (!serie || q.serie === serie)
    && (!conteudo || q.conteudo === conteudo) && (!nivel || q.nivel === nivel) && (!b || (q._texto || '').includes(b)));
}

function mostrarQuestoes() {
  const alvo = $('lista-questoes');
  const naProva = new Set(provaAtual.itens.map(i => i.q));
  const vis = filtrar(minhas, { busca: $('f-busca').value, disciplina: $('f-disciplina').value, serie: $('f-serie').value, conteudo: $('f-conteudo').value, nivel: $('f-nivel').value });
  const n = minhas.length;
  $('resumo-questoes').textContent = n ? `${n} ${n === 1 ? 'questão guardada' : 'questões guardadas'}${vis.length !== n ? `, ${vis.length} com esses filtros` : ''}.` : '';
  if (!n) {
    alvo.innerHTML = `<div class="vazio">${ILUSTRA}<h3>Seu banco de questões está vazio</h3><p>Traga as questões de uma lista do Word, cole um texto, escreva a primeira ou copie do banco de questões.</p>
      <div class="acoes"><button class="bt" data-importar="word">Importar do Word</button><button class="bt principal" data-nova>Escrever uma questão</button><button class="bt leve" data-ir="enem">Ver o banco de questões</button></div></div>`;
    return;
  }
  if (!vis.length) { alvo.innerHTML = '<div class="vazio"><h3>Nenhuma questão com esses filtros</h3><p>Mude a busca ou os filtros acima.</p></div>'; return; }
  alvo.replaceChildren(...vis.map(q => tira(q, [
    naProva.has(q.id) ? { texto: 'Tirar da prova', acao: () => tirarDaProva(q.id) } : { texto: 'Pôr na prova', classe: 'principal', acao: () => porNaProva([q]) },
    { texto: 'Editar', acao: () => editarQuestao(q) },
    { texto: 'Duplicar', classe: 'leve', acao: async () => { await nuvem.salvarQuestao({ ...q, id: null, criado: null, compartilhada: false }); await recarregarQuestoes(); toast('Questão duplicada.'); } },
    { texto: q.compartilhada ? 'Tirar do banco público' : 'Tornar pública', classe: 'leve', acao: async () => { await nuvem.salvarQuestao({ ...q, compartilhada: !q.compartilhada }); await recarregarQuestoes(); toast(q.compartilhada ? 'A questão saiu do banco público.' : 'Questão agora está no banco público.'); } },
  ], { naProva: naProva.has(q.id) })));
}
['f-busca', 'f-disciplina', 'f-serie', 'f-conteudo', 'f-nivel'].forEach(id => $(id).addEventListener('input', mostrarQuestoes));
$('bt-nova').onclick = () => editarQuestao(null);
document.addEventListener('click', e => { if (e.target.closest('[data-nova]')) editarQuestao(null); });

/* ---------- janela da questão ---------- */
const dq = $('dlg-questao');
const edEnunciado = criarEditor($('q-enunciado'), { rotulo: 'Enunciado' });
const edAlts = LETRAS.map(L => {
  const linha = document.createElement('div');
  linha.className = 'alt-linha com-tirar';
  linha.innerHTML = `<button type="button" class="marcar" data-letra="${L}" aria-pressed="false" title="Marcar ${L} como certa"><span class="bolinha">${L}</span></button><div></div><button type="button" class="tirar" title="Tirar a alternativa ${L}" aria-label="Tirar a alternativa ${L}">×</button>`;
  $('q-alts').append(linha);
  return criarEditor(linha.children[1], { rotulo: 'Alternativa ' + L, compacto: true });
});
// quantas alternativas aparecem (2 a 5): as outras linhas ficam escondidas e vazias
let nAlts = 5;
function mostrarAlts(n = nAlts) {
  nAlts = Math.min(5, Math.max(2, n));
  [...$('q-alts').children].forEach((l, i) => { l.hidden = i >= nAlts; l.querySelector('.tirar').hidden = nAlts <= 2; });
  $('q-mais-alt').hidden = nAlts >= 5;
}
// tirar a alternativa i: as de baixo sobem (as letras seguem em sequência) e a marca da certa acompanha
function tirarAlt(i) {
  if (nAlts <= 2) return;
  for (let j = i; j < nAlts - 1; j++) edAlts[j].definirHtml(edAlts[j + 1].obterHtml());
  edAlts[nAlts - 1].definirHtml('');
  const c = LETRAS.indexOf(qCorreta);
  if (c === i) qCorreta = ''; else if (c > i) qCorreta = LETRAS[c - 1];
  marcarGrupo('#q-alts .marcar', 'letra', qCorreta);
  mostrarAlts(nAlts - 1);
}
$('q-alts').addEventListener('click', e => { const b = e.target.closest('.tirar'); if (b) tirarAlt([...$('q-alts').children].indexOf(b.closest('.alt-linha'))); });
$('q-mais-alt').onclick = () => mostrarAlts(nAlts + 1);
const edEsperada = criarEditor($('q-esperada'), { rotulo: 'Resposta esperada', compacto: true });
let qTipo = 'objetiva', qCorreta = '', qNivel = '', qEspaco = 'linhas';
const marcarGrupo = (sel, atr, valor) => document.querySelectorAll(sel).forEach(b => b.setAttribute('aria-pressed', b.dataset[atr] === valor));
function definirTipo(t) {
  qTipo = t; marcarGrupo('#q-tipo [data-tipo]', 'tipo', t);
  $('q-bloco-alts').hidden = t !== 'objetiva'; $('q-bloco-vf').hidden = t !== 'vf'; $('q-bloco-disc').hidden = t !== 'discursiva';
  if (t === 'vf' && !edAfirm.length) for (let i = 0; i < 4; i++) novaAfirmativa();
}
// verdadeiro ou falso: uma linha por afirmativa, com V/F e o editor do texto
const MAX_AFIRM = 10;
let edAfirm = []; // [{ linha, ed }]
function novaAfirmativa(html = '', resp = '') {
  if (edAfirm.length >= MAX_AFIRM) { toast(`No máximo ${MAX_AFIRM} afirmativas por questão.`); return; }
  const linha = document.createElement('div');
  linha.className = 'alt-linha afirm';
  linha.dataset.resp = resp;
  linha.innerHTML = `<div class="segmentado mini">${['V', 'F'].map(r => `<button type="button" data-vf="${r}" aria-pressed="${resp === r}" title="${r === 'V' ? 'Verdadeira' : 'Falsa'}">${r}</button>`).join('')}</div><div></div><button type="button" class="tirar" title="Tirar esta afirmativa" aria-label="Tirar esta afirmativa">×</button>`;
  $('q-afirm').append(linha);
  const item = { linha, ed: criarEditor(linha.children[1], { rotulo: 'Afirmativa', compacto: true }) };
  item.ed.definirHtml(html);
  edAfirm.push(item);
  linha.firstElementChild.onclick = e => {
    const b = e.target.closest('[data-vf]'); if (!b) return;
    linha.dataset.resp = linha.dataset.resp === b.dataset.vf ? '' : b.dataset.vf;
    linha.querySelectorAll('[data-vf]').forEach(x => x.setAttribute('aria-pressed', x.dataset.vf === linha.dataset.resp));
  };
  linha.lastElementChild.onclick = () => { linha.remove(); edAfirm = edAfirm.filter(x => x !== item); };
}
function limparAfirmativas() { $('q-afirm').replaceChildren(); edAfirm = []; }
$('q-mais-afirm').onclick = () => novaAfirmativa();
$('q-tipo').onclick = e => { const b = e.target.closest('[data-tipo]'); if (b) definirTipo(b.dataset.tipo); };
$('q-alts').addEventListener('click', e => { const b = e.target.closest('.marcar'); if (b) { qCorreta = qCorreta === b.dataset.letra ? '' : b.dataset.letra; marcarGrupo('#q-alts .marcar', 'letra', qCorreta); } });
$('q-espaco').onclick = e => { const b = e.target.closest('[data-espaco]'); if (b) { qEspaco = b.dataset.espaco; marcarGrupo('#q-espaco [data-espaco]', 'espaco', qEspaco); } };
$('q-nivel').onclick = e => { const b = e.target.closest('[data-nivel]'); if (b) { qNivel = qNivel === b.dataset.nivel ? '' : b.dataset.nivel; marcarGrupo('#q-nivel [data-nivel]', 'nivel', qNivel); } };

// abre a janela; modo 'salvar' grava no banco, 'rascunho' só devolve a questão editada
function abrirQuestao(q, modo = 'salvar') {
  const novo = !q?.id && modo === 'salvar';
  $('dq-titulo').textContent = modo === 'rascunho' ? 'Conferir questão importada' : novo ? 'Nova questão' : 'Editar questão';
  $('q-salvar').textContent = modo === 'rascunho' ? 'Usar estas mudanças' : 'Salvar questão';
  $('q-apagar').hidden = novo || modo === 'rascunho';
  limparAfirmativas();
  if (q?.vf) (q.afirmativas || []).forEach((a, i) => novaAfirmativa(a, (q.correta || '')[i] || ''));
  definirTipo(q?.vf ? 'vf' : q?.tipo || 'objetiva');
  edEnunciado.definirHtml(q?.enunciado || '');
  edAlts.forEach((ed, i) => ed.definirHtml(q?.alternativas?.[i] || ''));
  // questão com alternativas escritas mostra só as que tem (2 a 5); nova, vazia ou com as alternativas na imagem começa com 5
  mostrarAlts(q && !q.vf && q.tipo === 'objetiva' && (q.alternativas || []).some(a => textoPuro(a || '').trim() || /<img|class="f"/.test(a || '')) ? nAlternativas(q.alternativas) : 5);
  edEsperada.definirHtml(q?.esperada || '');
  qCorreta = q?.vf ? '' : q?.correta || ''; marcarGrupo('#q-alts .marcar', 'letra', qCorreta);
  qNivel = q?.nivel || ''; marcarGrupo('#q-nivel [data-nivel]', 'nivel', qNivel);
  $('q-linhas').value = q?.linhas || 6;
  qEspaco = q?.espaco === 'quadro' ? 'quadro' : 'linhas'; marcarGrupo('#q-espaco [data-espaco]', 'espaco', qEspaco);
  const ult = minhas[0] || {};
  $('q-disciplina').value = q?.disciplina ?? ult.disciplina ?? '';
  $('q-serie').value = q?.serie ?? ult.serie ?? '';
  $('q-conteudo').value = q?.conteudo ?? ult.conteudo ?? '';
  $('q-compartilhada').checked = !!q?.compartilhada;
  $('q-aviso').hidden = true;
  dq.showModal();
  setTimeout(() => edEnunciado.foco(), 50);
  return new Promise(ok => {
    $('form-questao').onsubmit = tentar(async e => {
      e.preventDefault();
      // verdadeiro ou falso é guardada como objetiva (vai para o cartão) com vf = true
      const vf = qTipo === 'vf', disc = qTipo === 'discursiva';
      const afirm = vf ? edAfirm.map(x => ({ html: x.ed.obterHtml(), resp: x.linha.dataset.resp })).filter(a => textoPuro(a.html) || /<img/.test(a.html)) : [];
      const r = {
        ...(q || {}), tipo: disc ? 'discursiva' : 'objetiva', enunciado: edEnunciado.obterHtml(),
        alternativas: qTipo === 'objetiva' ? edAlts.map(ed => ed.obterHtml()) : ['', '', '', '', ''],
        vf, afirmativas: afirm.map(a => a.html),
        correta: qTipo === 'objetiva' ? qCorreta : vf ? afirm.map(a => a.resp || '?').join('') : '', linhas: disc ? Math.max(1, +$('q-linhas').value || 6) : 0,
        esperada: disc ? edEsperada.obterHtml() : '', espaco: disc ? qEspaco : '', nivel: qNivel,
        disciplina: $('q-disciplina').value.trim(), serie: $('q-serie').value.trim(), conteudo: $('q-conteudo').value.trim(),
        compartilhada: $('q-compartilhada').checked, avisos: [],
      };
      const falta = !textoPuro(r.enunciado) && !/<img/.test(r.enunciado) ? 'Escreva o enunciado.'
        : !r.disciplina ? 'Informe a disciplina.' : qTipo === 'objetiva' && !r.correta ? 'Toque na bolinha da alternativa certa.'
        : vf && afirm.length < 2 ? 'Escreva pelo menos duas afirmativas.' : vf && r.correta.includes('?') ? 'Toque em V ou F em todas as afirmativas.' : '';
      if (falta) { $('q-aviso').textContent = falta; $('q-aviso').hidden = false; $('q-aviso').style.color = 'var(--erro)'; return; }
      if (modo === 'salvar') { r.id = await nuvem.salvarQuestao(r); toast('Questão salva.'); }
      dq.close('ok');
      ok(r);
    });
    $('q-apagar').onclick = tentar(async () => {
      if (!await confirmar('Apagar esta questão? Ela sai das suas questões e do banco público.', 'Apagar')) return;
      await nuvem.apagarQuestao(q.id);
      dq.close('apagada');
      toast('Questão apagada.');
      ok({ apagada: true });
    });
    dq.onclose = () => { if (dq.returnValue !== 'ok' && dq.returnValue !== 'apagada') ok(null); dq.returnValue = ''; };
  });
}
async function editarQuestao(q) {
  const r = await abrirQuestao(q, 'salvar');
  if (r) await recarregarQuestoes();
}

/* ---------- importar (Word ou texto colado) ---------- */
const di = $('dlg-importar');
let impModo = 'word', importadas = [], impPublicas = false;
function abrirImportar(modo) {
  impModo = modo;
  marcarGrupo('#imp-modo [data-modo]', 'modo', modo);
  $('imp-word').hidden = modo !== 'word'; $('imp-colar').hidden = modo !== 'colar';
  $('imp-passo1').hidden = false; $('imp-passo2').hidden = true;
  $('di-titulo').textContent = 'Importar questões';
  // no Word, escolher o arquivo já lê as questões: o botão do rodapé só serve para o texto colado
  $('imp-ler').hidden = modo === 'word'; $('imp-salvar').hidden = true; $('imp-voltar').hidden = true;
  const ult = minhas[0] || {};
  for (const k of ['disciplina', 'serie', 'conteudo']) if (!$('imp-' + k).value) $('imp-' + k).value = ult[k] || '';
  if (!di.open) di.showModal();
}
document.addEventListener('click', e => { const b = e.target.closest('[data-importar]'); if (b) abrirImportar(b.dataset.importar); });
$('imp-modo').onclick = e => { const b = e.target.closest('[data-modo]'); if (b) abrirImportar(b.dataset.modo); };
const zona = $('zona');
zona.addEventListener('dragover', e => { e.preventDefault(); zona.classList.add('sobre'); });
zona.addEventListener('dragleave', () => zona.classList.remove('sobre'));
zona.addEventListener('drop', e => { e.preventDefault(); zona.classList.remove('sobre'); const f = e.dataTransfer.files[0]; if (f) { arquivoEscolhido = f; lerImportacao(); } });
let arquivoEscolhido = null;
$('imp-arquivo').onchange = () => { arquivoEscolhido = $('imp-arquivo').files[0]; $('imp-arquivo').value = ''; if (arquivoEscolhido) lerImportacao(); };
$('imp-ler').onclick = () => { if (impModo === 'word' && !arquivoEscolhido) { $('imp-arquivo').click(); return; } lerImportacao(); };

// enquanto lê: o botão (texto colado) e a área do arquivo (Word) mostram que está trabalhando
function lendo(sim) {
  $('imp-ler').disabled = sim; $('imp-ler').textContent = sim ? 'Lendo…' : 'Ler questões';
  zona.classList.toggle('lendo', sim);
  $('zona-titulo').textContent = sim && arquivoEscolhido ? `Lendo ${arquivoEscolhido.name}…` : 'Escolha o arquivo do Word';
}
const lerImportacao = tentar(async () => {
  let blocos, avisos = [];
  lendo(true);
  try {
    if (impModo === 'word') {
      if (!/\.docx$/i.test(arquivoEscolhido.name)) throw new Error('Escolha um arquivo .docx (Word). Arquivos .doc antigos: abra no Word e salve como .docx.');
      ({ blocos, avisos } = await lerDocx(await arquivoEscolhido.arrayBuffer(), window.JSZip));
    } else {
      const t = $('imp-texto').value;
      if (!t.trim()) throw new Error('Cole as questões na caixa de texto.');
      blocos = textoParaBlocos(t);
    }
    const r = separar(blocos);
    avisos = [...avisos, ...r.avisos];
    const base = { disciplina: $('imp-disciplina').value.trim(), serie: $('imp-serie').value.trim(), conteudo: $('imp-conteudo').value.trim() };
    importadas = [];
    impPublicas = false;
    for (const q of r.questoes) {
      q.enunciado = await comprimirImagensDoHtml(q.enunciado);
      q.alternativas = await Promise.all(q.alternativas.map(comprimirImagensDoHtml));
      if (q.afirmativas) q.afirmativas = await Promise.all(q.afirmativas.map(comprimirImagensDoHtml));
      if (q.esperada) q.esperada = await comprimirImagensDoHtml(q.esperada);
      importadas.push({ ...base, ...q, linhas: q.tipo === 'discursiva' ? 6 : 0, esperada: q.esperada || '', compartilhada: false });
    }
    mostrarConferencia(avisos);
  } finally { arquivoEscolhido = null; lendo(false); }
});

// pedido para a IA (texto em modelos/pedido_ia.txt e modelos/estilos_ia.json, os mesmos do Word)
$('ia-copiar').onclick = tentar(async () => {
  const [texto, estilos] = await Promise.all([
    fetch('modelos/pedido_ia.txt').then(r => r.text()), fetch('modelos/estilos_ia.json').then(r => r.json())]);
  const n = id => Math.max(0, Math.min(30, parseInt($(id).value, 10) || 0));
  const me = n('ia-me'), vf = n('ia-vf'), di = n('ia-di');
  if (me + vf + di === 0) throw new Error('Escolha quantas questões de cada tipo.');
  const qt = (k, um, varios) => k ? `${k} ${k === 1 ? um : varios}` : '';
  const tipos = [qt(me, 'de múltipla escolha', 'de múltipla escolha'), qt(vf, 'de verdadeiro ou falso', 'de verdadeiro ou falso'), qt(di, 'discursiva', 'discursivas')].filter(Boolean);
  const niveis = { misto: 'misture fáceis, médias e difíceis (cerca de 30% fáceis, 50% médias e 20% difíceis), em cada tipo.',
    F: 'todas fáceis.', M: 'todas de nível médio.', D: 'todas difíceis.' }[$('ia-nivel').value];
  const v = id => $(id).value.trim();
  if (!v('imp-conteudo')) { $('imp-conteudo').focus(); throw new Error('Escreva o assunto em Conteúdo (acima).'); }
  const campos = { DISCIPLINA: v('imp-disciplina') || 'Física', SERIE: v('imp-serie') || '1º ano', ASSUNTO: v('imp-conteudo'),
    N: me + vf + di, TIPOS: tipos.length > 1 ? tipos.slice(0, -1).join(', ') + ' e ' + tipos.at(-1) : tipos[0], NIVEIS: niveis,
    ESTILO: estilos[$('ia-estilo').value][1] };
  const pedido = texto.replace(/\{(\w+)\}/g, (x, k) => (k in campos ? campos[k] : x));
  await navigator.clipboard.writeText(pedido);
  toast('Pedido copiado. Cole no ChatGPT, Gemini ou Claude.');
});

const naImagem = q => (q.avisos || []).some(a => /alternativas estão na imagem/.test(a));
function mostrarConferencia(avisos) {
  const alvo = $('imp-passo2');
  $('imp-passo1').hidden = true; alvo.hidden = false;
  $('imp-ler').hidden = true; $('imp-voltar').hidden = false; $('imp-salvar').hidden = !importadas.length;
  $('imp-salvar').textContent = `Salvar ${importadas.length} ${importadas.length === 1 ? 'questão' : 'questões'}`;
  $('di-titulo').textContent = importadas.length > 1 ? `Confira as ${importadas.length} questões` : importadas.length ? 'Confira a questão' : 'Nenhuma questão encontrada';
  alvo.innerHTML = (avisos.length ? `<div class="avisos"><b>Atenção</b><ul>${avisos.map(a => `<li>${esc(a)}</li>`).join('')}</ul></div>` : '')
    + (importadas.length ? '<p class="ajuda">Confira o nível e a resposta de cada uma. Em <b>Editar</b> dá para corrigir o texto, as fórmulas e as imagens.</p>' : '')
    + (importadas.length ? `<label class="publicar"><input type="checkbox" id="imp-publicas" ${impPublicas ? 'checked' : ''}><span>Tornar públicas estas questões<small>Outros professores do IFTO poderão ver e copiar. Dá para tirar depois, uma por uma.</small></span></label>` : '');
  if (importadas.length) $('imp-publicas').onchange = e => { impPublicas = e.target.checked; };
  importadas.forEach((q, i) => {
    const t = tira(q, [
      { texto: 'Editar', acao: async () => { const r = await abrirQuestao(q, 'rascunho'); if (r) { importadas[i] = r; mostrarConferencia(avisos); } } },
      { texto: 'Não importar', classe: 'leve perigo', acao: () => { importadas.splice(i, 1); mostrarConferencia(avisos); } },
    ]);
    const aj = document.createElement('div');
    aj.className = 'linha-ajuste';
    aj.innerHTML = `<div class="escolha-bolinhas">${['F', 'M', 'D'].map(n => `<button type="button" data-nivel="${n}" aria-pressed="${q.nivel === n}"><span class="bolinha ${n}">${n}</span>${NOME_NIVEL[n]}</button>`).join('')}</div>
      ${q.vf ? `<span class="etiqueta">Verdadeiro ou falso: ${esc(q.correta || '?')}</span>` : q.tipo === 'objetiva' || naImagem(q) ? `<label class="campo" style="display:flex;align-items:center;gap:.5rem"><span>Resposta</span><select>${['', ...LETRAS].map(L => `<option ${q.correta === L ? 'selected' : ''} value="${L}">${L || '—'}</option>`).join('')}</select></label>` : '<span class="etiqueta">Discursiva</span>'}`;
    aj.querySelector('.escolha-bolinhas').onclick = e => { const b = e.target.closest('[data-nivel]'); if (!b) return; q.nivel = q.nivel === b.dataset.nivel ? '' : b.dataset.nivel; aj.querySelectorAll('[data-nivel]').forEach(x => x.setAttribute('aria-pressed', x.dataset.nivel === q.nivel)); t.querySelector('.lado').innerHTML = bolinhaNivel(q.nivel); };
    const sel = aj.querySelector('select');
    if (sel) sel.onchange = () => {
      q.correta = sel.value;
      if (q.tipo !== 'objetiva' && q.correta) { // a resposta é uma letra: as alternativas estão na imagem
        Object.assign(q, { tipo: 'objetiva', alternativas: ['', '', '', '', ''], linhas: 0, avisos: q.avisos.filter(a => !/alternativas estão na imagem/.test(a)) });
        mostrarConferencia(avisos);
      }
    };
    t.querySelector('.corpo').insertBefore(aj, t.querySelector('.corpo .acoes'));
    alvo.append(t);
  });
}
$('imp-voltar').onclick = () => abrirImportar(impModo);
$('imp-salvar').onclick = tentar(async () => {
  const b = $('imp-salvar');
  b.disabled = true;
  try {
    let n = 0;
    for (const q of importadas) {
      if (!q.disciplina) q.disciplina = $('imp-disciplina').value.trim() || 'Sem disciplina';
      delete q.avisos; delete q.numero;
      if (impPublicas) q.compartilhada = true;
      await nuvem.salvarQuestao(q);
      b.textContent = `Salvando ${++n} de ${importadas.length}…`;
    }
    di.close();
    toast(`${n} ${n === 1 ? 'questão salva' : 'questões salvas'} nas suas questões.`);
    await recarregarQuestoes();
    mostrarAba('questoes');
  } finally { b.disabled = false; }
});

/* ---------- banco público (questões que os professores tornaram públicas) ---------- */
function prepararCampus() {
  const sel = $('c-disciplina');
  if (!sel.options.length) {
    preencherSelect(sel, unicos([...DISCIPLINAS, ...minhas.map(q => q.disciplina)]), 'Escolha a disciplina');
    const preferida = minhas[0]?.disciplina;
    if (preferida) { sel.value = preferida; buscarCampus(); }
    else $('lista-campus').innerHTML = `<div class="vazio">${ILUSTRA}<h3>Escolha uma disciplina</h3><p>Aparecem as questões públicas dessa disciplina.</p></div>`;
  }
}
// Botões de uma questão de banco: a de outra pessoa (ou que vem com o site) entra como cópia nas do professor,
// reaproveitando a que já houver; a própria vai a original.
function botoesDeBanco(q, redesenhar) {
  const minha = !!q.dono && q.dono === eu.uid;
  const ja = () => minha ? porId().get(q.id) : minhas.find(m => m.copiaDe === q.id);
  const naProva = !!ja() && provaAtual.itens.some(i => i.q === ja().id);
  const pegar = async () => {
    if (ja()) return ja();
    const id = minha ? q.id : await nuvem.copiarQuestao({ ...q, avisos: undefined });
    await recarregarQuestoes();
    return porId().get(id);
  };
  const botoes = naProva ? [{ texto: 'Tirar da prova', acao: () => { tirarDaProva(ja().id); redesenhar(); } }] : [
    { texto: 'Pôr na prova', classe: 'principal', acao: async () => { porNaProva([await pegar()]); redesenhar(); } },
    ...(minha ? [] : [{ texto: 'Copiar para minhas questões', acao: async () => { await pegar(); redesenhar(); toast('Copiada para Minhas questões. Edite à vontade.'); } }]),
  ];
  return { botoes, naProva, copiada: !minha && !!ja() };
}
function tiraDeBanco(q, redesenhar, extras = {}, maisBotoes = []) {
  const { botoes, naProva, copiada } = botoesDeBanco(q, redesenhar);
  const t = tira(extras.autor && q.dono === eu.uid ? { ...q, autor: 'você' } : q, [...botoes, ...maisBotoes], { ...extras, naProva });
  if (copiada && !naProva) t.querySelector('.meta').insertAdjacentHTML('beforeend', '<span class="etiqueta campus">Já está nas suas questões</span>');
  return t;
}
let doSite = null; // questões que já vêm com o site e aparecem no banco público (banco/publico.json)
let campusMostrando = 20;
const buscarCampus = tentar(async () => {
  const d = $('c-disciplina').value;
  if (!d) return;
  $('lista-campus').innerHTML = '<p class="carregando">Procurando…</p>';
  doSite ||= await baixarJson('banco/publico.json', () => {});
  const dosProfessores = await nuvem.bancoCampus(d);
  if (d !== $('c-disciplina').value) return; // trocou de disciplina enquanto carregava
  campus = [...dosProfessores, ...doSite.filter(q => q.disciplina === d).map(q => ({ ...q, autor: 'IA' }))];
  for (const q of campus) q._texto = textoPuro(q.enunciado + ' ' + (q.alternativas || []).join(' ') + ' ' + q.conteudo).toLowerCase();
  preencherSelect($('c-assunto'), unicos(campus.map(q => q.conteudo)), 'Todos os assuntos');
  campusMostrando = 20;
  mostrarCampus();
});
function mostrarCampus() {
  const vis = filtrar(campus, { busca: $('c-busca').value, conteudo: $('c-assunto').value, nivel: $('c-nivel').value });
  const alvo = $('lista-campus');
  $('c-resumo').textContent = campus.length ? `${vis.length} ${vis.length === 1 ? 'questão' : 'questões'}${vis.length !== campus.length ? ` de ${campus.length}` : ''}.` : '';
  $('c-mais').hidden = vis.length <= campusMostrando;
  $('c-mais').textContent = `Mostrar mais (${vis.length - campusMostrando} restantes)`;
  if (!campus.length) { alvo.innerHTML = `<div class="vazio">${ILUSTRA}<h3>Ainda não há questões de ${esc($('c-disciplina').value)} no banco</h3><p>Torne as suas públicas: em Minhas questões, toque em <b>Tornar pública</b>.</p></div>`; return; }
  if (!vis.length) { alvo.innerHTML = '<div class="vazio"><h3>Nada com esses filtros</h3></div>'; return; }
  alvo.replaceChildren(...vis.slice(0, campusMostrando).map(q => {
    const retirar = eu.admin && q.dono && q.dono !== eu.uid ? [{ texto: 'Retirar do banco público', classe: 'leve perigo', acao: async () => { if (!await confirmar('Retirar esta questão do banco público? Ela continua com o autor.', 'Retirar')) return; await nuvem.retirarDoBanco(q.id); campus = campus.filter(x => x.id !== q.id); mostrarCampus(); toast('Questão retirada do banco.'); } }] : [];
    return tiraDeBanco(q, mostrarCampus, { autor: true }, retirar);
  }));
}
$('c-disciplina').addEventListener('change', buscarCampus);
['c-busca', 'c-assunto', 'c-nivel'].forEach(id => $(id).addEventListener('input', () => { campusMostrando = 20; mostrarCampus(); }));
$('c-mais').onclick = () => { campusMostrando += 20; mostrarCampus(); };

/* ---------- banco de questões de vestibulares (arquivos estáticos do próprio site) ---------- */
const FONTES = {
  ENEM: 'Provas do ENEM (INEP), obtidas pelo projeto aberto enem.dev.',
  padrao: 'Provas públicas divulgadas pela instituição que aplica o vestibular, com o gabarito oficial.',
};
const enem = { indice: null, vest: '', disc: '', lista: [], mostrando: 20, cache: {} };
async function baixarJson(url, aviso) {
  const r = await fetch(url, { cache: 'no-cache' }); // confere se há versão nova (o GitHub deixa 10 min no navegador)
  if (!r.ok) throw new Error('Não consegui carregar o banco de questões. Tente de novo.');
  const total = +r.headers.get('content-length') || 0, leitor = r.body.getReader(), partes = [];
  let n = 0;
  for (;;) {
    const { done, value } = await leitor.read(); if (done) break;
    partes.push(value); n += value.length;
    aviso(`Carregando… ${(n / 1048576).toFixed(1)} MB${total ? ' de ' + (total / 1048576).toFixed(1) : ''}`);
  }
  return JSON.parse(new TextDecoder().decode(await new Blob(partes).arrayBuffer()));
}
const prepararEnem = tentar(async () => {
  if (!enem.indice) {
    enem.indice = await baixarJson('banco/indice.json', () => {});
    enem.vest = enem.indice[0].nome;
    desenharVestibulares();
  }
  await abrirDisciplina();
});
function desenharVestibulares() {
  $('e-vest').innerHTML = enem.indice.map(v => `<option value="${esc(v.nome)}">${esc(v.nome)} ${esc(v.anos)} (${v.total})</option>`).join('');
  $('e-vest').value = enem.vest;
  const v = enem.indice.find(x => x.nome === enem.vest);
  const atual = $('e-disciplina').value;
  $('e-disciplina').innerHTML = Object.entries(v.disciplinas).map(([d, x]) => `<option value="${esc(d)}">${esc(d)} (${x.total})</option>`).join('');
  const pref = [atual, minhas[0]?.disciplina].find(d => d && v.disciplinas[d]);
  if (pref) $('e-disciplina').value = pref;
  $('e-fonte').textContent = 'Fonte: ' + (FONTES[v.nome] || FONTES.padrao) + ' O assunto foi separado automaticamente; a etiqueta "Revisar" indica disciplina incerta ou texto que pode ter saído estragado na leitura do PDF: confira antes de usar.';
}
async function abrirDisciplina() {
  const v = enem.indice.find(x => x.nome === enem.vest), d = $('e-disciplina').value, arq = v.disciplinas[d].arquivo;
  if (enem.disc !== arq) {
    $('lista-enem').innerHTML = '<p class="carregando" id="e-carregando">Carregando…</p>';
    let l = enem.cache[arq];
    if (!l) {
      l = await baixarJson('banco/' + arq, t => { const c = $('e-carregando'); if (c) c.textContent = t; });
      for (const q of l) q._texto = (textoPuro(q.enunciado + ' ' + q.alternativas.join(' ') + ' ' + q.conteudo) + ' ' + (q.busca || '')).toLowerCase(); // busca: texto de questão guardada como recorte
      enem.cache = { [arq]: l }; // guarda só a última, para não pesar no celular
    }
    enem.lista = l; enem.disc = arq; enem.mostrando = 20;
    preencherSelect($('e-assunto'), unicos(l.map(q => q.conteudo)), 'Todos os assuntos');
    const anos = [...new Set(l.map(q => q.ano))].sort((a, b) => b - a);
    $('e-ano').innerHTML = '<option value="">Todos os anos</option>' + anos.map(a => `<option value="${a}">${a}</option>`).join('');
  }
  mostrarEnem();
}
function mostrarEnem() {
  const ano = $('e-ano').value, so = $('e-ok').checked;
  const vis = filtrar(enem.lista, { busca: $('e-busca').value, conteudo: $('e-assunto').value }).filter(q => (!ano || q.ano === +ano) && (!so || !q.avisos.some(a => !a.includes('disciplina incerta'))));
  $('e-resumo').textContent = `${vis.length} ${vis.length === 1 ? 'questão' : 'questões'}${vis.length !== enem.lista.length ? ` de ${enem.lista.length}` : ''}.`;
  $('lista-enem').replaceChildren(...vis.slice(0, enem.mostrando).map(q => tiraDeBanco(q, mostrarEnem)));
  if (!vis.length) $('lista-enem').innerHTML = '<div class="vazio"><h3>Nada com esses filtros</h3></div>';
  $('e-mais').hidden = vis.length <= enem.mostrando;
  $('e-mais').textContent = `Mostrar mais (${vis.length - enem.mostrando} restantes)`;
}
$('e-vest').addEventListener('change', tentar(async () => {
  enem.vest = $('e-vest').value; desenharVestibulares(); await abrirDisciplina();
}));
$('e-disciplina').addEventListener('change', tentar(abrirDisciplina));
['e-busca', 'e-assunto', 'e-ano', 'e-ok'].forEach(id => $(id).addEventListener('input', () => { enem.mostrando = 20; mostrarEnem(); }));
$('e-mais').onclick = () => { enem.mostrando += 20; mostrarEnem(); };

/* ---------- montar prova ---------- */
function novaProva() {
  return { id: null, titulo: '', cabecalho: { instrucoes: INSTRUCOES_PADRAO }, itens: [], letra: 'normal', criado: null, versoes: novasVersoes(), ajustar: true }; // ajustar: o dono prefere prova compacta (só age se poupar folha)
}
function novasVersoes() {
  return { n: 1, questoes: true, alternativas: true, semente: Math.floor(Math.random() * 2 ** 31) };
}
const chaveRascunho = () => 'montar-provas-rascunho-' + (eu?.uid || '');
function guardarRascunho() { try { localStorage.setItem(chaveRascunho(), JSON.stringify(provaAtual)); } catch (e) { /* cheio */ } }
function restaurarRascunho() {
  try { const r = JSON.parse(localStorage.getItem(chaveRascunho())); if (r && Array.isArray(r.itens)) provaAtual = { ...novaProva(), ...r }; } catch (e) { /* nada */ }
  aplicarPerfilNoCabecalho();
  carregarCamposProva();
  atualizarItens();
}

let perfilAtual = {};
async function carregarPerfil() {
  perfilAtual = await nuvem.perfil();
  aplicarPerfilNoCabecalho();
}
function aplicarPerfilNoCabecalho() {
  const fixo = perfilAtual.cabecalho || {};
  const c = provaAtual.cabecalho;
  c.instituicao ??= fixo.instituicao ?? 'Instituto Federal do Tocantins';
  c.campus ??= fixo.campus ?? '';
  c.professor ??= fixo.professor ?? eu?.nome ?? '';
  if (c.instrucoes === undefined) c.instrucoes = fixo.instrucoes ?? INSTRUCOES_PADRAO;
}
function carregarCamposProva() {
  $('p-titulo').value = provaAtual.titulo || '';
  document.querySelectorAll('[data-cab]').forEach(i => { i.value = provaAtual.cabecalho[i.dataset.cab] ?? ''; });
  marcarGrupo('#letra [data-letra]', 'letra', provaAtual.letra);
  mostrarAjuste();
  marcarGrupo('#cartao-pos [data-cartao]', 'cartao', provaAtual.cartao || 'inicio');
  provaAtual.versoes ||= novasVersoes();
  mostrarVersoes();
  $('titulo-montar').textContent = provaAtual.id ? 'Editar prova' : 'Nova prova';
}
let tempoPerfil;
$('p-titulo').addEventListener('input', () => { provaAtual.titulo = $('p-titulo').value; mudouProva(); });
document.querySelectorAll('[data-cab]').forEach(i => i.addEventListener('input', () => {
  provaAtual.cabecalho[i.dataset.cab] = i.value;
  mudouProva();
  if (['instituicao', 'campus', 'professor', 'instrucoes'].includes(i.dataset.cab)) {
    clearTimeout(tempoPerfil);
    tempoPerfil = setTimeout(tentar(async () => {
      const c = provaAtual.cabecalho;
      perfilAtual.cabecalho = { instituicao: c.instituicao, campus: c.campus, professor: c.professor, instrucoes: c.instrucoes };
      await nuvem.salvarPerfil({ cabecalho: perfilAtual.cabecalho, nome: eu.nome });
    }), 1200);
  }
}));
$('cartao-pos').onclick = e => { const b = e.target.closest('[data-cartao]'); if (b) { provaAtual.cartao = b.dataset.cartao; marcarGrupo('#cartao-pos [data-cartao]', 'cartao', b.dataset.cartao); mudouProva(); } };
$('letra').onclick = e => { const b = e.target.closest('[data-letra]'); if (b) { provaAtual.letra = b.dataset.letra; marcarGrupo('#letra [data-letra]', 'letra', b.dataset.letra); mostrarAjuste(); mudouProva(); } };
// "diminuir a letra para caber em menos folhas": não existe para a ampliada (baixa visão)
function mostrarAjuste() {
  const faixa = LETRA_AJUSTE[provaAtual.letra || 'normal'];
  $('ajuste-letra').hidden = !faixa;
  $('ajustar-letra').checked = !!provaAtual.ajustar;
  if (faixa) { $('ajuste-menor').textContent = String(faixa[1]); $('ajuste-menor2').textContent = String(faixa[2]).replace('.', ','); }
}
$('ajustar-letra').onchange = () => { provaAtual.ajustar = $('ajustar-letra').checked; mudouProva(); };

function mudouProva() { guardarRascunho(); atualizarPrevia(); }

function porNaProva(qs) {
  const ja = new Set(provaAtual.itens.map(i => i.q));
  const novas = qs.filter(q => q && !ja.has(q.id));
  provaAtual.itens.push(...novas.map(q => ({ q: q.id, pts: 0 })));
  redistribuirSeTudoIgual();
  atualizarItens(); mostrarQuestoes(); mudouProva();
  if (novas.length) toast(novas.length === 1 ? 'Questão posta na prova.' : `${novas.length} questões postas na prova.`);
}
function tirarDaProva(id) {
  provaAtual.itens = provaAtual.itens.filter(i => i.q !== id);
  redistribuirSeTudoIgual();
  atualizarItens(); mostrarQuestoes(); mudouProva();
}
// enquanto o professor não mexer nos pontos à mão, o valor total fica dividido igualmente
function redistribuirSeTudoIgual(forcar = false) {
  if (forcar) provaAtual.pontosManuais = false;
  const total = +provaAtual.cabecalho.valor || 0;
  if (total && !provaAtual.pontosManuais) distribuirPontos(provaAtual.itens.length, total).forEach((v, k) => { provaAtual.itens[k].pts = v; });
}
$('bt-dividir').onclick = () => {
  if (!+provaAtual.cabecalho.valor) { toast('Preencha o valor total no cabeçalho.'); document.querySelector('[data-cab=valor]').focus(); return; }
  redistribuirSeTudoIgual(true); atualizarItens(); mudouProva();
};
// 'input', e não 'change': ao sair do campo, a lista seria redesenhada no meio do toque seguinte e o clique se perderia
document.querySelector('[data-cab=valor]').addEventListener('input', () => { redistribuirSeTudoIgual(); atualizarItens(); mudouProva(); });

function itensResolvidos() {
  const m = porId();
  return provaAtual.itens.map(i => ({ ...i, q: m.get(i.q), id: i.q })).filter(i => i.q);
}
function atualizarItens() {
  const lista = $('itens-prova');
  const m = porId();
  const conta = provaAtual.itens.length;
  $('conta-prova').hidden = !conta; $('conta-prova').textContent = conta;
  $('ajuda-itens').hidden = !!conta;
  lista.innerHTML = '';
  const ordem = ordenarItens(provaAtual.itens.map(i => ({ ...i, q: m.get(i.q) || { tipo: 'objetiva', faltando: true, id: i.q } })));
  ordem.forEach((it, k) => {
    const q = it.q;
    const li = document.createElement('li');
    li.innerHTML = `<span class="bolinha cheia ${q.nivel || ''}">${k + 1}</span>
      <span class="resumo" title="${esc(textoPuro(q.enunciado || ''))}">${q.faltando ? '<i>Questão apagada</i>' : esc(textoPuro(q.enunciado).slice(0, 90))}</span>
      <input type="number" min="0" step="0.25" value="${it.pts || ''}" aria-label="Pontos da questão ${k + 1}" placeholder="pts">
      <span class="mover"><button title="Subir" aria-label="Subir">↑</button><button title="Descer" aria-label="Descer">↓</button><button title="Tirar da prova" aria-label="Tirar da prova">×</button></span>`;
    const id = q.id || it.q;
    li.querySelector('input').oninput = e => { provaAtual.itens.find(i => i.q === id).pts = +e.target.value || 0; provaAtual.pontosManuais = true; mostrarTotal(); mudouProva(); };
    const [subir, descer, tirar] = li.querySelectorAll('.mover button');
    const mover = d => {
      const arr = ordenarItens(provaAtual.itens.map(i => ({ ...i, q: m.get(i.q) || { tipo: 'objetiva' } }))).map(i => i);
      const a = arr.findIndex(i => i.q.id === id || i.q === id), b = a + d;
      if (b < 0 || b >= arr.length || (arr[b].q.tipo === 'objetiva') !== (arr[a].q.tipo === 'objetiva')) return;
      [arr[a], arr[b]] = [arr[b], arr[a]];
      provaAtual.itens = arr.map(i => ({ ...i, q: i.q.id || i.q }));
      atualizarItens(); mudouProva();
    };
    subir.onclick = () => mover(-1); descer.onclick = () => mover(1); tirar.onclick = () => tirarDaProva(id);
    lista.append(li);
  });
  mostrarTotal();
  mostrarCalculo(ordem);
}
// espaço para cálculo: uma escolha por objetiva, com o número dela na lista; cada uma com o seu tamanho
const TAMANHOS_CALC = [[0, '—'], [30, '3 cm'], [50, '5 cm'], [80, '8 cm']]; // altura em mm
function mostrarCalculo(ordem) {
  const objetivas = ordem.filter(i => !i.q.faltando && i.q.tipo === 'objetiva');
  $('calc').hidden = !objetivas.length;
  // os campos são reaproveitados: recriar no meio de um toque (ex.: ao sair do campo Valor) fecharia a lista de opções
  const nums = $('calc-nums');
  while (nums.children.length > objetivas.length) nums.lastChild.remove();
  while (nums.children.length < objetivas.length) {
    const l = document.createElement('label');
    l.innerHTML = `<b></b><select>${TAMANHOS_CALC.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>`;
    nums.append(l);
  }
  objetivas.forEach((it, k) => {
    const [numero, sel] = nums.children[k].children;
    numero.textContent = ordem.indexOf(it) + 1;
    sel.dataset.q = it.q.id;
    sel.setAttribute('aria-label', `Espaço para cálculo na questão ${numero.textContent}`);
    sel.value = String(provaAtual.itens.find(i => i.q === it.q.id).calc || 0);
    nums.children[k].classList.toggle('com', sel.value !== '0');
  });
}
$('calc-nums').onchange = e => {
  const item = provaAtual.itens.find(i => i.q === e.target.dataset.q);
  if (!item) return;
  if (+e.target.value) item.calc = +e.target.value; else delete item.calc;
  e.target.parentElement.classList.toggle('com', !!item.calc);
  mudouProva();
};
function mostrarTotal() {
  const el = $('total-pontos');
  const soma = provaAtual.itens.reduce((s, i) => s + (+i.pts || 0), 0);
  const valor = +provaAtual.cabecalho.valor || 0;
  el.hidden = !provaAtual.itens.length;
  el.classList.toggle('diferente', !!valor && Math.abs(soma - valor) > .009);
  el.innerHTML = `<span>Soma dos pontos</span><span>${fmtPts(soma)}${valor ? ' de ' + fmtPts(valor) : ''}</span>`;
}

$('bt-sortear').onclick = () => {
  const base = minhas.filter(q => (!$('s-disciplina').value || q.disciplina === $('s-disciplina').value) && (!$('s-conteudo').value || q.conteudo === $('s-conteudo').value));
  const ja = new Set(provaAtual.itens.map(i => i.q));
  const { escolhidas, faltas } = sortear(base.filter(q => !ja.has(q.id)), { F: +$('s-F').value, M: +$('s-M').value, D: +$('s-D').value });
  if (!escolhidas.length) { toast('Não há questões com esses filtros e níveis.'); return; }
  porNaProva(escolhidas);
  const f = Object.entries(faltas).filter(([, v]) => v > 0).map(([k, v]) => `${v} ${NOME_NIVEL[k].toLowerCase()}`);
  if (f.length) toast(`Faltaram questões: ${f.join(', ')}. As que havia foram postas.`);
};

let tempoPrevia, previaVersao = 0, rodadaPrevia = 0;

/* ---------- versões ---------- */
function mostrarVersoes() {
  const v = provaAtual.versoes;
  marcarGrupo('#versoes-n [data-n]', 'n', String(v.n));
  $('versoes-opcoes').hidden = v.n < 2;
  $('ver-questoes').checked = v.questoes; $('ver-alternativas').checked = v.alternativas;
  const pv = $('previa-versao');
  pv.hidden = v.n < 2;
  if (previaVersao >= v.n) previaVersao = 0;
  pv.innerHTML = ['A', 'B', 'C', 'D'].slice(0, v.n).map((L, i) => `<button type="button" data-v="${i}" aria-pressed="${i === previaVersao}">Tipo ${L}</button>`).join('');
}
$('versoes-n').onclick = e => { const b = e.target.closest('[data-n]'); if (!b) return; provaAtual.versoes.n = +b.dataset.n; mostrarVersoes(); mudouProva(); };
$('ver-questoes').onchange = () => { provaAtual.versoes.questoes = $('ver-questoes').checked; mudouProva(); };
$('ver-alternativas').onchange = () => { provaAtual.versoes.alternativas = $('ver-alternativas').checked; mudouProva(); };
$('bt-reembaralhar').onclick = () => { provaAtual.versoes.semente = Math.floor(Math.random() * 2 ** 31); mudouProva(); toast('Versões embaralhadas de novo. Imprima e mande ao Corretor outra vez.'); };
$('previa-versao').onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; previaVersao = +b.dataset.v; marcarGrupo('#previa-versao [data-v]', 'v', b.dataset.v); atualizarPrevia(true); };
// o que está escolhido nas opções fechadas aparece ao lado do título "Opções"
function resumirOpcoes() {
  const n = provaAtual.versoes?.n || 1;
  $('resumo-opcoes').innerHTML = [n > 1 ? `${n} versões` : '1 versão',
    { inicio: 'cartão no início', fim: 'cartão no fim', separada: 'cartão em folha separada' }[provaAtual.cartao || 'inicio'],
    { normal: 'letra normal', grande: 'letra grande', ampliada: 'letra ampliada' }[provaAtual.letra || 'normal']]
    .map(t => `<span class="etiqueta">${t}</span>`).join('');
}
function atualizarPrevia(agora = false) {
  resumirOpcoes();
  if ($('v-montar').hidden && !agora) return;
  clearTimeout(tempoPrevia);
  tempoPrevia = setTimeout(async () => {
    const vez = ++rodadaPrevia;
    const alvo = $('previa-escala');
    const it = itensResolvidos();
    const vs = comVersoes() ? versoesDe(it) : null;
    if (vs && previaVersao >= vs.length) previaVersao = 0;
    const itensV = vs ? vs[previaVersao].itens : it;
    const criar = (pt, compacta) => folhaProva(provaAtual, itensV, { versao: vs ? vs[previaVersao].letra : '', tamanho: pt, compacta });
    // a prévia mostra as páginas A4 do jeito que saem no PDF (mesma montagem, paginas.js), fora da escala da tela
    const palco = document.createElement('div');
    palco.className = 'palco-pdf';
    document.body.append(palco);
    const { paginas, pt, compacta } = await paginarProva(palco, criar, opcoesPaginas());
    palco.remove();
    if (vez !== rodadaPrevia) return; // já pediram outra prévia
    alvo.replaceChildren(...paginas);
    const largura = $('previa').clientWidth - 32;
    const k = Math.min(1, largura / PAGINA.largura);
    alvo.style.transform = `scale(${k})`;
    alvo.style.height = alvo.scrollHeight * k + 'px';
    const n = paginas.length;
    $('paginas-info').textContent = `${n} ${n === 1 ? 'página' : 'páginas'}${vs ? ' por versão' : ''}${pt ? `, letra ${String(pt).replace('.', ',')} pt${compacta ? ', espaços menores' : ''}` : ''}`;
  }, agora ? 0 : 250);
}
addEventListener('resize', () => atualizarPrevia());

function conferirAntesDeImprimir() {
  const it = itensResolvidos();
  if (!it.length) { toast('Ponha questões na prova primeiro.'); return null; }
  if (it.filter(i => i.q.tipo === 'objetiva').reduce((s, i) => s + linhasCartao(i.q), 0) > 40) toast('Mais de 40 linhas no cartão (cada afirmativa de V ou F conta uma): o cartão-resposta não cabe. Ele foi omitido.');
  return it;
}
const nomeArquivo = s => (provaAtual.titulo || 'prova').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() + s;
// o código do cartão sai do id da prova: salva antes de gerar o PDF. Sem internet, o PDF sai sem o código.
async function salvarParaCodigo() {
  if (provaAtual.id) return;
  try {
    await Promise.race([garantirSalva(), new Promise((_, nao) => setTimeout(() => nao(new Error('demorou')), 10000))]);
    atualizarPrevia();
  } catch (e) {
    console.warn(e);
    toast('Não consegui salvar a prova: o PDF sai sem o código e o QR. Confira a internet e baixe de novo.');
  }
}
async function baixar(bt, gabarito) {
  if (bt.disabled) return;
  const it = conferirAntesDeImprimir();
  if (!it) return;
  const rotulo = bt.textContent;
  bt.disabled = true;
  try {
    await salvarParaCodigo();
    await baixarPdf(fabricas(it, gabarito), nomeArquivo(gabarito ? '-gabarito' : ''), t => { bt.textContent = t; }, opcoesPaginas());
  } catch (e) {
    console.error(e);
    toast('Não deu para gerar o PDF: ' + (e.message || e));
  } finally {
    bt.disabled = false;
    bt.textContent = rotulo;
  }
}
$('bt-imprimir').onclick = () => baixar($('bt-imprimir'), false);
$('bt-gabarito').onclick = () => baixar($('bt-gabarito'), true);
// uma folha por versão (ou só uma, sem "Tipo")
const comVersoes = () => (provaAtual.versoes?.n || 1) > 1;
const versoesDe = it => gerarVersoes(ordenarItens(it), provaAtual.versoes);
// fábricas de folha: f(pt) monta a folha com a letra em pt (0 = padrão), para paginas.js poder diminuir a letra
const fabricas = (it, gabarito) => {
  const linhas = it.filter(i => i.q.tipo === 'objetiva').reduce((s, i) => s + linhasCartao(i.q), 0);
  const link = gabarito && provaAtual.id && linhas && linhas <= 40 ? linkCorretor(provaParaCorretor()) : '';
  return comVersoes()
    ? versoesDe(it).map(v => (pt, compacta) => folhaProva(provaAtual, v.itens, { gabarito, versao: v.letra, tamanho: pt, compacta, link }))
    : [(pt, compacta) => folhaProva(provaAtual, it, { gabarito, tamanho: pt, compacta, link })];
};
const opcoesPaginas = () => ({ letra: provaAtual.letra || 'normal', ajustar: !!provaAtual.ajustar });

async function garantirSalva() {
  if (!provaAtual.id) { provaAtual.id = await nuvem.salvarProva(provaAtual); guardarRascunho(); }
  return provaAtual.id;
}
// uma prova do corretor por versão
function provaParaCorretor() {
  const c = provaAtual.cabecalho || {};
  const info = [c.disciplina, c.serie, c.curso, c.etapa, c.data && new Date(c.data + 'T12:00').toLocaleDateString('pt-BR')].filter(Boolean).join(' · ');
  const base = { id: provaAtual.id, titulo: provaAtual.titulo || 'Prova', info };
  const itens = l => l.map(i => ({ tipo: i.q.tipo, correta: i.q.correta, pts: i.pts || 1, vf: ehVf(i.q), n: linhasCartao(i.q) }));
  if (!comVersoes()) return [paraCorretor({ ...base, itens: itens(ordenarItens(itensResolvidos())) })];
  return versoesDe(itensResolvidos()).map(v => paraCorretor({ ...base, versao: v.letra, itens: itens(v.itens) }));
}
$('bt-corretor').onclick = tentar(async () => {
  if (!conferirAntesDeImprimir()) return;
  await garantirSalva();
  const lista = provaParaCorretor();
  lista.forEach(c => enviarAoCorretor(c));
  toast(lista.length > 1 ? `Gabaritos dos tipos ${lista.map(c => c.id.slice(-1)).join(', ')} enviados ao Corretor deste navegador.` : 'Gabarito enviado ao Corretor deste navegador. Abra o Corretor para corrigir.');
});
$('bt-link-corretor').onclick = tentar(async () => {
  if (!conferirAntesDeImprimir()) return;
  await garantirSalva();
  const link = linkCorretor(provaParaCorretor()); // todas as versões num link só
  if (navigator.share) { try { await navigator.share({ title: 'Gabarito: ' + (provaAtual.titulo || 'Prova'), text: 'Abra no Corretor para importar o gabarito:', url: link }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(link); toast('Link copiado. Cole no WhatsApp e abra no celular.'); }
  catch (e) { window.prompt('Copie o link e abra no celular:', link); }
});
$('bt-arquivo-corretor').onclick = tentar(async () => {
  if (!conferirAntesDeImprimir()) return;
  await garantirSalva();
  const blob = new Blob([JSON.stringify(arquivoCorretor(provaParaCorretor()))], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nomeArquivo('-corretor.json');
  document.body.append(a); a.click(); a.remove();
  toast('Arquivo baixado. No app do Corretor, use Restaurar cópia.');
});

$('bt-salvar-prova').onclick = tentar(async () => {
  if (!provaAtual.itens.length && !provaAtual.titulo) { toast('A prova ainda está vazia.'); return; }
  provaAtual.id = await nuvem.salvarProva(provaAtual);
  provaAtual.criado ??= Date.now();
  guardarRascunho(); carregarCamposProva();
  toast('Prova salva em Minhas provas.');
});
$('bt-limpar-prova').onclick = async () => {
  if (provaAtual.itens.length && !provaAtual.id && !await confirmar('Começar outra prova? A atual não foi salva.', 'Começar outra')) return;
  const c = provaAtual.cabecalho;
  provaAtual = novaProva();
  Object.assign(provaAtual.cabecalho, { disciplina: c.disciplina, serie: c.serie, etapa: c.etapa, valor: c.valor });
  aplicarPerfilNoCabecalho(); carregarCamposProva(); atualizarItens(); mostrarQuestoes(); mudouProva();
};

/* ---------- minhas provas ---------- */
const carregarProvas = tentar(async () => {
  const alvo = $('lista-provas');
  alvo.innerHTML = '<p class="carregando">Carregando…</p>';
  provasSalvas = await nuvem.minhasProvas();
  if (!provasSalvas.length) { alvo.innerHTML = `<div class="vazio" style="grid-column:1/-1">${ILUSTRA}<h3>Nenhuma prova salva ainda</h3><p>Monte uma prova e toque em <b>Salvar prova</b>.</p><div class="acoes"><button class="bt principal" data-ir="montar">Montar uma prova</button></div></div>`; return; }
  alvo.replaceChildren(...provasSalvas.map(p => {
    const el = document.createElement('article');
    el.className = 'cartao-prova';
    const n = p.itens?.length || 0;
    const etiquetas = [p.cabecalho?.disciplina, p.cabecalho?.serie].filter(Boolean);
    el.innerHTML = `<h3>${esc(p.titulo || 'Prova sem título')}</h3>
      <p class="etiquetas">${etiquetas.length ? etiquetas.map(t => `<span class="etiqueta">${esc(t)}</span>`).join('') : 'Sem disciplina'}</p>
      <p>${n} ${n === 1 ? 'questão' : 'questões'}, salva em ${new Date(p.atualizado).toLocaleDateString('pt-BR')}</p>
      <div class="acoes"><button class="bt pequeno principal">Abrir</button><button class="bt pequeno">Fazer cópia</button><button class="bt pequeno leve perigo">Apagar</button></div>`;
    const [abrir, copiar, apagar] = el.querySelectorAll('button');
    abrir.onclick = () => { provaAtual = { ...novaProva(), ...structuredClone(p) }; aplicarPerfilNoCabecalho(); carregarCamposProva(); atualizarItens(); mostrarQuestoes(); guardarRascunho(); mostrarAba('montar'); };
    copiar.onclick = () => { provaAtual = { ...novaProva(), ...structuredClone(p), id: null, criado: null, titulo: (p.titulo || 'Prova') + ' (cópia)' }; carregarCamposProva(); atualizarItens(); mostrarQuestoes(); guardarRascunho(); mostrarAba('montar'); toast('Cópia aberta. Salve quando terminar.'); };
    apagar.onclick = tentar(async () => { if (!await confirmar(`Apagar a prova “${p.titulo || 'sem título'}”? As questões continuam guardadas.`, 'Apagar')) return; await nuvem.apagarProva(p.id); if (provaAtual.id === p.id) provaAtual.id = null; carregarProvas(); toast('Prova apagada.'); });
    return el;
  }));
});
