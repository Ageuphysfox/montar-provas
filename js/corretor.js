// Ligação com o Corretor de Provas (https://ageuphysfox.github.io/corretor-de-provas/).
// O corretor guarda tudo em localStorage 'corretor-provas-v1' no formato da cópia de segurança.
import { distribuirPontos } from './sorteio.js';
export const CHAVE_CORRETOR = 'corretor-provas-v1';
const MAXQ = 40;

// prova: { id, titulo, versao?, itens: [{ tipo, correta, pts, vf?, n? }] } → prova do corretor (só objetivas, na ordem)
// Verdadeiro ou falso (vf, n afirmativas, correta 'VFFV'): uma linha do cartão por afirmativa, os pontos divididos entre elas.
// Com versões, cada tipo vira uma prova separada no corretor (id …-B, nome "… — Tipo B").
export function paraCorretor(prova) {
  const obj = prova.itens.filter(i => i.tipo === 'objetiva');
  if (!obj.length) throw new Error('A prova não tem questão objetiva para o corretor.');
  const linhas = [];
  for (const it of obj) {
    if (!it.vf) { linhas.push({ key: /^[A-E]$/.test(it.correta) ? it.correta : '', pts: +it.pts || 0, vf: false }); continue; }
    const n = Math.max(1, it.n || 1), partes = distribuirPontos(n, +it.pts || 0);
    for (let j = 0; j < n; j++) { const r = (it.correta || '')[j]; linhas.push({ key: /^[VF]$/.test(r) ? r : '', pts: partes[j], vf: true }); }
  }
  if (linhas.length > MAXQ) throw new Error(`O corretor aceita até ${MAXQ} linhas no cartão (cada afirmativa de verdadeiro ou falso conta uma).`);
  const key = Array(MAXQ).fill(''), pts = Array(MAXQ).fill(1), vf = Array(MAXQ).fill(false);
  linhas.forEach((l, i) => { key[i] = l.key; pts[i] = l.pts; vf[i] = l.vf; });
  const v = prova.versao ? '-' + prova.versao : '';
  return { id: 'mp-' + prova.id + v, nome: (prova.titulo || 'Prova') + (prova.versao ? ' — Tipo ' + prova.versao : ''), nq: linhas.length, key, pts, anul: Array(MAXQ).fill(false), vf };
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

// link que abre o Corretor já com o gabarito (vai por WhatsApp ou e-mail; não precisa de arquivo)
export const SITE_CORRETOR = 'https://ageuphysfox.github.io/corretor-de-provas/';
export function linkCorretor(provasC) {
  const bytes = new TextEncoder().encode(JSON.stringify(arquivoCorretor(provasC)));
  let bin = ''; bytes.forEach(b => { bin += String.fromCharCode(b); });
  return SITE_CORRETOR + '#gab=' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
