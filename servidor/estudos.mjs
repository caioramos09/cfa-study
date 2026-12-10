// Servidor do Estudos (uso pessoal), Node 22+, sem dependências. Roda em um contêiner Docker no VPS.
//  - Código de acesso: gerado no primeiro início e mostrado no log (docker logs estudos). Vai no cabeçalho X-Token.
//  - Chave da Anthropic: enviada uma vez pelo app (POST /key); fica só em /data/config.json.
//  - Sincronização: GET/PUT /sync guarda o retrato inteiro dos dados, com versão (conflito → 409).
//  - Geração: PUT /jobs/:id recebe o pedido montado pelo app e o executa aqui, mesmo com o app fechado.
//    GET /jobs/:id devolve o andamento ou o resultado. O mesmo id nunca roda duas vezes.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA = process.env.ESTUDOS_DATA || '/data';
const PORT = +(process.env.PORT || 8080);
const UPSTREAM = process.env.ESTUDOS_UPSTREAM || 'https://api.anthropic.com';
const ORIGINS = (process.env.ESTUDOS_ORIGINS || 'https://caioramos09.github.io').split(',').map((s) => s.trim()).filter(Boolean);
const PARALLEL = 2;
const KEEP_DAYS = 14;
const JOBS = path.join(DATA, 'jobs');
fs.mkdirSync(JOBS, { recursive: true });

// ---------- arquivos ----------
const readJSON = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
function writeJSON(f, v) { const tmp = f + '.tmp' + process.pid; fs.writeFileSync(tmp, JSON.stringify(v)); fs.renameSync(tmp, f); }
const CFG = path.join(DATA, 'config.json');
let cfg = readJSON(CFG, {});
if (!cfg.token) {
  cfg.token = crypto.randomBytes(18).toString('base64url');
  writeJSON(CFG, cfg);
}
console.log(`[estudos] código de acesso: ${cfg.token}`);

// ---------- http ----------
function send(res, code, obj) {
  const body = obj === undefined ? '' : JSON.stringify(obj);
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(body);
}
function cors(req, res) {
  const o = req.headers.origin;
  if (o && (ORIGINS.includes(o) || /^http:\/\/localhost(:\d+)?$/.test(o))) {
    res.setHeader('access-control-allow-origin', o);
    res.setHeader('vary', 'origin');
    res.setHeader('access-control-allow-headers', 'content-type, x-token');
    res.setHeader('access-control-allow-methods', 'GET, PUT, POST, DELETE, OPTIONS');
    res.setHeader('access-control-max-age', '86400');
  }
}
function body(req, limit = 60 * 1024 * 1024) {
  return new Promise((ok, fail) => {
    const parts = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > limit) { fail(Object.assign(new Error('Dados grandes demais.'), { code: 413 })); req.destroy(); } else parts.push(c); });
    req.on('end', () => { try { ok(n ? JSON.parse(Buffer.concat(parts).toString('utf8')) : {}); } catch { fail(Object.assign(new Error('JSON inválido.'), { code: 400 })); } });
    req.on('error', fail);
  });
}
const sameToken = (t) => { const a = Buffer.from(String(t || '')), b = Buffer.from(cfg.token); return a.length === b.length && crypto.timingSafeEqual(a, b); };
let fails = 0, failsAt = 0; // freio contra tentativas de adivinhar o código

const server = http.createServer(async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  const url = new URL(req.url, 'http://x');
  const p = url.pathname.replace(/^\/(cfa-study|estudos)(?=\/|$)/, '').replace(/\/+$/, '') || '/';
  try {
    if (p === '/status') return send(res, 200, { ok: true, app: 'estudos-servidor', v: 1 });
    if (!sameToken(req.headers['x-token'])) {
      if (Date.now() - failsAt > 60000) fails = 0;
      fails++; failsAt = Date.now();
      await new Promise((r) => setTimeout(r, Math.min(5000, fails * 300)));
      return send(res, 401, { error: 'Código de acesso inválido.' });
    }
    if (p === '/me') return send(res, 200, { ok: true, hasKey: !!cfg.anthropicKey });
    if (p === '/key' && req.method === 'POST') {
      const { anthropicKey } = await body(req, 10000);
      if (!/^sk-ant-[\w-]{20,}$/.test(String(anthropicKey || '').trim())) return send(res, 400, { error: 'Chave inválida (começa com sk-ant-).' });
      cfg.anthropicKey = anthropicKey.trim(); writeJSON(CFG, cfg);
      return send(res, 200, { ok: true });
    }
    if (p === '/sync') return await sync(req, res);
    const m = p.match(/^\/jobs\/([\w-]{6,80})$/);
    if (m && req.method === 'PUT') return await putJob(req, res, m[1]);
    if (m && req.method === 'GET') { const j = readJSON(jobFile(m[1])); return j ? send(res, 200, view(j)) : send(res, 404, { error: 'Tarefa não encontrada.' }); }
    return send(res, 404, { error: 'Rota não encontrada.' });
  } catch (e) {
    send(res, e.code >= 400 && e.code < 600 ? e.code : 500, { error: e.message });
  }
});

// ---------- sincronização ----------
const SYNC = path.join(DATA, 'sync.json');
async function sync(req, res) {
  const cur = readJSON(SYNC, { version: '', updated: 0, data: null });
  if (req.method === 'GET') {
    if (url(req).searchParams.get('v') === cur.version) return send(res, 200, { version: cur.version, updated: cur.updated, same: true });
    return send(res, 200, cur);
  }
  if (req.method === 'PUT') {
    const b = await body(req);
    if (!b.data || typeof b.data !== 'object') return send(res, 400, { error: 'Sem dados.' });
    if (cur.version && b.base !== cur.version && !b.force) return send(res, 409, { error: 'Os dados mudaram em outro aparelho.', version: cur.version, updated: cur.updated });
    const next = { version: crypto.randomBytes(8).toString('hex'), updated: Date.now(), device: String(b.device || '').slice(0, 60), data: b.data };
    writeJSON(SYNC, next);
    return send(res, 200, { version: next.version, updated: next.updated });
  }
  send(res, 405, { error: 'Método não permitido.' });
}
const url = (req) => new URL(req.url, 'http://x');

// ---------- tarefas de geração ----------
const jobFile = (id) => path.join(JOBS, id + '.json');
const view = (j) => ({ id: j.id, status: j.status, chars: live.get(j.id) ?? j.chars ?? 0, text: j.status === 'done' ? j.text : undefined, stop: j.stop, error: j.error, created: j.created, finished: j.finished });
async function putJob(req, res, id) {
  const old = readJSON(jobFile(id));
  if (old) return send(res, 200, view(old)); // mesmo id: não roda de novo
  if (!cfg.anthropicKey) return send(res, 409, { error: 'O servidor ainda não tem a chave da API. Coloque-a nos ajustes do app.' });
  const b = await body(req, 2 * 1024 * 1024);
  if (!b.request || typeof b.request !== 'object' || !b.request.model) return send(res, 400, { error: 'Pedido inválido.' });
  const j = { id, status: 'queued', created: Date.now(), request: b.request, betas: Array.isArray(b.betas) ? b.betas.map(String) : [] };
  writeJSON(jobFile(id), j);
  pump();
  send(res, 200, view(j));
}

const live = new Map(); // id → caracteres recebidos (sem gravar em disco a cada pedaço)
let running = 0;
function pump() {
  while (running < PARALLEL) {
    const next = fs.readdirSync(JOBS).filter((f) => f.endsWith('.json')).map((f) => readJSON(path.join(JOBS, f))).filter((j) => j?.status === 'queued' && !live.has(j.id)).sort((a, b) => a.created - b.created)[0];
    if (!next) return;
    running++; live.set(next.id, 0);
    run(next).finally(() => { running--; live.delete(next.id); pump(); });
  }
}
async function run(j) {
  j.status = 'running'; j.started = Date.now(); writeJSON(jobFile(j.id), j);
  let last = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
    try {
      const out = await anthropic(j);
      Object.assign(j, { status: 'done', text: out.text, stop: out.stop, chars: out.text.length, finished: Date.now() });
      delete j.request; writeJSON(jobFile(j.id), j);
      return;
    } catch (e) {
      last = e;
      if (!e.retry) break;
    }
  }
  Object.assign(j, { status: 'error', error: last?.message || 'Erro desconhecido.', finished: Date.now() });
  delete j.request; writeJSON(jobFile(j.id), j);
}
async function anthropic(j) {
  const headers = { 'content-type': 'application/json', 'x-api-key': cfg.anthropicKey, 'anthropic-version': '2023-06-01' };
  if (j.betas.length) headers['anthropic-beta'] = j.betas.join(',');
  let r;
  try {
    r = await fetch(UPSTREAM + '/v1/messages', { method: 'POST', headers, body: JSON.stringify({ ...j.request, stream: true }), signal: AbortSignal.timeout(20 * 60 * 1000) });
  } catch (e) { throw Object.assign(new Error('Sem conexão do servidor com a IA: ' + e.message), { retry: true }); }
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    let msg = t; try { msg = JSON.parse(t).error?.message || t; } catch { /* texto puro */ }
    const nice = r.status === 401 ? 'Chave da API inválida no servidor. Troque nos ajustes.' : r.status === 403 ? 'A chave do servidor não tem acesso a este modelo.' : r.status === 400 ? 'A API recusou o pedido: ' + msg.slice(0, 200) : `Erro da API (${r.status}): ${msg.slice(0, 200)}`;
    throw Object.assign(new Error(nice), { retry: r.status === 429 || r.status >= 500 });
  }
  // Lê o streaming (SSE) e junta o texto.
  const dec = new TextDecoder();
  let buf = '', text = '', stop = null;
  for await (const chunk of r.body) {
    buf += dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const ev = buf.slice(0, i); buf = buf.slice(i + 2);
      const line = ev.split('\n').find((l) => l.startsWith('data:'));
      if (!line) continue;
      let d; try { d = JSON.parse(line.slice(5)); } catch { continue; }
      if (d.type === 'content_block_delta' && d.delta?.type === 'text_delta') { text += d.delta.text; live.set(j.id, text.length); }
      else if (d.type === 'message_delta' && d.delta?.stop_reason) stop = d.delta.stop_reason;
      else if (d.type === 'error') throw Object.assign(new Error('Erro da API: ' + (d.error?.message || 'desconhecido')), { retry: /overload|api_error/.test(d.error?.type || '') });
    }
  }
  if (!stop) throw Object.assign(new Error('A resposta da IA foi interrompida.'), { retry: true });
  return { text, stop };
}
// Ao iniciar: o que estava rodando volta para a fila; apaga tarefas antigas.
for (const f of fs.readdirSync(JOBS)) {
  const fp = path.join(JOBS, f), j = readJSON(fp);
  if (!j) continue;
  if (Date.now() - (j.created || 0) > KEEP_DAYS * 86400000) { fs.rmSync(fp, { force: true }); continue; }
  if (j.status === 'running') { j.status = 'queued'; writeJSON(fp, j); }
}
pump();
server.listen(PORT, () => console.log(`[estudos] ouvindo na porta ${PORT}`));
