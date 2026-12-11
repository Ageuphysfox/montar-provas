// Firebase: login com Google (só @ifto.edu.br), perfis, questões e provas.
// Em localhost usa os emuladores (projeto demo-montar-provas), sem tocar no Firebase de verdade.
import { firebaseConfig, ADMINS, DOMINIO } from './config.js';

const V = '13.4.0';
const { initializeApp } = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`);
const A = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`);
const F = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`);

export const local = ['localhost', '127.0.0.1'].includes(location.hostname);
export const configurado = local || !!firebaseConfig;

let auth, db;
if (configurado) {
  const app = initializeApp(local ? { apiKey: 'demo', projectId: 'demo-montar-provas', authDomain: 'localhost' } : firebaseConfig);
  auth = A.getAuth(app);
  db = local ? F.getFirestore(app)
    : F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  if (local) {
    A.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    F.connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
}

const doDominio = email => (email || '').toLowerCase().endsWith('@' + DOMINIO);
let usuario = null;

export function aoMudarUsuario(cb) {
  if (!configurado) { cb(null); return; }
  A.onAuthStateChanged(auth, async u => {
    if (u && !doDominio(u.email)) { await A.signOut(auth); usuario = null; cb(null, `Use seu e-mail institucional (@${DOMINIO}).`); return; }
    usuario = u ? { uid: u.uid, nome: u.displayName || u.email.split('@')[0], email: u.email, foto: u.photoURL || '', admin: ADMINS.includes(u.email.toLowerCase()) } : null;
    cb(usuario);
  });
}

export async function entrar() {
  const p = new A.GoogleAuthProvider();
  p.setCustomParameters({ hd: DOMINIO, prompt: 'select_account' });
  await A.signInWithPopup(auth, p);
}

// só nos emuladores: entra com uma conta inventada (para testes)
export async function entrarTeste(email, nome) {
  if (!local) throw new Error('só nos emuladores');
  const cred = A.GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true, name: nome }));
  await A.signInWithCredential(auth, cred);
}

export const sair = () => A.signOut(auth);
const eu = () => { if (!usuario) throw new Error('Entre com sua conta do IFTO.'); return usuario; };
const docs = snap => snap.docs.map(d => ({ id: d.id, ...d.data() }));

/* ---------- perfil (cabeçalho guardado) ---------- */
export async function perfil() {
  const s = await F.getDoc(F.doc(db, 'perfis', eu().uid));
  return s.exists() ? s.data() : {};
}
export const salvarPerfil = dados => F.setDoc(F.doc(db, 'perfis', eu().uid), { ...dados, email: eu().email, atualizado: Date.now() }, { merge: true });

/* ---------- questões ---------- */
const CAMPOS = ['tipo', 'enunciado', 'alternativas', 'vf', 'afirmativas', 'correta', 'linhas', 'espaco', 'esperada', 'disciplina', 'serie', 'conteudo', 'nivel', 'compartilhada', 'copiaDe'];
const limpa = q => Object.fromEntries(CAMPOS.map(k => [k, q[k] ?? (k === 'alternativas' ? ['', '', '', '', ''] : k === 'afirmativas' ? [] : k === 'vf' ? false : k === 'compartilhada' ? false : k === 'linhas' ? 0 : '')]));

export async function minhasQuestoes() {
  return docs(await F.getDocs(F.query(F.collection(db, 'questoes'), F.where('dono', '==', eu().uid))))
    .sort((a, b) => b.atualizado - a.atualizado);
}

export async function bancoCampus(disciplina) {
  const q = F.query(F.collection(db, 'questoes'), F.where('compartilhada', '==', true), F.where('disciplina', '==', disciplina), F.limit(200));
  return docs(await F.getDocs(q)).sort((a, b) => b.atualizado - a.atualizado);
}

export async function salvarQuestao(q) {
  const dados = { ...limpa(q), dono: eu().uid, autor: eu().nome, atualizado: Date.now() };
  if (JSON.stringify(dados).length > 900000) throw new Error('A questão ficou grande demais (imagens). Use imagens menores.');
  if (q.id) { await F.setDoc(F.doc(db, 'questoes', q.id), { ...dados, criado: q.criado || Date.now() }); return q.id; }
  const ref = await F.addDoc(F.collection(db, 'questoes'), { ...dados, criado: Date.now() });
  return ref.id;
}

export const apagarQuestao = id => F.deleteDoc(F.doc(db, 'questoes', id));
export const copiarQuestao = q => salvarQuestao({ ...q, id: null, criado: null, compartilhada: false, copiaDe: q.id });
export const retirarDoBanco = id => F.updateDoc(F.doc(db, 'questoes', id), { compartilhada: false });

/* ---------- provas ---------- */
export async function minhasProvas() {
  return docs(await F.getDocs(F.query(F.collection(db, 'provas'), F.where('dono', '==', eu().uid))))
    .sort((a, b) => b.atualizado - a.atualizado);
}
export async function salvarProva(p) {
  const dados = { titulo: p.titulo || 'Prova', cabecalho: p.cabecalho || {}, itens: p.itens || [], letra: p.letra || 'normal', versoes: p.versoes || null, cartao: p.cartao || 'inicio', ajustar: !!p.ajustar, dono: eu().uid, atualizado: Date.now() };
  if (p.id) { await F.setDoc(F.doc(db, 'provas', p.id), { ...dados, criado: p.criado || Date.now() }); return p.id; }
  return (await F.addDoc(F.collection(db, 'provas'), { ...dados, criado: Date.now() })).id;
}
export const apagarProva = id => F.deleteDoc(F.doc(db, 'provas', id));
