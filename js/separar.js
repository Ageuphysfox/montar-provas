// Blocos (parágrafos vindos do Word ou de texto colado) → questões.
// bloco: { runs: [{t:'texto', s, b, i, u, sub, sup} | {t:'formula', tex} | {t:'img', src} | {t:'quebra'}], lista?: {tipo:'numero'|'letra', nivel} }

const LETRAS = ['A', 'B', 'C', 'D', 'E'];
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const normal = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

const AVISO_IMAGEM = 'Se as alternativas estão na imagem, escolha a letra certa em Resposta.';
const RE_QUESTAO = /^\s*(?:QUEST[AÃ]O\s*)?(\d{1,3})\s*(?:\)|[.:\-–—](?=\s|$)|º\)?)\s*/i;
const RE_QUESTAO_PALAVRA = /^\s*[(\[]?\s*QUEST[AÃ]O\s+(?:N[º°.]\s*)?(\d{1,3})\b\s*[.:\-–—)\]]?\s*/i;
const RE_ALT = /^\s*\(?([A-Ea-e])\s*[).]\s*/;
const RE_RESPOSTA = /^\s*(?:RESPOSTA|RESP\.?|GABARITO|ALTERNATIVA CORRETA)\s*[:\-–]?\s*\(?([A-Ea-e])\)?\s*\.?\s*$/i;
// verdadeiro ou falso: "( ) afirmativa" (ou "(V) ..."/"(F) ...") e "Resposta: V F F V"
const RE_AFIRM = /^\s*\(\s*([VFvf]?)\s*\)\s*/;
const RE_RESPOSTA_VF = /^\s*(?:RESPOSTA|RESP\.?|GABARITO)\s*[:\-–]?\s*((?:[VF][\s,;\-–]*){2,})\.?\s*$/i;
// discursiva: "Resposta esperada: ..." (pode continuar nas linhas de baixo) sai no gabarito
const RE_ESPERADA = /^\s*RESPOSTA\s+ESPERADA\s*[:\-–]?\s*/i;
const RE_TITULO_GABARITO = /^\s*GABARITO\b\s*[:\-–]?\s*/i;
const RE_PAR_GABARITO = /(\d{1,3})\s*[-–).:=]?\s*\(?([A-Ea-e])\)?(?![A-Za-z])/g;

function nivelDoTitulo(texto) {
  const t = normal(texto).replace(/^(QUESTOES|QUESTAO|NIVEL|PARTE)\s+/, '').replace(/\s+(QUESTOES)$/, '');
  if (/^(FACIL|FACEIS)$/.test(t)) return 'F';
  if (/^(MEDIO|MEDIA|MEDIOS|MEDIAS|INTERMEDIARIO|INTERMEDIARIAS)$/.test(t)) return 'M';
  if (/^(DIFICIL|DIFICEIS)$/.test(t)) return 'D';
  return null;
}

const textoDoBloco = b => b.runs.map(r => (r.t === 'texto' ? r.s : r.t === 'formula' ? ' ' : '')).join('');

// nome do conteúdo escrito no documento: "Conteúdo: X" (sempre vale) ou uma linha curta de título
const RE_CONTEUDO = /^\s*(?:CONTE[UÚ]DO|ASSUNTO|TEMA)\s*[:\-–]\s*(.+?)\s*\.?\s*$/i;
// palavras de cabeçalho e de instrução: linha com alguma delas não é nome de conteúdo (na dúvida, vale o campo preenchido)
const NAO_E_TITULO = /\b(LISTA|EXERCICIOS?|QUESTAO|QUESTOES|AVALIACAO|PROVA|ATIVIDADE|SIMULADO|RECUPERACAO|INSTITUTO|IFTO|ESCOLA|COLEGIO|CAMPUS|PROF|PROFA|PROFESSOR|PROFESSORA|DOCENTE|DISCENTE|ALUNO|ALUNA|ESTUDANTE|NOME|TURMA|DATA|SERIE|DISCIPLINA|CURSO|BIMESTRE|TRIMESTRE|SEMESTRE|ANO|INSTRUCOES|VALOR|NOTA|GABARITO|RESPOSTA|OBS|BOA|ATENCAO|MARQUE|RESPONDA|ASSINALE|LEIA|RESOLVA|ESCOLHA|CALCULE|CONSIDERE|OBSERVE|FIGURA)\b/;
const SO_DISCIPLINA = /^(FISICA|MATEMATICA|QUIMICA|BIOLOGIA|LINGUA PORTUGUESA|PORTUGUES|LITERATURA|INGLES|ESPANHOL|HISTORIA|GEOGRAFIA|FILOSOFIA|SOCIOLOGIA|ARTE|EDUCACAO FISICA|INFORMATICA)( I| II| III| IV)?$/;
// rótulo de campo de cabeçalho: a linha de baixo é o valor dele (nome do professor, por exemplo), não um título
const RE_ROTULO = /^(PROFESSOR|PROFESSORA|DOCENTE|DISCENTE|ALUNO|ALUNA|ESTUDANTE|NOME|CURSO|TURMA|DISCIPLINA)$/;
const MINUSCULAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'a', 'o']);
// "LEIS DE NEWTON" → "Leis de Newton" (senão o filtro de conteúdos teria as duas grafias)
const semCaixaAlta = s => s !== s.toUpperCase() ? s : s.toLowerCase().split(' ')
  .map((w, i) => (i && MINUSCULAS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');

function tituloDeConteudo(bloco, texto) {
  if (bloco.lista || !bloco.runs.every(r => r.t === 'texto')) return '';
  const s = texto.trim().replace(/\s+/g, ' ');
  if (s.length < 3 || s.length > 60 || s.split(' ').length > 8 || /[?!.;:,_=]/.test(s)) return '';
  if (RE_QUESTAO_PALAVRA.test(s) || RE_QUESTAO.test(s) || RE_ALT.test(s) || RE_AFIRM.test(s) || !/\p{L}{3}/u.test(s)) return '';
  const n = normal(s);
  return nivelDoTitulo(s) || NAO_E_TITULO.test(n) || SO_DISCIPLINA.test(n) ? '' : semCaixaAlta(s);
}

// remove `n` caracteres do começo do texto dos runs
function cortarInicio(runs, n) {
  const out = [];
  for (const r of runs) {
    if (n > 0 && r.t === 'texto') {
      if (r.s.length <= n) { n -= r.s.length; continue; }
      out.push({ ...r, s: r.s.slice(n) });
      n = 0;
    } else out.push(r);
  }
  return out;
}

function runsParaHtml(runs) {
  let h = '';
  for (const r of runs) {
    if (r.t === 'texto') {
      let s = esc(r.s);
      if (r.sub) s = `<sub>${s}</sub>`;
      if (r.sup) s = `<sup>${s}</sup>`;
      if (r.u) s = `<u>${s}</u>`;
      if (r.i) s = `<i>${s}</i>`;
      if (r.b) s = `<b>${s}</b>`;
      h += s;
    } else if (r.t === 'formula') h += `<span class="f" data-tex="${esc(r.tex)}"></span>`;
    else if (r.t === 'img') h += `<img src="${esc(r.src)}"${r.tam ? ` data-tam="${r.tam}"` : ''}${r.corte ? ` data-corte="${r.corte}"` : ''}>`;
    else if (r.t === 'quebra') h += '<br>';
  }
  return h.replace(/^\s+|\s+$/g, '');
}

// "a) 8 b) 9 c) 9,8" num só bloco de texto → partes [ '8', '9', '9,8' ] (só se houver a), b), c) em sequência).
// semA: o "a)" é a numeração automática do Word, então o texto já começa na alternativa A e a próxima marca é "b)".
function alternativasNaLinha(bloco, semA = false) {
  if (!bloco.runs.every(r => r.t === 'texto')) return null;
  const s = textoDoBloco(bloco);
  const marcas = [...s.matchAll(/(?:^|\s)\(?([a-eA-E])\)\s*/g)].map(m => ({ letra: m[1].toUpperCase(), index: m.index, ini: m.index + m[0].length }));
  if (semA) marcas.unshift({ letra: 'A', index: 0, ini: 0 });
  if (marcas.length < 3) return null;
  for (let i = 0; i < marcas.length; i++) if (marcas[i].letra !== LETRAS[i]) return null;
  // quanto de cada parte está em vermelho/marca-texto (pontuação não conta)
  const cor = [...bloco.runs.map(r => (r.marca ? '1' : '0').repeat(r.s.length)).join('')];
  let certa = '', maior = 0, empate = false;
  const partes = marcas.map((m, i) => {
    const fim = i + 1 < marcas.length ? marcas[i + 1].index : s.length;
    let n = 0;
    for (let k = m.ini; k < fim; k++) if (cor[k] === '1' && /[\p{L}\p{N}]/u.test(s[k])) n++;
    if (n > maior) { maior = n; certa = m.letra; empate = false; } else if (n && n === maior) empate = true;
    return esc(s.slice(m.ini, fim).trim());
  });
  return { partes, certa: empate ? '' : certa };
}

// resposta marcada em vermelho/marca-texto
const temMarca = runs => runs.some(r => r.marca && (r.t !== 'texto' || r.s.trim()));

// ﬁ, ﬂ, ﬀ... (texto copiado de PDF) → letras normais
const semLigadura = s => s.replace(/[ﬀ-ﬆ]/g, c => c.normalize('NFKC'));

// Quebra de linha (Shift+Enter no Word) vale como parágrafo novo: assim "a) ...↵b) ...↵c) ..." vira 5 alternativas.
// A marca de lista do Word fica só na primeira linha.
function porLinha(blocos) {
  const saida = [];
  for (const b of blocos) {
    let runs = [], primeira = true;
    const soltar = () => { saida.push(primeira && b.lista ? { runs, lista: b.lista } : { runs }); runs = []; primeira = false; };
    for (const r of b.runs) {
      if (r.t === 'quebra') soltar();
      else runs.push(r.t === 'texto' ? { ...r, s: semLigadura(r.s) } : r);
    }
    soltar();
  }
  return saida;
}

export function separar(entrada) {
  const blocos = porLinha(entrada);
  const questoes = [];
  const avisos = [];
  let nivel = '';
  let atual = null;
  let noGabarito = false;
  const gabarito = {};
  let conteudo = '', escrito = false; // escrito: veio de "Conteúdo: X"
  const soltos = []; // linhas com cara de título antes da primeira questão
  let anterior = '';  // linha de texto anterior

  const fechar = () => {
    if (!atual) return;
    const q = atual;
    if (q.falta) q.avisos.push('Tem fórmula antiga (ou objeto) do Word que não foi lida: insira de novo.');
    delete q.falta;
    q.enunciado = q.partes.map(h => `<p>${h}</p>`).join('');
    const ultima = q.partes.at(-1) || '';
    delete q.partes;
    // sem "Resposta:" escrita, vale a única alternativa em vermelho ou com marca-texto
    if (!q.correta && q.marcadas.length === 1) q.correta = q.marcadas[0];
    delete q.marcadas;
    if (q.esperadaPartes) q.esperada = q.esperadaPartes.filter(Boolean).map(h => `<p>${h}</p>`).join('');
    delete q.esperadaPartes;
    const n = q.alternativas.length;
    if (q.afirmativas.length) {
      q.tipo = 'objetiva'; q.vf = true;
      q.alternativas = ['', '', '', '', ''];
      const marcadas = q.marcasVf.join('');
      if (!q.correta && marcadas.length === q.afirmativas.length) q.correta = marcadas;
      if (q.afirmativas.length < 2) q.avisos.push('Verdadeiro ou falso com uma afirmativa só.');
      if (q.correta.length !== q.afirmativas.length) {
        q.avisos.push(`Resposta de verdadeiro ou falso incompleta: ${q.afirmativas.length} afirmativas e ${q.correta.length} respostas. Edite e marque V ou F.`);
        q.correta = q.afirmativas.map((_, i) => q.correta[i] || '?').join('');
      }
    } else if (n === 0) {
      q.tipo = 'discursiva';
      // termina numa imagem: pode ser a figura com as alternativas (vira objetiva se tiver resposta)
      if (/^<img [^>]*>$/.test(ultima)) q.avisos.push(AVISO_IMAGEM);
    }
    else {
      q.tipo = 'objetiva';
      if (n < 5) q.avisos.push(`Só ${n} alternativa(s) encontrada(s); complete até a E ou deixe em branco.`);
      while (q.alternativas.length < 5) q.alternativas.push('');
    }
    delete q.marcasVf;
    if (!q.afirmativas.length) delete q.afirmativas;
    questoes.push(q);
    atual = null;
  };

  for (const [i, bloco] of blocos.entries()) {
    const texto = textoDoBloco(bloco);
    const falta = bloco.runs.some(r => r.falta);
    const temConteudo = texto.trim() || bloco.runs.some(r => r.t !== 'texto');
    if (!temConteudo) continue;
    const acima = anterior;
    anterior = texto.trim();

    if (noGabarito) {
      for (const m of texto.matchAll(RE_PAR_GABARITO)) gabarito[+m[1]] = m[2].toUpperCase();
      continue;
    }
    if (RE_TITULO_GABARITO.test(texto) && !RE_RESPOSTA.test(texto) && !RE_RESPOSTA_VF.test(texto)) {
      fechar();
      noGabarito = true;
      for (const m of texto.replace(RE_TITULO_GABARITO, '').matchAll(RE_PAR_GABARITO)) gabarito[+m[1]] = m[2].toUpperCase();
      continue;
    }
    const rotulo = RE_CONTEUDO.exec(texto);
    if (rotulo) { fechar(); conteudo = semCaixaAlta(rotulo[1]); escrito = true; continue; }
    const titulo = tituloDeConteudo(bloco, texto);
    if (titulo) {
      // vale como título se vier logo antes de "FÁCIL/MÉDIO/DIFÍCIL" ou antes da primeira questão
      const prox = blocos.slice(i + 1).find(b => textoDoBloco(b).trim() || b.runs.some(r => r.t !== 'texto'));
      if (prox && nivelDoTitulo(textoDoBloco(prox))) { fechar(); conteudo = titulo; continue; }
      // sem "FÁCIL..." abaixo: só vale se for o único título do começo do arquivo e vier colado na primeira questão
      if (!atual && !questoes.length) {
        const colado = prox && (prox.lista?.tipo === 'numero' || RE_QUESTAO_PALAVRA.test(textoDoBloco(prox)) || RE_QUESTAO.test(textoDoBloco(prox)));
        soltos.push(titulo);
        if (colado && soltos.length === 1 && !escrito && !acima.endsWith(':') && !RE_ROTULO.test(normal(acima))) conteudo = titulo;
        continue;
      }
    }
    const n = nivelDoTitulo(texto);
    if (n && bloco.runs.every(r => r.t === 'texto')) { fechar(); nivel = n; continue; }

    const lista = bloco.lista;
    const mq = RE_QUESTAO_PALAVRA.exec(texto) || RE_QUESTAO.exec(texto);
    if ((lista && lista.tipo === 'numero') || (mq && !(atual && lista?.tipo === 'letra'))) {
      fechar();
      const runs = mq && !(lista && lista.tipo === 'numero') ? cortarInicio(bloco.runs, mq[0].length) : bloco.runs;
      atual = {
        numero: mq && !(lista && lista.tipo === 'numero') ? +mq[1] : questoes.length + 1,
        nivel, ...(conteudo ? { conteudo } : {}), correta: '', alternativas: [], marcadas: [], afirmativas: [], marcasVf: [], partes: [], avisos: [],
      };
      const h = runsParaHtml(runs);
      if (h) atual.partes.push(h);
      if (falta) atual.falta = true;
      continue;
    }
    if (!atual) continue; // texto antes da primeira questão (título, instruções)
    if (falta) atual.falta = true;

    const me = RE_ESPERADA.exec(texto);
    if (me) { atual.esperadaPartes = [runsParaHtml(cortarInicio(bloco.runs, me[0].length))]; continue; }
    if (atual.esperadaPartes) { atual.esperadaPartes.push(runsParaHtml(bloco.runs)); continue; }
    const mvf = RE_RESPOSTA_VF.exec(texto);
    if (mvf) { atual.correta = mvf[1].toUpperCase().replace(/[^VF]/g, ''); continue; }
    const mr = RE_RESPOSTA.exec(texto);
    if (mr) { atual.correta = mr[1].toUpperCase(); continue; }

    const maf = !atual.alternativas.length && RE_AFIRM.exec(texto);
    if (maf) {
      atual.afirmativas.push(runsParaHtml(cortarInicio(bloco.runs, maf[0].length)));
      atual.marcasVf.push(maf[1].toUpperCase());
      continue;
    }
    if (atual.afirmativas.length) { // continuação da última afirmativa
      const i = atual.afirmativas.length - 1;
      atual.afirmativas[i] += (atual.afirmativas[i] ? '<br>' : '') + runsParaHtml(bloco.runs);
      continue;
    }

    const prox = LETRAS[atual.alternativas.length];
    const daLista = lista && lista.tipo === 'letra' && prox;
    const ma = !daLista && RE_ALT.exec(texto);
    if (daLista || (ma && ma[1].toUpperCase() === prox)) {
      const naLinha = atual.alternativas.length === 0 ? alternativasNaLinha(bloco, daLista && !/^\s*\(?a\)/i.test(texto)) : null;
      if (naLinha) {
        atual.alternativas.push(...naLinha.partes.slice(0, 5));
        if (naLinha.certa) atual.marcadas.push(naLinha.certa);
      } else {
        atual.alternativas.push(runsParaHtml(daLista ? bloco.runs : cortarInicio(bloco.runs, ma[0].length)));
        if (temMarca(bloco.runs)) atual.marcadas.push(prox);
      }
      continue;
    }
    if (atual.alternativas.length) {
      // continuação da última alternativa (ex.: figura logo abaixo da letra)
      const i = atual.alternativas.length - 1;
      const h = runsParaHtml(bloco.runs);
      atual.alternativas[i] += (atual.alternativas[i] ? '<br>' : '') + h;
    } else atual.partes.push(runsParaHtml(bloco.runs));
  }
  fechar();

  for (const q of questoes) {
    if (!q.correta && gabarito[q.numero]) q.correta = gabarito[q.numero];
    // tem resposta em letra mas nenhuma alternativa escrita: as alternativas estão na imagem
    if (q.tipo === 'discursiva' && q.correta) {
      q.tipo = 'objetiva';
      q.alternativas = ['', '', '', '', ''];
      q.avisos = q.avisos.filter(a => a !== AVISO_IMAGEM);
    }
  }
  if (!questoes.length) avisos.push('Não encontrei questões. Numere cada questão (1), 2)...) e as alternativas (a), b)...).');
  return { questoes, avisos };
}

export function textoParaBlocos(texto) {
  return texto.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(s => ({ runs: [{ t: 'texto', s }] }));
}
