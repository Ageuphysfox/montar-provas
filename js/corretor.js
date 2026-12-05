// Ligação com o Corretor de Provas (https://ageuphysfox.github.io/corretor-de-provas/).
// O corretor guarda tudo em localStorage 'corretor-provas-v1' no formato da cópia de segurança.
export const CHAVE_CORRETOR = 'corretor-provas-v1';
const MAXQ = 40;

// prova: { id, titulo, versao?, itens: [{ tipo, correta, pts }] } → prova do corretor (só objetivas, na ordem)
// Com versões, cada tipo vira uma prova separada no corretor (id …-B, nome "… — Tipo B").
export function paraCorretor(prova) {
  const obj = prova.itens.filter(i => i.tipo === 'objetiva');
  if (!obj.length) throw new Error('A prova não tem questão objetiva para o corretor.');
  if (obj.length > MAXQ) throw new Error(`O corretor aceita até ${MAXQ} questões objetivas.`);
  const key = Array(MAXQ).fill(''), pts = Array(MAXQ).fill(1);
  obj.forEach((it, i) => { key[i] = /^[A-E]$/.test(it.correta) ? it.correta : ''; pts[i] = +it.pts || 0; });
  const v = prova.versao ? '-' + prova.versao : '';
  return { id: 'mp-' + prova.id + v, nome: (prova.titulo || 'Prova') + (prova.versao ? ' — Tipo ' + prova.versao : ''), nq: obj.length, key, pts, anul: Array(MAXQ).fill(false) };
}

// junta a prova aos dados atuais do corretor, sem apagar nada; null se os dados atuais estiverem ilegíveis
export function mesclarNoCorretor(textoAtual, provaC) {
  let d = { app: 'corretor-de-provas', atual: provaC.id, provas: [], notas: [] };
  if (textoAtual) {
    try { d = JSON.parse(textoAtual); } catch (e) { return null; }
    if (!d || typeof d !== 'object' || !Array.isArray(d.provas || [])) return null;
  }
  const provas = (d.provas || []).filter(p => p && p.id !== provaC.id);
  const i = (d.provas || []).findIndex(p => p && p.id === provaC.id);
  if (i >= 0) provas.splice(i, 0, provaC); else provas.push(provaC);
  return JSON.stringify({ ...d, app: 'corretor-de-provas', atual: provaC.id, provas, notas: d.notas || [] });
}

export const arquivoCorretor = provasC => { const l = [].concat(provasC); return { app: 'corretor-de-provas', atual: l[0].id, provas: l, notas: [] }; };

export function enviarAoCorretor(provaC, armazenamento = globalThis.localStorage) {
  const novo = mesclarNoCorretor(armazenamento.getItem(CHAVE_CORRETOR), provaC);
  if (novo === null) throw new Error('Os dados do corretor neste navegador estão ilegíveis; use o arquivo para o corretor.');
  armazenamento.setItem(CHAVE_CORRETOR, novo);
}
