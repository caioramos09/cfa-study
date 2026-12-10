// Servidor pessoal (opcional): sincroniza os dados entre aparelhos e gera conteúdo com o app fechado.
import { db, settings, hooks } from './store.js';

const SK = 'estudos2-sync'; // { version, dirty, at }
const state = () => { try { return JSON.parse(localStorage.getItem(SK) || '{}'); } catch { return {}; } };
const setState = (p) => localStorage.setItem(SK, JSON.stringify({ ...state(), ...p }));

export const serverOn = () => { const s = settings.get(); return !!(s.server && s.token); };
export const syncInfo = () => state();

export class ServerDrop extends Error {}

// Chamada ao servidor. Falha de rede vira ServerDrop (o app tenta de novo quando voltar).
export async function api(path, { method = 'GET', body, server, token } = {}) {
  const s = settings.get();
  const base = (server ?? s.server).replace(/\/+$/, '');
  let r;
  try {
    r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', 'x-token': token ?? s.token }, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store' });
  } catch {
    throw new ServerDrop('Sem conexão com o servidor. Continua quando a internet voltar.');
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || `Erro do servidor (${r.status}).`), { status: r.status, data: j });
  return j;
}

// ---------- Geração pelo servidor ----------
// O mesmo id nunca roda duas vezes no servidor: se o app fechou no meio, ao voltar ele só busca o resultado.
export async function serverGenerate(id, request, betas, onChars) {
  let j = await api('/jobs/' + id, { method: 'PUT', body: { request, betas } });
  while (j.status === 'queued' || j.status === 'running') {
    onChars?.(j.chars || 0);
    await new Promise((r) => setTimeout(r, 1500));
    j = await api('/jobs/' + id);
  }
  if (j.status === 'error') throw new Error(j.error);
  return { text: j.text, stop: j.stop };
}

// ---------- Sincronização ----------
let applying = false;
let timer = 0;
let busy = null;
let onApplied = () => {};
export function onRemoteData(fn) { onApplied = fn; }

hooks.write = () => {
  if (applying) return;
  setState({ dirty: true });
  if (serverOn()) { clearTimeout(timer); timer = setTimeout(() => syncNow(), 8000); }
};

async function snapshot() {
  const data = { course: settings.get().course };
  for (const st of db.stores) data[st] = await db.all(st);
  return data;
}
async function apply(data) {
  applying = true;
  try { for (const st of db.stores) { await db.clear(st); await db.putMany(st, data[st] || []); } } finally { applying = false; }
  if (data.course && !settings.get().course) settings.set({ course: data.course });
}
const isEmpty = async () => !(await db.all('courses')).length;

async function push(force = false) {
  const st = state();
  setState({ dirty: false }); // o que mudar durante o envio marca de novo e vai no próximo
  let r;
  try { r = await api('/sync', { method: 'PUT', body: { base: st.version || '', force, device: navigator.platform || '', data: await snapshot() } }); } catch (e) { setState({ dirty: true }); throw e; }
  setState({ version: r.version, at: Date.now() });
}

// Baixa se o outro aparelho mudou; envia se este mudou; se os dois mudaram, pergunta.
export function syncNow({ quiet = true } = {}) {
  if (!serverOn()) return Promise.resolve(false);
  if (busy) return busy;
  busy = (async () => {
    clearTimeout(timer);
    try { return await once(); } catch (e) { if (e.status === 409) return await once(); throw e; } // o outro aparelho enviou no meio
  })().catch((e) => { if (!quiet) throw e; console.warn('sync:', e.message); return false; }).finally(() => { busy = null; });
  return busy;
}
async function once() {
  {
    const st = state();
    const remote = await api('/sync' + (st.version ? '?v=' + st.version : ''));
    if (remote.same || !remote.version) {
      if (st.dirty || !remote.version) await push();
      else setState({ at: Date.now() });
      return true;
    }
    // O servidor tem uma versão diferente da última que este aparelho viu.
    const localChanged = st.dirty || (!st.version && !(await isEmpty()));
    if (!localChanged || confirm(`Os dados mudaram no outro aparelho${st.version ? ' e também neste' : ''}.\n\nOK = usar os dados do servidor (última mudança: ${new Date(remote.updated).toLocaleString('pt-BR')}).\nCancelar = manter os deste aparelho e enviá-los.`)) {
      await apply(remote.data || {});
      setState({ version: remote.version, dirty: false, at: Date.now() });
      onApplied();
    } else {
      await push(true);
    }
    return true;
  }
}

export function resetSync() { localStorage.removeItem(SK); }

// Ao voltar para o app: baixa novidades. Ao sair: envia o que mudou.
document.addEventListener('visibilitychange', () => {
  if (!serverOn()) return;
  if (document.visibilityState === 'visible') syncNow();
  else if (state().dirty) syncNow();
});
addEventListener('online', () => serverOn() && syncNow());
