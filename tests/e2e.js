// Teste de ponta a ponta (iPhone simulado, IA simulada). Rodar: node tests/e2e.js  (requer playwright)
const { chromium, devices } = require('playwright');
const path = require('path');
const http = require('http');
const fs = require('fs');
const ROOT = path.resolve(__dirname, '..');
const OUT = process.env.OUT_DIR || require('os').tmpdir();
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(8765);

const gen = {
  title: 'Time Value of Money', los: ['calculate the present value of a cash flow'],
  summary: ['PV = FV/(1+r)^n', 'Higher rates lower PV'], key_concepts: [{ term: 'Discount rate', explanation: 'Rate used to discount.' }],
  formulas: [{ name: 'PV', formula: 'PV = FV / (1 + r)^N', variables: 'r = rate, N = periods' }],
  exam_traps: ['Mixing annual and periodic rates'], mnemonic: 'Money today > money tomorrow', recall_prompt: 'Explain why PV falls when r rises.',
  cards: [{ type: 'qa', front: 'What happens to PV when r rises?', back: 'It falls.' }, { type: 'cloze', front: 'PV = FV / (1 + r)^____', back: 'N' }, { type: 'formula', front: 'PV of 110 in 1y at 10%?', back: '100' }],
  mcqs: [0, 1, 2, 3].map((i) => ({ stem: `Q${i}: PV of 110 in one year at 10% is closest to:`, options: ['90.9', '100.0', '121.0'], correct: 1, explanation: '110/1.1 = 100.', difficulty: 'easy' })),
};
function sse(text) {
  const ev = (t, d) => `event: ${t}\ndata: ${JSON.stringify(d)}\n\n`;
  return ev('message_start', { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 1 } } })
    + ev('content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } })
    + ev('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } })
    + ev('content_block_stop', { type: 'content_block_stop', index: 0 })
    + ev('message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 100 } })
    + ev('message_stop', { type: 'message_stop' });
}

(async () => {
  const browser = await chromium.launch();
  const p0 = await browser.newPage();
  const para = 'The time value of money establishes the equivalence between cash flows occurring on different dates. ';
  let html = '';
  for (let i = 1; i <= 12; i++) html += `<div style="page-break-after:always"><h2>${i % 4 === 1 ? 'LEARNING MODULE ' + i : 'Section ' + i}</h2><p>${para.repeat(40)}</p><small>© CFA Institute. For candidate use only.</small></div>`;
  await p0.setContent(html); await p0.pdf({ path: path.join(OUT, 'sample.pdf') }); await p0.close();

  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  const apiBodies = [];
  await page.route('https://api.anthropic.com/**', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    const body = JSON.parse(route.request().postData());
    apiBodies.push({ url: route.request().url(), headers: route.request().headers(), body });
    const text = body.output_config?.format ? JSON.stringify(gen) : 'OK';
    await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' }, body: sse(text) });
  });
  page.on('dialog', (d) => d.accept());
  await page.goto('http://localhost:8765/');
  await page.waitForSelector('h1');
  await page.screenshot({ path: path.join(OUT, '1-today.png') });

  await page.click('#nav a[data-tab=settings]');
  await page.waitForSelector('#s-key');
  await page.fill('#s-key', 'sk-ant-test');
  await page.fill('#s-date', '2027-05-20');
  await page.click('[data-act=save]');
  await page.click('[data-act=test]');
  await page.waitForTimeout(1000);
  console.log('toast after test:', await page.textContent('#toast'));

  await page.click('#nav a[data-tab=library]');
  await page.waitForSelector('#up-topic');
  await page.selectOption('#up-topic', 'QM');
  await page.setInputFiles('#up-file', path.join(OUT, 'sample.pdf'));
  await page.waitForFunction(() => document.querySelectorAll('.item').length > 0 && ![...document.querySelectorAll('.ico')].some((e) => /⏳|⚙️|⚪/.test(e.textContent)), null, { timeout: 30000 });
  await page.waitForTimeout(500);
  console.log('blocks:', await page.$$eval('.item b', (els) => els.map((e) => e.textContent)));
  await page.screenshot({ path: path.join(OUT, '2-library.png'), fullPage: true });

  await page.click('.item');
  await page.waitForSelector('.steps');
  await page.screenshot({ path: path.join(OUT, '3-pretest.png'), fullPage: true });
  await page.locator('.q').nth(0).locator('.opt').nth(0).click();
  await page.locator('.q').nth(1).locator('.opt').nth(1).click();
  await page.click('[data-act=next]');
  await page.screenshot({ path: path.join(OUT, '4-lesson.png'), fullPage: true });
  await page.click('[data-act=next]');
  await page.fill('#recall', 'PV falls when rates rise');
  await page.click('[data-act=compare]');
  await page.click('[data-act=next]');
  await page.locator('.q').nth(0).locator('.opt').nth(1).click();
  await page.locator('.q').nth(1).locator('.opt').nth(2).click();
  await page.click('[data-act=next]');
  console.log('done:', await page.textContent('.hero'));

  await page.evaluate(async () => {
    const req = indexedDB.open('cfa-study');
    await new Promise((r) => { req.onsuccess = r; });
    const db = req.result; const tx = db.transaction('cards', 'readwrite'); const st = tx.objectStore('cards');
    const all = await new Promise((r) => { const q = st.getAll(); q.onsuccess = () => r(q.result); });
    for (const c of all) if (c.active) { c.due = Date.now() - 1000; st.put(c); }
    await new Promise((r) => { tx.oncomplete = r; });
  });
  await page.goto('http://localhost:8765/#/');
  await page.waitForSelector('[data-act=review]');
  console.log('today review count:', await page.textContent('.big'));
  await page.screenshot({ path: path.join(OUT, '5-today2.png'), fullPage: true });
  await page.click('[data-act=review]');
  const muts = await page.evaluate(() => new Promise(r => { let n=0; const o=new MutationObserver(()=>n++); o.observe(document.getElementById('app'),{childList:true}); setTimeout(()=>{o.disconnect(); r(n)},1500); }));
  console.log('re-renders in 1.5s:', muts, await page.evaluate(()=>location.hash));
  await page.click('.flash');
  await page.screenshot({ path: path.join(OUT, '6-review.png') });
  for (let i = 0; i < 10; i++) { if (!(await page.locator('[data-act=grade][data-g="3"]').count())) break; await page.locator('[data-act=grade][data-g="3"]').click(); await page.waitForSelector('.grade', { state: 'detached' }); if (await page.locator('.flash').count()) await page.locator('.flash').click(); }
  console.log('review end:', (await page.textContent('main')).trim().slice(0, 80));

  await page.click('#nav a[data-tab=mock]');
  await page.waitForSelector('#mk-n');
  await page.selectOption('#mk-n', '10');
  await page.click('[data-act=start]');
  await page.waitForSelector('.opt');
  await page.screenshot({ path: path.join(OUT, '7-mock.png') });
  for (let i = 0; i < 12; i++) {
    await page.locator('.opt').nth(i % 3).click();
    const n = await page.$('[data-act=nextq]'); if (n) await n.click(); else { await page.click('[data-act=finish]'); break; }
  }
  await page.waitForSelector('.hero');
  console.log('mock:', await page.textContent('.hero'));
  await page.click('#nav a[data-tab=progress]');
  await page.waitForSelector('.stats');
  await page.screenshot({ path: path.join(OUT, '8-progress.png'), fullPage: true });
  await page.goto('http://localhost:8765/#/');
  await page.waitForSelector('h1');
  console.log('error log present:', !!(await page.$('[data-act=errors]')));

  const b = apiBodies.find((x) => x.body.output_config?.format);
  console.log('api calls:', apiBodies.length, 'url:', b.url, 'model:', b.body.model, 'fallbacks:', b.body.fallbacks, 'beta hdr:', b.headers['anthropic-beta'], 'browser hdr:', b.headers['anthropic-dangerous-direct-browser-access']);
  console.log('source chars sent:', b.body.messages[0].content.length, 'footer stripped:', !b.body.messages[0].content.includes('CFA Institute. For'));
  const sw = await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()));
  console.log('sw registered:', sw);
  console.log('ERRORS:', errors);
  await browser.close(); srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
