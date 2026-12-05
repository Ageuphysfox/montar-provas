// Sorteio de questões por nível e divisão de pontos.
const NIVEIS = ['F', 'M', 'D'];

function embaralhar(lista, rng) {
  const a = [...lista];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// quantos = {F, M, D}; devolve as escolhidas (fáceis primeiro) e quantas faltaram em cada nível
export function sortear(questoes, quantos, rng = Math.random) {
  const escolhidas = [], faltas = {};
  for (const n of NIVEIS) {
    const quer = Math.max(0, Math.floor(quantos[n] || 0));
    const pega = embaralhar(questoes.filter(q => q.nivel === n), rng).slice(0, quer);
    escolhidas.push(...pega);
    faltas[n] = quer - pega.length;
  }
  return { escolhidas, faltas };
}

// divide `total` em `n` valores com 2 casas que somam exatamente `total`
export function distribuirPontos(n, total) {
  if (n <= 0) return [];
  const centavos = Math.round(total * 100);
  const base = Math.floor(centavos / n), sobra = centavos - base * n;
  return Array.from({ length: n }, (_, i) => (base + (i < sobra ? 1 : 0)) / 100);
}
