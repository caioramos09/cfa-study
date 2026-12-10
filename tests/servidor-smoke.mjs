// Teste do servidor (servidor/estudos.mjs) com uma API da Anthropic simulada. Uso: node tests/servidor-smoke.mjs
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudos-srv-'));
let calls = 0, lastHeaders = null, lastBody = null;
const sse = (evs) => evs.map((d) => `event: ${d.type}\ndata: ${JSON.stringify(d)}\n\n`).join('');
const mock = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
    calls++; lastHeaders = req.headers; lastBody = JSON.parse(b);
    if (req.headers['x-api-key'] === 'sk-ant-ruim-000000000000000000000') { res.writeHead(401, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: { message: 'invalid x-api-key' } })); }
    const text = JSON.stringify({ ok: true, echo: lastBody.system });
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.end(sse([{ type: 'message_start', message: {} }, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: text.slice(0, 10) } }, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: text.slice(10) } },
      { type: 'message_delta', delta: { stop_reason: 'end_turn' } }, { type: 'message_stop' }]));
  });
});
await new Promise((r) => mock.listen(8791, r));

let srv, log = '';
async function start() {
  log = '';
  srv = spawn(process.execPath, ['servidor/estudos.mjs'], { env: { ...process.env, ESTUDOS_DATA: dir, PORT: '8792', ESTUDOS_UPSTREAM: 'http://localhost:8791' } });
  srv.stdout.on('data', (d) => (log += d)); srv.stderr.on('data', (d) => (log += d));
  for (let i = 0; i < 50 && !log.includes('ouvindo'); i++) await new Promise((r) => setTimeout(r, 100));
}
await start();
const token = (log.match(/código de acesso: (\S+)/) || [])[1];
const B = 'http://localhost:8792';
const api = async (p, opt = {}, tk = token) => { const r = await fetch(B + p, { ...opt, headers: { 'content-type': 'application/json', 'x-token': tk, origin: 'https://caioramos09.github.io', ...(opt.headers || {}) } }); return { s: r.status, h: r.headers, j: await r.json().catch(() => null) }; };
const waitJob = async (id) => { for (let i = 0; i < 100; i++) { const r = await api('/jobs/' + id); if (['done', 'error'].includes(r.j?.status)) return r.j; await new Promise((x) => setTimeout(x, 100)); } return null; };

let fail = 0;
const check = (ok, msg) => { console.log((ok ? '✔ ' : '✘ ') + msg); if (!ok) fail++; };
try {
  check(token && token.length >= 20, 'código de acesso criado e mostrado no log');
  const st = await api('/status', {}, '');
  check(st.s === 200 && st.h.get('access-control-allow-origin') === 'https://caioramos09.github.io', '/status aberto, com CORS para o app');
  check((await api('/me', {}, 'errado')).s === 401, 'código errado é recusado');
  check((await api('/me')).j?.hasKey === false, '/me: servidor ainda sem chave');
  check((await api('/jobs/abcdef123', { method: 'PUT', body: JSON.stringify({ request: { model: 'm' } }) })).s === 409, 'sem chave: geração recusada com aviso');
  check((await api('/key', { method: 'POST', body: JSON.stringify({ anthropicKey: 'oi' }) })).s === 400, 'chave em formato errado é recusada');
  check((await api('/key', { method: 'POST', body: JSON.stringify({ anthropicKey: 'sk-ant-boa-0000000000000000000000' }) })).s === 200 && (await api('/me')).j.hasKey, 'chave salva no servidor');
  check(!JSON.stringify((await api('/me')).j).includes('sk-ant'), 'a chave nunca volta para o app');

  // sincronização
  const g0 = await api('/sync');
  check(g0.s === 200 && g0.j.version === '' && g0.j.data === null, 'sync vazio no início');
  const p1 = await api('/sync', { method: 'PUT', body: JSON.stringify({ base: '', data: { courses: [{ id: 'c1' }] } }) });
  check(p1.s === 200 && p1.j.version, 'envia dados (versão nova)');
  const g1 = await api('/sync');
  check(g1.j.data.courses[0].id === 'c1' && g1.j.version === p1.j.version, 'outro aparelho baixa os mesmos dados');
  check((await api('/sync?v=' + p1.j.version)).j.same === true, 'sem mudança: resposta curta');
  const p2 = await api('/sync', { method: 'PUT', body: JSON.stringify({ base: 'velha', data: { courses: [] } }) });
  check(p2.s === 409 && p2.j.version === p1.j.version, 'conflito detectado quando os dois aparelhos mudaram');
  const p3 = await api('/sync', { method: 'PUT', body: JSON.stringify({ base: 'velha', force: true, data: { courses: [{ id: 'c2' }] } }) });
  check(p3.s === 200 && (await api('/sync')).j.data.courses[0].id === 'c2', 'escolher "manter este aparelho" sobrescreve');

  // geração
  const req = { model: 'claude-opus-5-5', max_tokens: 100, system: 'teste', messages: [{ role: 'user', content: 'oi' }] };
  const j1 = await api('/jobs/job-aaaa-1', { method: 'PUT', body: JSON.stringify({ request: req, betas: ['server-side-fallback-2026-07-01'] }) });
  check(j1.s === 200 && ['queued', 'running'].includes(j1.j.status), 'tarefa de geração aceita');
  const d1 = await waitJob('job-aaaa-1');
  check(d1?.status === 'done' && JSON.parse(d1.text).echo === 'teste' && d1.stop === 'end_turn', 'servidor gera e guarda o resultado');
  check(lastHeaders['x-api-key'] === 'sk-ant-boa-0000000000000000000000' && lastHeaders['anthropic-beta'] === 'server-side-fallback-2026-07-01' && lastBody.stream === true, 'usa a chave do servidor, o beta e streaming');
  const before = calls;
  const again = await api('/jobs/job-aaaa-1', { method: 'PUT', body: JSON.stringify({ request: req }) });
  check(again.j.status === 'done' && calls === before, 'mesmo pedido de novo: devolve o resultado sem gerar outra vez');
  check((await api('/jobs/nao-existe-1')).s === 404, 'tarefa desconhecida: 404');

  // erro de chave
  await api('/key', { method: 'POST', body: JSON.stringify({ anthropicKey: 'sk-ant-ruim-000000000000000000000' }) });
  await api('/jobs/job-bbbb-2', { method: 'PUT', body: JSON.stringify({ request: req }) });
  const d2 = await waitJob('job-bbbb-2');
  check(d2?.status === 'error' && d2.error.includes('Chave da API inválida'), 'erro de chave volta com mensagem clara');

  // reinício do servidor mantém tudo
  srv.kill(); await new Promise((r) => setTimeout(r, 300));
  await start();
  check(log.includes(token), 'código de acesso continua o mesmo após reiniciar');
  check((await api('/jobs/job-aaaa-1')).j?.status === 'done' && (await api('/sync')).j.data.courses[0].id === 'c2', 'resultados e dados sobrevivem ao reinício');
} catch (e) { console.error(e); fail++; }
srv.kill(); mock.close();
fs.rmSync(dir, { recursive: true, force: true });
console.log(fail ? `FALHOU: ${fail}` : 'OK: tudo passou');
process.exit(fail ? 1 : 0);
