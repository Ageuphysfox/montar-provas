// Leitor de XML mínimo para os arquivos de dentro do .docx (bem-formados).
// Nó elemento: { nome, attrs, filhos }   Nó texto: { texto }

const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const decodificar = s => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1));
  return ENT[e] ?? m;
});

export function parseXml(xml) {
  const raiz = { nome: '#raiz', attrs: {}, filhos: [] };
  const pilha = [raiz];
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(xml))) {
    const topo = pilha[pilha.length - 1];
    if (m[1] !== undefined) topo.filhos.push({ texto: m[1] });
    else if (m[2]) { if (pilha.length > 1) pilha.pop(); }
    else if (m[3]) {
      const no = { nome: m[3], attrs: {}, filhos: [] };
      for (const a of m[4].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) no.attrs[a[1]] = decodificar(a[2] ?? a[3]);
      topo.filhos.push(no);
      if (!m[5]) pilha.push(no);
    } else if (m[6] !== undefined && pilha.length > 1) topo.filhos.push({ texto: decodificar(m[6]) });
  }
  return raiz.filhos.find(f => f.nome) || raiz;
}

export const filhos = (no, nome) => (no?.filhos || []).filter(f => f.nome === nome);
export const primeiro = (no, nome) => (no?.filhos || []).find(f => f.nome === nome) || null;
export const textoDe = no => !no ? '' : no.texto !== undefined ? no.texto : no.filhos.map(textoDe).join('');
// valor de um atributo w:val / m:val em um filho de propriedades (ex.: <m:chr m:val="∑"/>)
export const val = (no, nome) => {
  const f = primeiro(no, nome);
  if (!f) return undefined;
  const k = Object.keys(f.attrs).find(k => k.endsWith(':val'));
  return k ? f.attrs[k] : '';
};
