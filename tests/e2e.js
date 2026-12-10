// Teste de ponta a ponta do Estudos (iPhone simulado, IA simulada). Rodar: OUT_DIR=<pasta> node tests/e2e.js
const { chromium, devices } = require('playwright');
const path = require('path');
const http = require('http');
const fs = require('fs');
const ROOT = path.resolve(__dirname, '..');
const OUT = process.env.OUT_DIR || require('os').tmpdir();
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.woff2': 'font/woff2' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(8765);

const fails = [];
const check = (ok, msg) => { console.log((ok ? '✔ ' : '✘ ') + msg); if (!ok) fails.push(msg); };

const lesson = {
  summary: 'O valor do dinheiro no tempo liga fluxos de caixa de datas diferentes.',
  sections: [
    { heading: 'A ideia central', blocks: [{ kind: 'p', text: 'Um real hoje vale mais que um real amanhã. A **taxa de desconto** mede isso. <img src=x onerror=alert(1)>', items: [], latex: '' }, { kind: 'list', text: 'Três fatores:', items: ['Taxa', 'Prazo', 'Valor futuro'], latex: '' }] },
    { heading: 'A fórmula', blocks: [{ kind: 'formula', text: 'PV é o valor presente; r, a taxa; N, os períodos.', items: [], latex: 'PV = \\frac{FV}{(1+r)^N}' }, { kind: 'example', text: 'PV de 110 em 1 ano a 10%: \\(110/1{,}1 = 100\\).', items: [], latex: '' }] },
    { heading: 'Cuidados', blocks: [{ kind: 'note', text: 'Não misture taxa anual com período mensal.', items: [], latex: '' }] },
  ],
  key_points: ['PV cai quando a taxa sobe.'], common_mistakes: ['Usar a taxa anual em períodos mensais.'],
};
const drill = (n) => ({
  micros: [0, 1, 2].map((i) => ({ title: `Ideia ${i}`, points: ['PV = FV/(1+r)^N', 'Taxa maior, PV menor'], question: `Pergunta ${i}: o que acontece com o PV quando a taxa sobe?`, answer: 'Cai.' })),
  questions: [0, 1, 2, 3, 4, 5].map((i) => ({ stem: `Q${i}: PV de 110 em 1 ano a 10% é mais próximo de:`, options: ['90,9', '100', '121', '99', '110'].slice(0, n), correct: 1, explanation: '110/1,1 = 100.', difficulty: 'easy' })),
});
let failNext = 0;
function answerFor(body) {
  const sc = body.output_config.format.schema;
  if (sc.properties.ok) return { ok: true };
  if (sc.properties.topics) return { topics: ['Gramática', 'Lógica', 'Retórica'] };
  if (sc.properties.sections) return lesson;
  if (sc.properties.micros) return { micros: drill(4).micros };
  if (sc.properties.questions) return { questions: drill(+((body.system.match(/exactly (\d) "options"/) || [])[1] || 4)).questions };
  return {};
}
function sse(text) {
  const ev = (t, d) => `event: ${t}\ndata: ${JSON.stringify(d)}\n\n`;
  return ev('message_start', { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 1 } } })
    + ev('content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } })
    + [0, 1, 2, 3].map((k) => ev('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: text.slice(Math.floor(k * text.length / 4), Math.floor((k + 1) * text.length / 4)) } })).join('')
    + ev('content_block_stop', { type: 'content_block_stop', index: 0 })
    + ev('message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 100 } })
    + ev('message_stop', { type: 'message_stop' });
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  let expect401 = false;
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !(expect401 && m.text().includes('401'))) errors.push('console: ' + m.text()); });
  const bodies = [];
  await page.route('https://api.anthropic.com/**', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    const body = JSON.parse(route.request().postData());
    bodies.push({ body, headers: route.request().headers() });
    if (failNext > 0) { failNext--; return route.fulfill({ status: 401, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }) }); }
    await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' }, body: sse(JSON.stringify(answerFor(body))) });
  });
  await page.route('http://localhost:8765/seed', (r) => r.fulfill({ status: 200, headers: { 'content-type': 'text/html' }, body: '<!doctype html><title>seed</title>' }));
  page.on('dialog', (d) => d.accept());
  const idb = (fn, arg) => page.evaluate(async ([src, a]) => {
    const req = indexedDB.open('estudos2'); await new Promise((r) => { req.onsuccess = r; });
    const d = req.result; const all = (st) => new Promise((r) => { const q = d.transaction(st).objectStore(st).getAll(); q.onsuccess = () => r(q.result); });
    try { return await (0, eval)(src)(all, a); } finally { d.close(); }
  }, [fn.toString(), arg]);
  const waitTitle = (t) => page.waitForFunction((x) => document.querySelector('h1')?.textContent.includes(x), t, { timeout: 15000 });

  // ---- 1. Dados do app antigo (mesmo endereço) ----
  await page.goto('http://localhost:8765/seed');
  await page.evaluate(async () => {
    const req = indexedDB.open('cfa-study', 2);
    req.onupgradeneeded = () => {
      const d = req.result; // mesmo formato do app antigo (lojas e índices)
      const ix = { exams: [], docs: [], blocks: ['docId', 'topic', 'status'], cards: ['blockId', 'topic', 'due'], questions: ['blockId', 'topic'], log: ['ts'] };
      for (const [n, list] of Object.entries(ix)) { const st = d.createObjectStore(n, { keyPath: 'id', autoIncrement: n === 'log' }); for (const i of list) st.createIndex(i, i); }
    };
    await new Promise((r) => { req.onsuccess = r; });
    const d = req.result; const t = d.transaction('exams', 'readwrite');
    t.objectStore('exams').put({ id: 'e1', name: 'CFA Level II', lang: 'en', format: 'itemset', options: 3, secsPerQ: 90, examDate: '2027-05-20', createdAt: 1, topics: [{ code: 'QM', name: 'Quantitative Methods', weight: 10 }, { code: 'FI', name: 'Fixed Income', weight: 10 }] });
    t.objectStore('exams').put({ id: 'e2', name: 'Livro do Trivium', lang: 'pt', format: 'mcq', options: 4, secsPerQ: 120, createdAt: 2, topics: [{ code: 'G', name: 'Gramática', weight: 50 }, { code: 'L', name: 'Lógica', weight: 50 }] });
    await new Promise((r) => { t.oncomplete = r; }); d.close();
  });
  await page.goto('http://localhost:8765/');
  await waitTitle('Bem-vindo');
  check((await page.textContent('main')).includes('Seus cursos do app antigo'), 'primeiro uso: oferece importar os cursos do app antigo');
  await page.screenshot({ path: path.join(OUT, 'v2-1-onboarding.png'), fullPage: true });
  await page.click('[data-act=importold]');
  await page.waitForSelector('.trow');
  const c1 = await idb(async (all) => ({ courses: await all('courses'), topics: await all('topics') }));
  check(c1.courses.length === 2 && c1.courses.find((c) => c.name === 'CFA Level II').track === 'CFA' && c1.topics.length === 4, 'importa cursos e tópicos do app antigo (trilha CFA detectada)');

  // ---- 2. Chave da API ----
  await page.click('.gear');
  await waitTitle('Ajustes');
  await page.fill('#k', 'sk-ant-test');
  await page.click('[data-act=save]');
  await page.click('[data-act=test]');
  await page.waitForFunction(() => document.getElementById('toast').textContent.includes('Chave OK'));
  check(true, 'ajustes: salvar e testar a chave');

  // ---- 3. Trilha CFP separada do CFA (modelo pronto) ----
  await page.selectOption('.pick', '__new');
  await waitTitle('Novo curso');
  await page.click('[data-act=tpl][data-k=cfp]');
  check((await page.inputValue('#c-topics')).split('\n').length === 6 && (await page.inputValue('#c-track')) === 'CFP', 'modelo CFP preenche trilha e 6 tópicos');
  await page.click('[data-act=save]');
  await waitTitle('CFP (Planejar)');
  const groups = await page.$$eval('.pick optgroup', (g) => g.map((x) => x.label + ':' + [...x.querySelectorAll('option')].map((o) => o.textContent).join('|')));
  check(groups.some((g) => g.startsWith('CFA:') && g.includes('CFA Level II')) && groups.some((g) => g === 'CFP:CFP (Planejar)'), `trilhas separadas no seletor (${groups.join(' · ')})`);
  check((await page.$$('.trow')).length === 6 && !(await page.textContent('main')).includes('Quantitative'), 'curso CFP mostra só os tópicos dele');
  await page.screenshot({ path: path.join(OUT, 'v2-2-aulas.png'), fullPage: true });

  // ---- 4. Gerar cada parte separadamente, anotações e leitura ----
  check((await page.textContent('[data-act=bulk][data-k=micros]')).includes('(6)'), 'botão para gerar micro-aulas de todos os tópicos');
  await page.click('.trow');
  await page.waitForSelector('.parts');
  await page.click('details.sub summary');
  await page.fill('#t-src', 'Material: valor presente e taxa de desconto. '.repeat(20));
  await page.click('[data-act=gen][data-k=micros]');
  await page.waitForSelector('.parts a[href^="#/micro/"]', { timeout: 20000 });
  check(!bodies.some((b) => b.body.output_config.format.schema.properties.sections) && !!(await page.$('[data-act=gen][data-k=lesson]')) && !(await page.$('.parts a[href^="#/ler/"]')), 'gera só as micro-aulas, sem a aula');
  const microReq = bodies.find((b) => b.body.output_config.format.schema.properties.micros);
  check(microReq.body.messages[0].content.includes('<source') && !microReq.body.output_config.format.schema.properties.questions, 'micro-aulas usam o material e vêm num pedido próprio');
  await page.fill('#t-notes', 'Lembrar: PV cai quando a taxa sobe.');
  await page.waitForFunction(() => document.getElementById('notes-st')?.textContent.includes('Salvo'));
  await page.click('[data-act=genmissing]');
  await page.waitForSelector('.parts a[href^="#/ler/"]', { timeout: 20000 });
  await page.waitForFunction(() => document.querySelector('.parts')?.textContent.includes('questões para os simulados'), null, { timeout: 20000 });
  check((await page.inputValue('#t-notes')).includes('PV cai'), 'anotação salva e mantida após gerar');
  const qReq = bodies.find((b) => b.body.output_config.format.schema.properties.questions);
  check(qReq.body.system.includes('exactly 4 "options"'), 'questões com o nº de alternativas do curso (4 no CFP)');
  await page.screenshot({ path: path.join(OUT, 'v2-3-topico.png'), fullPage: true });
  await page.click('.parts a[href^="#/ler/"]');
  await page.waitForSelector('article.lesson');
  const art = await page.textContent('article.lesson');
  check(art.includes('A ideia central') && art.includes('Para levar') && art.includes('Erros comuns') && !!(await page.$('nav.toc')), 'aula completa com seções, sumário, pontos-chave e erros comuns');
  check((await page.$$('article .katex')).length >= 2 && !(await page.$('article img')) && (await page.$$eval('article b', (e) => e.map((x) => x.textContent))).includes('taxa de desconto'), 'fórmulas desenhadas, negrito permitido e HTML da IA escapado');
  const lessonReq = bodies.find((b) => b.body.output_config.format.schema.properties.sections);
  check(lessonReq.body.messages[0].content.includes('<source') && lessonReq.body.messages[0].content.includes('Brazilian Portuguese') && lessonReq.body.fallbacks === 'default', 'pedido da aula leva o material, o idioma e a troca automática de modelo');
  await page.click('[data-act=read]');
  await page.waitForFunction(() => document.querySelector('.done')?.textContent.includes('Lida em'));
  check(true, 'marcar aula como lida');
  await page.goto('http://localhost:8765/#/notas');
  await waitTitle('Minhas anotações');
  check((await page.textContent('main')).includes('PV cai quando a taxa sobe'), 'página com todas as anotações do curso');
  await page.goto('http://localhost:8765/#/aulas');
  await page.waitForSelector('.chips');
  check((await page.textContent('.topics li')).includes('3 micro-aulas') && (await page.textContent('[data-act=bulk][data-k=micros]')).includes('(5)'), 'lista mostra o que cada tópico já tem');

  // ---- 5. Micro-aulas: pergunta → resposta → nota ----
  await page.click('#tabs a[data-tab=micro]');
  await waitTitle('Micro-aulas');
  check((await page.textContent('.hero .big')).trim() === '3', 'micro-aulas do tópico gerado estão para revisar hoje');
  check((await page.textContent('.goal')).includes('Meta do dia: 0 de 20') && !!(await page.$('.goal svg.ring')), 'meta do dia (0/20) com anel de progresso');
  await page.click('[data-act=start]');
  await page.waitForSelector('[data-act=show]');
  check((await page.textContent('.flash')).includes('Pergunta') && !(await page.$('.ans')), 'revisão mostra a pergunta antes da resposta');
  check(!!(await page.$('.playcard .tier.t-new')) && (await page.getAttribute('.playcard', 'style')).includes('--mc'), 'micro-aula aparece como carta do módulo (nível "Nova")');
  await page.click('[data-act=show]');
  await page.screenshot({ path: path.join(OUT, 'v2-4-micro.png'), fullPage: true });
  await page.click('[data-act=grade][data-g="1"]');
  for (let i = 0; i < 8; i++) {
    await page.waitForSelector('[data-act=show], .hero');
    if (!(await page.$('[data-act=show]'))) break;
    await page.click('[data-act=show]'); await page.click('[data-act=grade][data-g="3"]');
  }
  await page.waitForSelector('.end');
  const endTxt = await page.textContent('main');
  check(endTxt.includes('4 revisão(ões)') && endTxt.includes('Faltam 16 para a meta'), '"não lembrei" volta na mesma sessão; resumo com a meta do dia');
  check((await page.textContent('.card.badge.new')).includes('Primeiro passo') && endTxt.includes('subiram de nível'), 'conquista nova aparece no fim da sessão; cartas sobem de nível');
  await page.screenshot({ path: path.join(OUT, 'v2-4b-fim-sessao.png'), fullPage: true });

  // ---- 6. Simulado ----
  await page.click('#tabs a[data-tab=sim]');
  await waitTitle('Simulados');
  await page.selectOption('#s-n', '5');
  await page.click('[data-act=start]');
  await page.waitForSelector('#clock');
  await page.screenshot({ path: path.join(OUT, 'v2-5-sim.png'), fullPage: true });
  for (let i = 0; i < 5; i++) {
    await page.locator('[data-act=ans]').nth(i < 3 ? 1 : 0).click();
    if (await page.$('[data-act=next]')) await page.click('[data-act=next]'); else await page.click('[data-act=finish]');
  }
  await page.waitForSelector('.hero .big');
  check((await page.textContent('.hero .big')).trim() === '60%' && (await page.$$('details.corr')).length === 5, 'simulado: nota, por tópico e correção');
  await page.click('#tabs a[data-tab=sim]');
  await waitTitle('Simulados');
  check((await page.textContent('label:has(#s-wrong)')).includes('(2)'), 'opção "só as que errei" com as 2 erradas');

  // ---- 7. Progresso ----
  await page.click('#tabs a[data-tab=prog]');
  await waitTitle('Trilha');
  check((await page.$$('.station')).length === 6 && (await page.$$('.station:first-child .stars i.on')).length === 2, 'trilha com 6 módulos; módulo 1 com 2 estrelas (revisado + memória)');
  check((await page.$$('.badge.ok')).length >= 1 && (await page.textContent('.badges')).includes('Primeiro passo'), 'conquistas na trilha');
  await page.click('.station:first-child [data-act=challenge]');
  await page.waitForSelector('#clock');
  check((await page.textContent('main')).includes('Desafio · 1 de 6'), 'desafio do módulo abre um mini-simulado do módulo');
  for (let i = 0; i < 6; i++) {
    await page.locator('[data-act=ans]').nth(1).click();
    if (await page.$('[data-act=next]')) await page.click('[data-act=next]'); else await page.click('[data-act=finish]');
  }
  await page.waitForSelector('.win');
  check((await page.textContent('.hero')).includes('100%'), 'desafio com 70%+ dá a terceira estrela');
  await page.click('#tabs a[data-tab=prog]');
  await waitTitle('Trilha');
  check(!!(await page.$('.station.full:first-child')) && (await page.textContent('.badges .badge.ok:has-text("Módulo completo")')).length > 0, 'módulo com 3 estrelas e conquista "Módulo completo"');
  await page.screenshot({ path: path.join(OUT, 'v2-6a-trilha.png'), fullPage: true });
  await page.click('.station:first-child a[href^="#/album/"]');
  await page.waitForSelector('.album');
  check((await page.$$('.pcard')).length === 3 && (await page.$$('.pcard .tier.t-bronze')).length === 3, 'álbum: 3 cartas, todas bronze depois da primeira revisão');
  await page.screenshot({ path: path.join(OUT, 'v2-6b-album.png'), fullPage: true });
  await page.click('#tabs a[data-tab=prog]');
  await waitTitle('Trilha');
  const prog = await page.textContent('main');
  check(prog.includes('1/6') && prog.includes('domínio estimado') && prog.includes('memória') && /\d+%/.test(await page.textContent('.ready .big')), 'progresso: domínio, aulas lidas, memória e simulados por tópico');
  await page.screenshot({ path: path.join(OUT, 'v2-6-progresso.png'), fullPage: true });

  // ---- 8. Trocar de curso: CFA não mistura com CFP ----
  await page.selectOption('.pick', { label: 'CFA Level II' });
  await page.click('#tabs a[data-tab=aulas]');
  await waitTitle('CFA Level II');
  const cfa = await page.textContent('main');
  check(cfa.includes('Quantitative Methods') && !cfa.includes('Planejamento') && cfa.includes('0 aula(s)'), 'CFA Level II tem só os tópicos e o progresso dele');
  await page.click('#tabs a[data-tab=micro]');
  await waitTitle('Micro-aulas');
  check((await page.textContent('.hero .big')).trim() === '0', 'micro-aulas do CFP não aparecem no CFA');

  // ---- 9. Erro de geração aparece no tópico ----
  await page.click('#tabs a[data-tab=aulas]');
  await waitTitle('CFA Level II');
  failNext = 4; expect401 = true;
  await page.click('.trow');
  await page.waitForSelector('[data-act=gen][data-k=lesson]');
  await page.click('[data-act=gen][data-k=lesson]');
  await page.waitForSelector('.part .st.bad', { timeout: 20000 });
  expect401 = false;
  check((await page.textContent('.part .st.bad')).includes('Chave da API inválida'), 'erro de geração aparece com motivo claro');

  // ---- 10. Backup ----
  await page.click('.gear');
  await waitTitle('Ajustes');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=export]')]);
  const bk = path.join(OUT, 'estudos2-backup.json'); await dl.saveAs(bk);
  const bj = JSON.parse(fs.readFileSync(bk, 'utf8'));
  check(bj.app === 'estudos2' && bj.courses.length === 3 && bj.micros.length === 3 && bj.attempts.length === 2, 'backup exporta cursos, micro-aulas, simulado e desafio');
  await page.setInputFiles('input[data-change=import]', bk);
  await page.waitForSelector('.trow');
  check((await idb(async (all) => (await all('courses')).length)) === 3, 'backup importado de volta');

  // ---- 11. App antigo continua acessível ----
  const old = await ctx.newPage();
  old.on('pageerror', (e) => errors.push('pageerror(legado): ' + e.message));
  await old.goto('http://localhost:8765/legado/');
  await old.waitForSelector('h1', { timeout: 15000 });
  check((await old.title()) === 'Estudos' && !!(await old.$('#nav')), 'app antigo abre em /legado/ com os dados de antes');
  await old.close();

  const sw = await page.evaluate(async () => {
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 10000))]);
    if (!reg) return 'sem registro';
    const keys = await caches.keys(); const k = keys.find((x) => x.startsWith('estudos2-'));
    const c = await caches.open(k);
    return [k, !!(await c.match('./vendor/katex/katex.min.js')), !!(await c.match('./js/main.js'))].join(' ');
  });
  check(/^estudos2-v\d+ true true$/.test(sw), `funciona offline: service worker com o app no cache (${sw})`);
  // ---- 12. Servidor pessoal: geração pelo servidor (sobrevive a fechar o app) e sincronização entre aparelhos ----
  let upCalls = 0, slowNext = 0;
  const up = http.createServer((rq, rs) => {
    let b = ''; rq.on('data', (c) => (b += c)); rq.on('end', async () => {
      upCalls++;
      const body = JSON.parse(b);
      if (slowNext) { const ms = slowNext; slowNext = 0; await new Promise((r) => setTimeout(r, ms)); }
      rs.writeHead(200, { 'content-type': 'text/event-stream' }); rs.end(sse(JSON.stringify(answerFor(body))));
    });
  });
  await new Promise((r) => up.listen(8793, r));
  const dataDir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'estudos-e2e-'));
  let srvLog = '';
  const node = require('child_process').spawn(process.execPath, [path.join(__dirname, '../servidor/estudos.mjs')], { env: { ...process.env, ESTUDOS_DATA: dataDir, PORT: '8794', ESTUDOS_UPSTREAM: 'http://localhost:8793' } });
  node.stdout.on('data', (d) => (srvLog += d));
  for (let i = 0; i < 50 && !srvLog.includes('ouvindo'); i++) await new Promise((r) => setTimeout(r, 100));
  const token = srvLog.match(/código de acesso: (\S+)/)[1];
  try {
    await page.goto('http://localhost:8765/#/ajustes');
    await waitTitle('Ajustes');
    await page.fill('#sv-url', 'http://localhost:8794');
    await page.fill('#sv-tk', token);
    await page.click('[data-act=svon]');
    await page.waitForSelector('#sv-k');
    check((await page.textContent('#srv')).includes('Conectado') && (await page.textContent('#srv')).includes('ainda não tem a chave'), 'conecta ao servidor e pede a chave que falta');
    await page.fill('#sv-k', 'sk-ant-servidor-00000000000000000000');
    await page.click('[data-act=svkey]');
    await page.waitForFunction(() => document.getElementById('srv')?.textContent.includes('guardada no servidor'));
    check(!fs.readFileSync(path.join(dataDir, 'sync.json'), 'utf8').includes('sk-ant'), 'dados enviados ao servidor, sem chave nenhuma');

    // Geração pelo servidor; o app é recarregado no meio (como fechar e abrir de novo).
    const direct = bodies.length;
    await page.goto('http://localhost:8765/#/aulas');
    await page.waitForSelector('.trow');
    const tid = await page.$$eval('.trow', (as) => as.find((a) => !/\d+ micro-aulas/.test(a.textContent)).getAttribute('href').split('/').pop());
    await page.goto('http://localhost:8765/#/aula/' + tid);
    await page.waitForSelector('[data-act=gen][data-k=micros]');
    slowNext = 2500;
    await page.click('[data-act=gen][data-k=micros]');
    await page.waitForFunction(() => document.querySelector('.parts .gen'), null, { timeout: 10000 });
    await new Promise((r) => setTimeout(r, 600));
    await page.reload();
    await page.waitForSelector('.parts a[href^="#/micro/"]', { timeout: 20000 });
    check(upCalls === 1 && bodies.length === direct, `micro-aulas geradas pelo servidor; recarregar no meio não gera de novo (${upCalls} pedido)`);

    // Segundo aparelho: conecta e recebe tudo.
    await page.goto('http://localhost:8765/#/ajustes');
    await page.click('[data-act=svsync]');
    await page.waitForFunction(() => document.getElementById('toast').textContent.includes('Sincronizado'));
    const ctx2 = await browser.newContext({ ...devices['iPhone 13'] });
    const p2 = await ctx2.newPage();
    p2.on('pageerror', (e) => errors.push('pageerror(B): ' + e.message));
    p2.on('console', (m) => { if (m.type() === 'error') errors.push('console(B): ' + m.text()); });
    await p2.goto('http://localhost:8765/#/ajustes');
    await p2.waitForSelector('#sv-url');
    await p2.fill('#sv-url', 'http://localhost:8794');
    await p2.fill('#sv-tk', token);
    await p2.click('[data-act=svon]');
    await p2.waitForFunction(() => document.getElementById('srv')?.textContent.includes('guardada no servidor'));
    await p2.goto('http://localhost:8765/#/aula/' + tid);
    await p2.waitForSelector('.parts a[href^="#/micro/"]');
    check(true, 'segundo aparelho conecta e recebe cursos e micro-aulas');
    await p2.fill('#t-notes', 'Nota escrita no Mac');
    await p2.waitForFunction(() => document.getElementById('notes-st')?.textContent.includes('Salvo'));
    await p2.goto('http://localhost:8765/#/ajustes');
    await p2.click('[data-act=svsync]');
    await p2.waitForFunction(() => document.getElementById('toast').textContent.includes('Sincronizado'));
    await page.click('[data-act=svsync]');
    await page.waitForFunction(() => document.getElementById('toast').textContent.includes('Sincronizado'));
    await page.goto('http://localhost:8765/#/aula/' + tid);
    await page.waitForSelector('#t-notes');
    check((await page.inputValue('#t-notes')) === 'Nota escrita no Mac', 'anotação feita no outro aparelho chega aqui');
    await ctx2.close();
  } finally { node.kill(); up.close(); fs.rmSync(dataDir, { recursive: true, force: true }); }

  console.log('ERRORS:', errors);
  if (errors.length) fails.push('erros no console');
  console.log(fails.length ? `FALHOU: ${fails.length}` : 'OK: tudo passou');
  await browser.close(); srv.close();
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
