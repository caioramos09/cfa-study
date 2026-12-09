// Teste do servidor/api.php com uma Anthropic simulada. Rodar: OUT_DIR=<pasta> node tests/api-smoke.js
const http = require('http'); const { spawn } = require('child_process'); const fs = require('fs'); const path = require('path');
const SDIR = path.join(process.env.OUT_DIR || require('os').tmpdir(), 'apisrv');
fs.rmSync(path.join(SDIR, 'dados'), { recursive: true, force: true }); fs.mkdirSync(SDIR, { recursive: true });
fs.copyFileSync(path.join(__dirname, '../servidor/api.php'), path.join(SDIR, 'api.php'));
let seen = [];
const up = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
    seen.push({ url: req.url, key: req.headers['x-api-key'], beta: req.headers['anthropic-beta'], body: b });
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write('event: message_start\ndata: {"type":"message_start"}\n\n'); setTimeout(() => { res.end('event: message_stop\ndata: {"type":"message_stop"}\n\n'); }, 300);
  });
}).listen(8781);
const php = spawn('php', ['-S', 'localhost:8780', '-t', SDIR], { env: { ...process.env, ESTUDOS_DEV: '1', ESTUDOS_UPSTREAM: 'http://localhost:8781', ESTUDOS_ORIGEM: 'http://localhost:8765' }, stdio: 'ignore' });
const U = 'http://localhost:8780/api.php';
const j = async (p, o = {}) => { const r = await fetch(U + p, o); let t = await r.text(); try { t = JSON.parse(t); } catch {} return [r.status, t]; };
const ok = (c, m) => { console.log((c ? '✔ ' : '✘ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  await new Promise((r) => setTimeout(r, 700));
  let [s, d] = await j('/status'); ok(s === 200 && d.configurado === false, 'status: não configurado');
  [s, d] = await j('/auth/code', { method: 'POST', body: '{"email":"a@b.com"}' }); ok(s === 503, 'sem configuração, recusa');
  [s, d] = await j('/setup', { method: 'POST', body: JSON.stringify({ anthropicKey: 'sk-ant-SERVIDOR', adminEmail: 'admin@x.com' }) }); ok(s === 200, 'setup');
  [s, d] = await j('/setup', { method: 'POST', body: JSON.stringify({ anthropicKey: 'sk-ant-OUTRA', adminEmail: 'z@x.com' }) }); ok(s === 409, 'setup não pode ser refeito');
  ok(!fs.readFileSync(path.join(SDIR, 'dados/.htaccess'), 'utf8').includes('Allow'), 'dados protegidos por .htaccess');
  [s, d] = await j('/auth/code', { method: 'POST', body: '{"email":"aluno@x.com"}' }); ok(s === 200 && /^\d{6}$/.test(d.devCode), 'código gerado');
  let [s2] = await j('/auth/verify', { method: 'POST', body: JSON.stringify({ email: 'aluno@x.com', code: '000000' === d.devCode ? '111111' : '000000' }) }); ok(s2 === 400, 'código errado recusado');
  [s, d] = await j('/auth/verify', { method: 'POST', body: JSON.stringify({ email: 'aluno@x.com', code: d.devCode }) }); ok(s === 200 && d.token.length === 64 && d.admin === false, 'login com código');
  const tok = d.token; const H = { 'X-Session': tok, 'content-type': 'application/json' };
  [s, d] = await j('/me', { headers: H }); ok(s === 200 && d.email === 'aluno@x.com' && d.limite === 300, 'me');
  [s, d] = await j('/anthropic/v1/messages', { method: 'POST' }); ok(s === 401, 'ponte exige login');
  [s, d] = await j('/anthropic/v1/messages', { method: 'POST', headers: H, body: JSON.stringify({ model: 'gpt-x', max_tokens: 10 }) }); ok(s === 400, 'modelo não permitido');
  const t0 = Date.now();
  const r = await fetch(U + '/anthropic/v1/messages', { method: 'POST', headers: { ...H, 'anthropic-beta': 'server-side-fallback-2026-07-01', 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model: 'claude-opus-5-5', max_tokens: 100, stream: true, messages: [] }) });
  const txt = await r.text();
  ok(r.status === 200 && r.headers.get('content-type').includes('event-stream') && txt.includes('message_stop'), 'ponte devolve o streaming');
  ok(seen.at(-1).key === 'sk-ant-SERVIDOR' && seen.at(-1).beta === 'server-side-fallback-2026-07-01' && seen.at(-1).url === '/v1/messages', 'usa a chave do servidor e repassa o beta');
  [s, d] = await j('/me', { headers: H }); ok(d.usoHoje === 1, 'uso contado');
  [s, d] = await j('/anthropic/v1/messages/batches', { method: 'POST', headers: H, body: JSON.stringify({ requests: [{ custom_id: 'a', params: { model: 'claude-opus-5-5', max_tokens: 100 } }, { custom_id: 'b', params: { model: 'claude-opus-5-5', max_tokens: 100 } }] }) });
  [s, d] = await j('/me', { headers: H }); ok(d.usoHoje === 3, 'lote conta 1 por pedido');
  [s, d] = await j('/sync?meta=1', { headers: H }); ok(s === 200 && d.version === '', 'sync vazio');
  [s, d] = await j('/sync', { method: 'PUT', headers: { ...H, 'X-Base-Version': '' }, body: JSON.stringify({ app: 'cfa-study', syncedAt: '111', exams: [] }) }); ok(s === 200 && d.version === '111', 'sync envia');
  [s, d] = await j('/sync', { method: 'PUT', headers: { ...H, 'X-Base-Version': '000' }, body: JSON.stringify({ app: 'cfa-study', syncedAt: '222' }) }); ok(s === 409, 'sync conflito');
  [s, d] = await j('/auth/logout', { method: 'POST', headers: H }); [s, d] = await j('/me', { headers: H }); ok(s === 401, 'logout encerra a sessão');
  php.kill(); up.close();
})().catch((e) => { console.error(e); php.kill(); up.close(); process.exit(1); });
