// Versões da prova (Tipo A, B, C...): embaralha a ordem das objetivas e/ou as alternativas.
// A é sempre a prova como o professor montou. A semente fica salva na prova: reimprimir gera as mesmas versões.
const LETRAS = 'ABCDE';
export const LETRAS_VERSAO = ['A', 'B', 'C', 'D'];

// gerador de números pseudoaleatórios com semente (mulberry32)
function gerador(semente) {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function embaralhar(lista, rng) {
  const a = [...lista];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const texto = h => String(h || '').replace(/<(?!img)[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').trim();
const temConteudo = h => /<img|class="f"/.test(h || '') || !!texto(h);

// Alternativas que citam outras ("todas as anteriores", "a e b") ou estão na imagem não podem mudar de lugar.
const CITA_OUTRAS = /anterior(es)?\b|nenhuma d[ao]s|todas as (alternativas|afirma|op)|alternativas? [a-e]\b|\b[a-e]\s*(e|ou)\s*[a-e]\b|\b[a-e]\)/i;
export function podeEmbaralharAlternativas(q) {
  const alts = q.alternativas || [];
  const cheias = alts.map(temConteudo);
  const n = cheias.filter(Boolean).length;
  if (n < 2) return false;
  if (cheias.slice(0, n).includes(false)) return false; // buraco no meio (ex.: A, B, D)
  return !alts.some(h => CITA_OUTRAS.test(texto(h)));
}

function embaralharAlternativas(q, rng) {
  const n = q.alternativas.filter(temConteudo).length;
  const ordem = embaralhar([...Array(n).keys()], rng); // ordem[nova] = antiga
  const alternativas = [...q.alternativas];
  ordem.forEach((antiga, nova) => { alternativas[nova] = q.alternativas[antiga]; });
  const iCerta = LETRAS.indexOf(q.correta);
  const correta = iCerta >= 0 && iCerta < n ? LETRAS[ordem.indexOf(iCerta)] : q.correta;
  return { ...q, alternativas, correta };
}

// itens: [{ q, pts }] na ordem da prova; cfg: { n, questoes, alternativas, semente }
// → [{ letra, itens: [{ q (cópia, já embaralhada), pts }] }]
export function gerarVersoes(itens, { n = 1, questoes = true, alternativas = true, semente = 1 } = {}) {
  const objetivas = itens.filter(i => i.q.tipo === 'objetiva');
  const resto = itens.filter(i => i.q.tipo !== 'objetiva');
  const vistas = new Set([objetivas.map(i => i.q.id).join()]);
  const versoes = [];
  for (let v = 0; v < Math.max(1, Math.min(LETRAS_VERSAO.length, n)); v++) {
    if (v === 0) { versoes.push({ letra: 'A', itens: itens.map(i => ({ ...i })) }); continue; }
    const rng = gerador(semente + v * 7919);
    let ordem = objetivas;
    if (questoes && objetivas.length > 1) {
      // tenta uma ordem diferente das versões anteriores
      for (let t = 0; t < 20; t++) {
        ordem = embaralhar(objetivas, rng);
        if (!vistas.has(ordem.map(i => i.q.id).join())) break;
      }
      vistas.add(ordem.map(i => i.q.id).join());
    }
    const novas = ordem.map(i => ({ ...i, q: alternativas && podeEmbaralharAlternativas(i.q) ? embaralharAlternativas(i.q, rng) : i.q }));
    versoes.push({ letra: LETRAS_VERSAO[v], itens: [...novas, ...resto.map(i => ({ ...i }))] });
  }
  return versoes;
}
