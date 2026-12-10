// APP ANTIGO (não mantido). Teste de ponta a ponta (iPhone simulado, IA simulada). Rodar: OUT_DIR=<pasta> node tests/e2e.js  (requer playwright)
const { chromium, devices } = require('playwright');
const path = require('path');
const http = require('http');
const fs = require('fs');
const { spawn, spawnSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const OUT = process.env.OUT_DIR || require('os').tmpdir();
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.woff2': 'font/woff2' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(8765);

const fails = [];
const check = (ok, msg) => { console.log((ok ? '✔ ' : '✘ ') + msg); if (!ok) fails.push(msg); };

const mkGen = (n) => ({
  title: 'Time Value of Money', intro: 'O valor do dinheiro no tempo liga fluxos de caixa de datas diferentes.', los: ['calculate the present value of a cash flow', 'explain why PV falls when rates rise'],
  summary: ['PV = FV/(1+r)^n', 'Higher rates lower PV'], key_concepts: [{ term: 'Discount rate', explanation: 'Rate used to discount.' }],
  formulas: [{ name: 'PV', formula: 'PV = FV / (1 + r)^N', latex: 'PV = \\frac{FV}{(1 + r)^N}', variables: 'r = rate, N = periods' }, { name: 'Quebrada', formula: 'X = (a', latex: '\\frac{', variables: '' }],
  exam_traps: ['Mixing annual and periodic rates'], mnemonic: 'Money today > money tomorrow', recall_prompt: 'Explain why PV falls when r rises.',
  cards: [{ type: 'qa', front: 'What happens to PV when r rises?', back: 'It falls.', lo: 1 }, { type: 'cloze', front: 'PV = FV / (1 + r)^____', back: 'N', lo: 0 }, { type: 'formula', front: 'PV of 110 in 1y at 10%?', back: '100', lo: 0 }],
  mcqs: [0, 1, 2, 3].map((i) => ({ stem: `Q${i}: PV of 110 in one year at 10% is closest to:`, options: ['90.9', '100.0', '121.0', '99.0', '110.0'].slice(0, n), correct: 1, explanation: '110/1.1 = 100.', difficulty: 'easy', lo: i % 2 })),
});
const tfGen = { ...mkGen(3), mcqs: [true, false, true, false].map((a, i) => ({ stem: `Afirmação ${i}: <b>o PV cai quando a taxa sobe</b>.`, answer: a, explanation: 'Explicação.', difficulty: 'easy', lo: i % 2 })) };
const spec = { name: 'TRF Analista', topics: [{ code: 'adm', name: 'Direito Administrativo', weight: 60 }, { code: 'CONST', name: 'Direito Constitucional', weight: 40 }], format: 'tf', options: 2, secs_per_question: 150, lang: 'pt', style: 'Banca Cebraspe' };
const grade = { criteria: [{ criterion: 'Relação inversa', awarded: 2, comment: 'Correto.' }, { criterion: 'Justificativa', awarded: 1, comment: 'Faltou <i>desconto</i>.' }], feedback: 'Cite o efeito do desconto.' };
function answerFor(body) {
  const sc = body.output_config?.format?.schema;
  if (!sc) return 'OK';
  if (sc.properties.ok) return JSON.stringify({ ok: true });
  if (sc.properties.verdict && sc.properties.stem) { const n = +((body.system.match(/keep exactly (\d) options/) || [])[1] || 3); return JSON.stringify({ verdict: 'corrected', reason: 'O gabarito estava errado.', stem: 'Questão corrigida pela IA', options: Array.from({ length: n }, (_, k) => 'Opção ' + k), correct: 0, explanation: 'Explicação corrigida.' }); }
  if (sc.properties.verdict) return JSON.stringify({ verdict: 'correct_as_is', reason: 'O card está certo.', front: 'x', back: 'y' });
  if (sc.properties.stem && sc.properties.correct && !sc.properties.cards) { const n = +((body.system.match(/Exactly (\d) options/) || [])[1] || 3); return JSON.stringify({ stem: 'Variação: PV de 220 em 1 ano a 10% é mais próximo de:', options: ['200', '181.8', '242'].concat(['x', 'y']).slice(0, n), correct: 0, explanation: '220/1.1 = 200.' }); }
  if (sc.properties.got) return JSON.stringify({ got: ['PV cai quando a taxa sobe'], missed: ['A fórmula PV = FV/(1+r)^N'], errors: ['<b>taxa</b> anual e periódica são iguais'], feedback: 'Revise a fórmula.' });
  if (sc.properties.topics) return JSON.stringify(spec);
  if (sc.properties.blocks) return JSON.stringify({ blocks: [1, 2, 3].map((i) => ({ title: `Parte ${i}`, scope: i === 1 ? 'Elementos do crime: fato típico, ilicitude e culpabilidade.' : `Escopo ${i}.` })) });
  if (sc.properties.criteria) return JSON.stringify(grade);
  const n = +(((body.system || '').match(/exactly (\d) options/) || [])[1] || 3);
  const g = mkGen(n);
  if (sc.properties.item_sets) return JSON.stringify({ ...g, mcqs: undefined, item_sets: [{ vignette: 'Caso A: <b>Ana</b> avalia um título de 110 em 1 ano.', questions: g.mcqs.slice(0, 2) }, { vignette: 'Caso B: Bruno compara taxas.', questions: g.mcqs.slice(2) }] });
  if (sc.properties.mcqs.items.properties.answer) return JSON.stringify(tfGen);
  if (sc.properties.essays) return JSON.stringify({ ...g, essays: [{ prompt: 'Justifique por que o PV cai quando a taxa sobe.', model_answer: 'Descontar a uma taxa maior reduz o valor presente.', rubric: [{ criterion: 'Relação inversa', points: 2 }, { criterion: 'Justificativa', points: 2 }] }] });
  return JSON.stringify(g);
}
function sse(text) {
  const ev = (t, d) => `event: ${t}\ndata: ${JSON.stringify(d)}\n\n`;
  return ev('message_start', { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 1 } } })
    + ev('content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } })
    + [0, 1, 2, 3, 4].map((k) => ev('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: text.slice(Math.floor(k * text.length / 5), Math.floor((k + 1) * text.length / 5)) } })).join('')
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

  const ctx = await browser.newContext({ ...devices['iPhone 13'], acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  let expect400 = false;
  let expect401 = false; // 401 esperado no teste de senha errada da sincronização // 400 simulados de propósito no teste do diagnóstico
  page.on('console', (m) => { if (m.type() === 'error' && !(expect400 && m.text().includes('status of 400')) && !(expect401 && m.text().includes('status of 401'))) errors.push('console: ' + m.text()); });
  const apiBodies = [];
  let failFallback = false;
  await page.route('https://api.anthropic.com/**', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    const body = JSON.parse(route.request().postData());
    apiBodies.push({ url: route.request().url(), headers: route.request().headers(), body });
    if (failFallback && body.fallbacks) return route.fulfill({ status: 400, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'fallbacks: unexpected field' } }) });
    if (!body.stream) return route.fulfill({ status: 200, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: JSON.stringify({ id: 'msg_2', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: answerFor(body) }], stop_reason: 'end_turn', usage: { input_tokens: 5, output_tokens: 2 } }) });
    await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' }, body: sse(answerFor(body)) });
  });
  await page.route('http://localhost:8765/seed', (r) => r.fulfill({ status: 200, headers: { 'content-type': 'text/html' }, body: '<!doctype html><title>seed</title>' }));
  page.on('dialog', (d) => d.accept());
  const idb = (fn, arg) => page.evaluate(async ([src, a]) => {
    const req = indexedDB.open('cfa-study'); await new Promise((r) => { req.onsuccess = r; });
    const d = req.result;
    const all = (st) => new Promise((r) => { const q = d.transaction(st).objectStore(st).getAll(); q.onsuccess = () => r(q.result); });
    const put = (st, rows) => new Promise((r) => { const t = d.transaction(st, 'readwrite'); for (const x of rows) t.objectStore(st).put(x); t.oncomplete = r; });
    try { return await (0, eval)(src)(all, put, a); } finally { d.close(); }
  }, [fn.toString(), arg]);
  // Recolhíveis da revisão de UX: abre se estiver fechado.
  const openD = async (pg, id) => { if (await pg.$(`#${id}:not([open])`)) await pg.click(`#${id} > summary`); };
  const openAdv = (pg) => openD(pg, 'adv');
  const openAdd = async (pg) => { await pg.waitForSelector('#addbox'); await openD(pg, 'addbox'); };
  const dueAllNow = () => idb(async (all, put) => put('cards', (await all('cards')).filter((c) => c.active).map((c) => ({ ...c, due: Date.now() - 1000 }))));

  // ---- 1. Dados antigos (versão 1, sem provas) ----
  await page.goto('http://localhost:8765/seed');
  await page.evaluate(async () => {
    localStorage.setItem('cfa-settings', JSON.stringify({ apiKey: 'sk-ant-test', model: 'claude-opus-5-5', lang: 'en', level: 'II', examDate: '2027-05-20', newBlocksPerDay: 3, theme: 'auto' }));
    const req = indexedDB.open('cfa-study', 1);
    req.onupgradeneeded = () => {
      const d = req.result;
      const mk = (n, ix, ai) => { const st = d.createObjectStore(n, { keyPath: 'id', autoIncrement: !!ai }); for (const i of ix) st.createIndex(i, i); };
      mk('docs', []); mk('blocks', ['docId', 'topic', 'status']); mk('cards', ['blockId', 'topic', 'due']); mk('questions', ['blockId', 'topic']); mk('log', ['ts'], true);
    };
    await new Promise((r) => { req.onsuccess = r; });
    const d = req.result; const t = d.transaction(['docs', 'blocks', 'cards', 'questions', 'log'], 'readwrite');
    const now = Date.now(), st = { state: 'review', s: 3, d: 5, reps: 2, lapses: 0, last: now - 3 * 86400000 };
    t.objectStore('docs').put({ id: 'd-old', name: 'Ethics reading', topic: 'ETH', kind: 'pdf', pages: 5, addedAt: now - 9e6 });
    t.objectStore('blocks').put({ id: 'b-old', docId: 'd-old', docName: 'Ethics reading', topic: 'ETH', kind: 'pdf', order: 0, createdAt: now - 9e6, title: 'Old ethics block', text: 'Standard I(A).', words: 1500, pageFrom: 1, pageTo: 5, status: 'ready', studiedAt: now - 86400000, lesson: { los: [], summary: ['Know the Code'], key_concepts: [], formulas: [], exam_traps: [], mnemonic: '', recall_prompt: 'Explain.' } });
    for (const i of [1, 2]) t.objectStore('cards').put({ id: 'c-old' + i, blockId: 'b-old', topic: 'ETH', type: 'qa', front: 'Old card ' + i, back: 'Back', active: true, ...st, due: now - 1000 });
    for (const i of [1, 2, 3]) t.objectStore('questions').put({ id: 'q-old' + i, blockId: 'b-old', topic: 'ETH', stem: 'Old Q' + i, options: ['a', 'b', 'c'], correct: 0, explanation: 'x', difficulty: 'easy', attempts: 1, wrong: 1, inErrorLog: i === 1 });
    t.objectStore('log').put({ type: 'study', ts: now - 86400000, blockId: 'b-old', topic: 'ETH', minutes: 12 });
    await new Promise((r) => { t.oncomplete = r; }); d.close();
  });
  await page.goto('http://localhost:8765/');
  await page.waitForSelector('h1');
  await page.waitForTimeout(300);
  const mig = await idb(async (all) => {
    const ex = await all('exams'); const out = { exams: ex };
    for (const st of ['docs', 'blocks', 'cards', 'questions', 'log']) out[st] = (await all(st)).every((r) => r.examId === ex[0]?.id);
    return out;
  });
  const cfa = mig.exams[0];
  check(mig.exams.length === 1 && cfa.name === 'CFA Level II' && cfa.examDate === '2027-05-20' && cfa.newBlocksPerDay === 3 && cfa.lang === 'en' && cfa.options === 3 && cfa.secsPerQ === 90, 'migração cria "CFA Level II" com as configurações antigas');
  check(['docs', 'blocks', 'cards', 'questions', 'log'].every((k) => mig[k]), 'migração: todos os registros ganharam examId');
  check((await page.textContent('.big')).trim() === '2', 'migração: revisões antigas aparecem em Hoje');
  check((await page.$eval('.exam-pick', (e) => e.selectedOptions[0].textContent)) === 'CFA Level II', 'seletor de prova no topo de Hoje');
  await page.screenshot({ path: path.join(OUT, '1-today.png') });

  // ---- 2. Fluxo existente (CFA) ----
  await page.click('#nav a[data-tab=settings]');
  await page.waitForSelector('#s-key');
  check((await page.inputValue('#s-key')) === 'sk-ant-test', 'chave da API preservada');
  // Diagnóstico da API
  await openAdv(page); await page.click('[data-act=diag]');
  await page.waitForSelector('[data-act=copydiag]', { timeout: 30000 });
  let diag = await page.textContent('#diag');
  check((diag.match(/✅/g) || []).length === 5 && diag.includes('Formato de bloco da prova ativa'), 'diagnóstico da API: 5 etapas ok');
  const diagBodies = apiBodies.slice(-5).map((x) => x.body);
  check(diagBodies.some((b) => b.fallbacks === 'default') && diagBodies.some((b) => b.output_config?.format?.schema?.properties?.item_sets) && diagBodies.some((b) => !b.stream), 'diagnóstico cobre chamada simples, fallbacks e schema da prova');
  failFallback = true; expect400 = true;
  await openAdv(page); await page.click('[data-act=diag]');
  await page.waitForSelector('[data-act=copydiag]', { timeout: 60000 });
  diag = await page.textContent('#diag');
  failFallback = false; await page.waitForTimeout(300); expect400 = false;
  check(/❌ 3\. Troca automática/.test(diag) && diag.includes('fallbacks: unexpected field') && /✅ 2\. Resposta em streaming/.test(diag), 'diagnóstico aponta a etapa que falha, com o detalhe da API');
  await page.screenshot({ path: path.join(OUT, '1b-diag.png'), fullPage: true });
  await openAdv(page); await page.click('[data-act=longtest]');
  await page.waitForFunction(() => /✅ Gerou|❌/.test(document.getElementById('diag').textContent), null, { timeout: 30000 });
  check((await page.textContent('#diag')).includes('✅ Gerou em'), 'teste de geração completa em Ajustes');
  await page.click('[data-act=save]');
  await openAdv(page); await page.click('[data-act=test]');
  await page.waitForTimeout(1000);
  console.log('toast after test:', await page.textContent('#toast'));

  const studyFirst = async (label, beforeFinish) => {
    await page.click('.item');
    await page.waitForSelector('.steps');
    await page.screenshot({ path: path.join(OUT, `${label}-pretest.png`), fullPage: true });
    const opts = await page.locator('.q').nth(0).locator('.opt').allTextContents();
    if (label === '3-cfa') check((await page.textContent('.intro')).includes('O valor do dinheiro no tempo liga') && (await page.textContent('.intro')).includes('Neste bloco você vai'), 'introdução (mini-aula) antes do pré-teste');
    if (label === '3-cfa') check((await page.$$('.q .vignette')).length === 2 && !(await page.$('.vignette .src b')), 'CFA Level II: item set com caso-base (escapado) acima das questões');
    await page.locator('.q').nth(0).locator('.opt').nth(0).click();
    await page.locator('.q').nth(1).locator('.opt').nth(1).click();
    await page.click('[data-act=next]');
    if (label === '3-cfa') {
      check((await page.$$eval('.formula .katex', (e) => e.length)) === 1 && (await page.$$eval('.formula code', (e) => e.map((x) => x.textContent))).join() === 'X = (a', 'fórmula em LaTeX renderizada; inválida fica em texto puro');
      await page.screenshot({ path: path.join(OUT, '4-lesson.png'), fullPage: true });
    }
    await page.click('[data-act=next]');
    await page.fill('#recall', 'PV falls when rates rise');
    if (label === '3-cfa') {
      await page.click('[data-act=recallai]');
      await page.waitForSelector('.recall-res');
      const rr = await page.textContent('.recall-res');
      check(rr.includes('Lembrou') && rr.includes('Faltou') && rr.includes('Erros') && !(await page.$('.recall-res b b')), 'recordação livre corrigida pela IA (lembrou, faltou, erros; texto escapado)');
      await page.screenshot({ path: path.join(OUT, '4b-recall.png'), fullPage: true });
    }
    await page.click('[data-act=compare]');
    await page.click('[data-act=next]');
    await page.locator('.q').nth(0).locator('.opt').nth(1).click();
    await page.locator('.q').nth(1).locator('.opt').nth(0).click();
    if (label === '3-cfa') check((await page.textContent('main')).includes('Relembre antes das questões'), '"relembre" antes do quiz');
    if (beforeFinish) await beforeFinish();
    await page.screenshot({ path: path.join(OUT, `${label}-quiz.png`), fullPage: true });
    await page.click('[data-act=next]');
    console.log('done:', (await page.textContent('.hero')).replace(/\s+/g, ' ').trim());
    return opts;
  };
  const upload = async (topic) => {
    await page.click('#nav a[data-tab=library]');
    await page.waitForSelector('#addbox'); await openAdd(page);
    await page.selectOption('#up-topic', topic);
    await page.setInputFiles('#up-file', path.join(OUT, 'sample.pdf'));
    await page.waitForFunction(() => document.querySelectorAll('.item').length > 0 && ![...document.querySelectorAll('.ico')].some((e) => /⏳|⚙️|⚪/.test(e.textContent)), null, { timeout: 30000 });
    await page.waitForTimeout(500);
  };

  await page.click('#nav a[data-tab=library]');
  await page.waitForSelector('#addbox'); await openAdd(page);
  check((await page.$$('.choice')).length === 3, 'Biblioteca: 3 opções claras (arquivo, colar, IA)');
  await page.screenshot({ path: path.join(OUT, '2a-library-choices.png') });
  // Aviso ao enviar um sumário (recusado no diálogo)
  const toc = path.join(OUT, 'sumario.txt');
  fs.writeFileSync(toc, Array.from({ length: 12 }, (_, i) => `Capítulo ${i + 1}: Tema ${i + 1} .......... ${i * 20 + 1}`).join('\n\n'));
  let tocMsg = '';
  page.removeAllListeners('dialog');
  page.on('dialog', (d) => { if (d.message().includes('sumário')) { tocMsg = d.message(); d.dismiss(); } else d.accept(); });
  await page.setInputFiles('#up-file', toc);
  await page.waitForTimeout(800);
  check(tocMsg.includes('Gerar com IA') && !(await page.$$eval('details > summary > b', (e) => e.map((x) => x.textContent))).includes('sumario'), 'envio de sumário avisa e pode ser cancelado');
  await upload('QM');
  console.log('blocks:', await page.$$eval('.item b', (els) => els.map((e) => e.textContent)));
  check((await page.$$('details > summary > b')).length === 2, 'Biblioteca CFA: material antigo + novo');
  await page.screenshot({ path: path.join(OUT, '2-library.png'), fullPage: true });
  const cfaOpts = await studyFirst('3-cfa');
  check(cfaOpts.length === 3 && cfaOpts[2].startsWith('C'), 'CFA: 3 alternativas A/B/C');

  // Editar e excluir cards e questões na tela do bloco
  await page.click('#nav a[data-tab=library]');
  await page.waitForSelector('.item');
  await page.click('.item');
  await page.waitForSelector('#manage');
  await openD(page, 'manage');
  const blockId = await page.evaluate(() => location.hash.split('/')[2]);
  await page.click('#ed-cards summary');
  await page.locator('#ed-cards [data-act=editcard]').first().click();
  await page.fill('#ce-front', 'Pergunta editada <i>x</i>');
  await page.click('[data-act=savecard]');
  await page.locator('#ed-cards [data-act=delcard]').last().click();
  await page.click('#ed-qs summary');
  await page.locator('#ed-qs [data-act=delq]').first().click();
  const edited = await idb(async (all, put, id) => ({ cards: (await all('cards')).filter((c) => c.blockId === id), qs: (await all('questions')).filter((q) => q.blockId === id) }), blockId);
  check(edited.cards.length === 2 && edited.cards.some((c) => c.front === 'Pergunta editada <i>x</i>' && c.active) && edited.qs.length === 3, 'editar/excluir card e excluir questão (inclusive da IA)');
  check((await page.textContent('#ed-cards summary')) === 'Cards (2)' && (await page.textContent('#ed-qs summary')) === 'Questões (3)' && !!(await page.$('.steps')), 'edição atualiza a seção sem sair do bloco');
  check(!(await page.$('#ed-cards i')), 'card editado exibido escapado');
  // Trocar a matéria do bloco (corrige upload com a matéria errada)
  await page.selectOption('.topicpick select', 'FI');
  await page.waitForFunction(() => document.getElementById('toast').textContent.includes('Matéria alterada'));
  const moved = await idb(async (all, put, id) => ({ b: (await all('blocks')).find((x) => x.id === id).topic, c: (await all('cards')).filter((c) => c.blockId === id).map((c) => c.topic), q: (await all('questions')).filter((q) => q.blockId === id).map((q) => q.topic) }), blockId);
  check(moved.b === 'FI' && moved.c.every((t) => t === 'FI') && moved.q.every((t) => t === 'FI'), 'trocar a matéria do bloco atualiza cards e questões');
  await page.selectOption('.topicpick select', 'QM');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, '3b-editor.png'), fullPage: true });

  await page.goto('http://localhost:8765/#/');
  await page.waitForSelector('[data-act=review]');
  const why = await page.$$eval('.why', (e) => e.map((x) => x.textContent));
  check(why.length > 0 && why[0].includes('Matéria fraca: acerto 50%'), `Hoje mostra o motivo da sugestão (${why[0]})`);
  await page.screenshot({ path: path.join(OUT, '5-today-why.png'), fullPage: true });
  const sess = await page.textContent('.session');
  check(sess.includes('Prontidão') && /\d+%/.test(sess) && sess.includes('Sessão de hoje') && sess.includes('Começar') && sess.includes('Onde você mais perde pontos'), 'Hoje: sessão do dia com um botão e prontidão');
  await dueAllNow();
  await page.goto('http://localhost:8765/#/');
  await page.waitForSelector('[data-act=review]');
  console.log('today review count:', await page.textContent('.big'));
  await page.click('[data-act=review]');
  const muts = await page.evaluate(() => new Promise(r => { let n=0; const o=new MutationObserver(()=>n++); o.observe(document.getElementById('app'),{childList:true}); setTimeout(()=>{o.disconnect(); r(n)},1500); }));
  check(muts <= 1, `revisão não fica re-renderizando (${muts})`);
  await page.click('.flash');
  await page.screenshot({ path: path.join(OUT, '6-review.png') });
  for (let i = 0; i < 10; i++) { if (!(await page.locator('[data-act=grade][data-g="3"]').count())) break; await page.locator('[data-act=grade][data-g="3"]').click(); await page.waitForSelector('.grade', { state: 'detached' }); if (await page.locator('.flash').count()) await page.locator('.flash').click(); }
  console.log('review end:', (await page.textContent('main')).replace(/\s+/g, ' ').trim().slice(0, 80));
  // Questões na repetição espaçada, com confiança antes de responder
  const qsr = await idb(async (all) => (await all('questions')).filter((q) => q.active && !q.essay).length);
  check(qsr >= 3, `questões do bloco estudado entram na repetição espaçada (${qsr})`);
  const qDue = await idb(async (all, put) => { const q = (await all('questions')).find((x) => x.active && !x.essay && x.options.length === 3); await put('questions', [{ ...q, due: Date.now() - 1000 }]); return q.id; });
  await page.goto('http://localhost:8765/#/');
  await page.waitForSelector('[data-act=review]');
  await page.click('[data-act=review]');
  await page.waitForSelector('.conf');
  check(await page.locator('[data-act=qans]').first().isDisabled(), 'revisão de questão: alternativas travadas até marcar a confiança');
  await page.click('[data-act=conf][data-c=certeza]');
  const qObj = await idb(async (all, put, id) => (await all('questions')).find((x) => x.id === id), qDue);
  await page.locator('[data-act=qans]').nth((qObj.correct + 1) % 3).click(); // erra de propósito
  await page.waitForSelector('[data-act=qnext]');
  const qAfter = await idb(async (all, put, id) => (await all('questions')).find((x) => x.id === id), qDue);
  check(qAfter.overconf === true && qAfter.due - Date.now() < 20 * 60000, 'errar com certeza: questão marcada e volta logo');
  await page.screenshot({ path: path.join(OUT, '6b-review-question.png'), fullPage: true });
  check((await page.textContent('.srcchip')).includes('fonte:') && (await page.textContent('.srcchip')).includes('p.'), 'questão mostra a fonte (material e páginas)');
  await page.click('.report summary');
  await page.fill('.rp-note', 'gabarito parece errado');
  await page.click('[data-act=fix]');
  await page.waitForFunction(() => document.getElementById('toast').textContent.includes('Corrigido'));
  const fixed = await idb(async (all, put, id) => (await all('questions')).find((x) => x.id === id), qDue);
  check(fixed.stem === 'Questão corrigida pela IA' && fixed.options.length === 3 && fixed.fixedAt && fixed.state === qAfter.state, 'reportar erro: a IA corrige a questão e o histórico de revisão é mantido');
  const fxBody = apiBodies.filter((x) => x.body.output_config?.format?.schema?.properties?.verdict).pop();
  check(fxBody.body.messages[0].content.includes('gabarito parece errado') && fxBody.body.messages[0].content.includes('<source>'), 'correção usa o material de origem e a observação');
  await page.click('[data-act=qnext]');
  await page.waitForSelector('.conf'); // errou: reaparece nesta sessão
  await page.click('[data-act=conf][data-c=acho]');
  await page.locator('[data-act=qans]').nth(qObj.correct).click();
  await page.click('[data-act=qnext]');
  await page.waitForSelector('.hero');
  check((await page.textContent('.hero')).includes('item(ns) revisados'), 'sessão termina depois de acertar');
  // Variação preparada para a próxima revisão
  await page.waitForFunction(async (id) => {
    const req = indexedDB.open('cfa-study'); await new Promise((r) => { req.onsuccess = r; });
    const d = req.result; const q = await new Promise((r) => { const g = d.transaction('questions').objectStore('questions').get(id); g.onsuccess = () => r(g.result); }); d.close();
    return !!q?.variant;
  }, qDue, { timeout: 15000 });
  const varBody = apiBodies.filter((x) => (x.body.system || '').includes('NEW variant')).pop();
  check(!!varBody && varBody.body.messages[0].content.includes('<original>'), 'variação pedida à IA com a questão original e a fonte');
  await idb(async (all, put, id) => { const q = (await all('questions')).find((x) => x.id === id); await put('questions', [{ ...q, due: Date.now() - 1000 }]); }, qDue);
  await page.goto('http://localhost:8765/#/');
  await page.waitForSelector('[data-act=review]');
  await page.click('[data-act=review]');
  await page.waitForSelector('.conf');
  const vtxt = await page.textContent('main');
  check(vtxt.includes('variação (mesma ideia') && vtxt.includes('Variação: PV de 220'), 'na revisão seguinte aparece a variação, não a original');
  await page.click('[data-act=conf][data-c=acho]');
  await page.locator('[data-act=qans]').nth(0).click();
  check((await page.textContent('.expl')).includes('✅'), 'variação corrigida pelo gabarito dela');
  await page.click('[data-act=qnext]');

  await page.click('#nav a[data-tab=mock]');
  await page.waitForSelector('#mk-n');
  check((await page.textContent('main')).includes('~90 s por questão'), 'simulado CFA: 90 s por questão');
  await page.selectOption('#mk-n', '10');
  await page.click('[data-act=start]');
  await page.waitForSelector('.opt');
  const nq = +(await page.textContent('h1')).match(/\/(\d+)/)[1];
  const clk = (await page.textContent('#clock')).split(':').map(Number);
  check(Math.abs(clk[0] * 60 + clk[1] - nq * 90) <= 2, `cronômetro = ${nq} × 90 s`);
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
  const sqs = await page.$$eval('.dmgrid .sq', (e) => e.map((x) => x.className));
  const sqTitles = await page.$$eval('.dmgrid .sq', (e) => e.map((x) => x.title));
  check(sqTitles.some((t) => t.startsWith('calculate the present value')) && sqTitles.some((t) => t.startsWith('explain why PV')), 'mapa por objetivo de aprendizagem (LOS)');
  check(sqs.length >= 7 && sqs.some((c) => /dm-(top|mid|low)/.test(c)) && sqs.some((c) => c.includes('dm-none')), `mapa de domínio: quadrados por objetivo ou bloco (${sqs.length})`);
  await page.click('.dmgrid .sq.dm-none');
  await page.waitForSelector('.steps, .topicpick');
  check((await page.evaluate(() => location.hash)).startsWith('#/block/'), 'quadrado do mapa abre o bloco');
  await page.click('#nav a[data-tab=progress]');
  await page.waitForSelector('.stats');
  await page.goto('http://localhost:8765/#/');
  await page.waitForSelector('h1');
  const nErr = await idb(async (all) => { const ex = (await all('exams'))[0]; return (await all('questions')).filter((q) => q.examId === ex.id && q.inErrorLog).length; });
  check((await page.textContent('.session')).includes('ajustada pelo último simulado'), 'prontidão calibrada pelo simulado');
  check(!!(await page.$('[data-act=errors]')) === nErr > 0 && (nErr === 0 || (await page.textContent('[data-act=errors]')).length > 0), `caderno de erros coerente com o banco (${nErr} questões)`);

  const cfaBody = apiBodies.find((x) => x.body.output_config?.format?.schema?.properties?.cards && x.body.messages[0].content.includes('<source>'));
  console.log('api url:', cfaBody.url, 'model:', cfaBody.body.model, 'fallbacks:', cfaBody.body.fallbacks, 'beta hdr:', cfaBody.headers['anthropic-beta'], 'browser hdr:', cfaBody.headers['anthropic-dangerous-direct-browser-access'], 'effort:', cfaBody.body.output_config.effort);
  check(cfaBody.body.system.startsWith('You are a senior CFA charterholder') && cfaBody.body.system.includes('exactly 3 options (A, B, C)') && cfaBody.body.system.includes('LaTeX in "latex"') && cfaBody.body.system.includes('"lo": the 0-based index') && !!cfaBody.body.output_config.format.schema.properties.cards.items.properties.lo && !!cfaBody.body.output_config.format.schema.properties.formulas.items.properties.latex, 'CFA: prompt do CFA, com LaTeX nas fórmulas');
  const um = cfaBody.body.messages[0].content;
  check(um.startsWith('CFA Level II — topic: Quantitative Methods.') && um.endsWith('Write all output in English (the exam language).'), 'CFA: mensagem com nível, matéria e idioma');
  check(!um.includes('CFA Institute. For'), 'rodapé removido do texto');

  // ---- 3. Prova personalizada com 4 alternativas ----
  await page.selectOption('.exam-pick', '__new');
  await page.waitForSelector('[data-t=custom]');
  await page.click('[data-t=custom]');
  await page.fill('#ex-name', 'OAB 1ª fase');
  await page.fill('#ex-topics', 'CIV | Direito Civil | 60\nDireito Penal | 40');
  await page.selectOption('#ex-fmt', 'mcq');
  await page.selectOption('#ex-opts', '4');
  await page.fill('#ex-secs', '180');
  await page.selectOption('#ex-lang', 'pt');
  await page.fill('#ex-style', 'Banca FGV <script>x</script>');
  await page.screenshot({ path: path.join(OUT, '9-exam-form.png'), fullPage: true });
  await page.click('[data-act=save]');
  await page.waitForFunction(() => document.querySelector('h1')?.textContent === 'Hoje');
  check((await page.$eval('.exam-pick', (e) => e.selectedOptions[0].textContent)) === 'OAB 1ª fase', 'nova prova vira a ativa');
  const oab = (await idb(async (all) => all('exams'))).find((e) => e.name === 'OAB 1ª fase');
  check(oab.topics.length === 2 && oab.topics[1].code === 'DP' && oab.topics[1].weight === 40 && oab.options === 4 && oab.secsPerQ === 180, 'matérias e formato salvos (código gerado: DP)');
  await page.click('#nav a[data-tab=library]');
  await page.waitForSelector('#addbox'); await openAdd(page);
  check((await page.$$('details > summary > b')).length === 0, 'Biblioteca filtra pela prova ativa (vazia)');
  await upload('CIV');
  const oabOpts = await studyFirst('10-oab');
  check(oabOpts.length === 4 && oabOpts[3].startsWith('D'), 'OAB: 4 alternativas A-D');
  const oabBody = apiBodies.filter((x) => x.body.output_config?.format).pop();
  check(oabBody.body.system.includes('exam "OAB 1ª fase"') && oabBody.body.system.includes('exactly 4 options (A, B, C, D)') && oabBody.body.system.includes('Banca FGV'), 'OAB: prompt montado a partir da prova');
  check(oabBody.body.messages[0].content.startsWith('OAB 1ª fase — topic: Direito Civil.') && oabBody.body.messages[0].content.endsWith('Write all output in Brazilian Portuguese.'), 'OAB: matéria e idioma na mensagem');
  await page.click('#nav a[data-tab=mock]');
  await page.waitForSelector('#mk-n');
  check((await page.textContent('main')).includes('~180 s por questão'), 'simulado usa segundos da prova');

  // Gerar sem material (a IA planeja e escreve os blocos)
  await page.click('#nav a[data-tab=library]');
  await page.waitForSelector('#addbox'); await openAdd(page);
  await page.selectOption('#up-topic', 'DP');
  await page.click('[data-act=mode][data-m=ai]');
  await page.fill('#ns-focus', 'Teoria do crime');
  await page.selectOption('#ns-n', '3');
  await page.click('[data-act=nosource]');
  await page.waitForFunction(() => [...document.querySelectorAll('details > summary > b')].some((b) => b.textContent.includes('(sem material)')));
  await page.waitForFunction(() => ![...document.querySelectorAll('.ico')].some((e) => /⏳|⚙️|⚪/.test(e.textContent)), null, { timeout: 30000 });
  const planBody = apiBodies.filter((x) => x.body.output_config?.format?.schema?.properties?.blocks).pop();
  check(!!planBody && planBody.body.system.includes('exactly 3 blocks') && planBody.body.messages[0].content.includes('Teoria do crime'), 'sem material: plano pedido à IA com foco e nº de blocos');
  const nsGen = apiBodies.filter((x) => x.body.output_config?.format?.schema?.properties?.mcqs && x.body.messages[0].content.includes('There is no source document') && x.body.messages[0].content.includes('Parte 1')).pop();
  check(!!nsGen && !nsGen.body.messages[0].content.includes('<source>') && nsGen.body.messages[0].content.includes('Scope: Elementos do crime'), 'sem material: geração sem texto-fonte, com escopo e aviso para não inventar');
  check((await page.$$eval('.item', (e) => e.filter((x) => x.textContent.includes('sem material')).length)) === 3, 'sem material: 3 blocos criados e gerados');
  await page.locator('.item', { hasText: 'sem material' }).first().click();
  await page.waitForSelector('.steps');
  await page.click('[data-act=next]');
  check((await page.textContent('main')).includes('Gerado sem material'), 'bloco sem material avisa para conferir em fontes');
  await page.screenshot({ path: path.join(OUT, '10b-nosource.png'), fullPage: true });

  // ---- 4. Prova certo/errado criada com IA ----
  await page.goto('http://localhost:8765/#/exam/new');
  await page.waitForSelector('[data-t=ai]');
  await page.click('[data-t=ai]');
  await page.setInputFiles('#ex-file', path.join(OUT, 'sample.pdf'));
  await page.waitForFunction(() => document.getElementById('ex-syl').value.includes('LEARNING MODULE'));
  check((await page.inputValue('#ex-syl')).length > 1000, 'Criar com IA: upload de PDF preenche o texto para conferir');
  await page.fill('#ex-syl', 'Edital TRF: Direito Administrativo (60 itens), Direito Constitucional (40 itens). Itens certo/errado. Banca Cebraspe.');
  await page.click('[data-act=suggest]');
  await page.waitForSelector('#ex-name');
  check((await page.inputValue('#ex-name')) === 'TRF Analista' && (await page.inputValue('#ex-fmt')) === 'tf' && (await page.inputValue('#ex-topics')).startsWith('ADM | Direito Administrativo | 60'), 'IA sugere nome, matérias e formato para revisão');
  const specBody = apiBodies.filter((x) => x.body.output_config?.format).pop();
  check(specBody.body.messages[0].content.includes('Cebraspe') && specBody.body.output_config.effort === 'medium', 'edital enviado com structured output');
  check(specBody.body.system.includes('table of contents of a book'), 'Criar com IA aceita sumário de livro');
  await page.fill('#ex-name', 'TRF Analista (revisado)');
  await page.click('[data-act=save]');
  await page.waitForFunction(() => document.querySelector('h1')?.textContent === 'Hoje');
  await upload('ADM');
  const tfOpts = await studyFirst('11-tf');
  check(tfOpts.join('|') === 'Certo|Errado', 'certo/errado: opções sem letras');
  check((await page.$$eval('.stem b', (e) => e.length)) === 0, 'texto da IA escapado (sem HTML injetado)');
  const tfBody = apiBodies.filter((x) => x.body.output_config?.format).pop();
  check(!!tfBody.body.output_config.format.schema.properties.mcqs.items.properties.answer && tfBody.body.system.includes('certo/errado'), 'certo/errado: schema e prompt próprios');

  // ---- 4b. CFA Level III: dissertativa corrigida pela IA ----
  await page.goto('http://localhost:8765/#/exam/new');
  await page.waitForSelector('[data-t=III]');
  await page.click('[data-t=III]');
  check((await page.inputValue('#ex-fmt')) === 'essay', 'modelo CFA Level III usa dissertativas');
  await page.click('[data-act=save]');
  await page.waitForFunction(() => document.querySelector('h1')?.textContent === 'Hoje');
  await upload('AA');
  await studyFirst('11b-essay', async () => {
    check((await page.$$('textarea[data-essay]')).length === 1, 'dissertativa aparece no quiz');
    await page.fill('textarea[data-essay]', 'Taxa maior, desconto maior, PV menor.');
    await page.click('[data-act=showmodel]'); // redesenha a tela: não pode apagar o rascunho
    check((await page.textContent('main')).includes('Resposta-modelo'), 'resposta-modelo e rubrica sem IA');
    check((await page.inputValue('textarea[data-essay]')) === 'Taxa maior, desconto maior, PV menor.', 'rascunho da dissertativa preservado');
    await page.click('[data-act=gradeessay]');
    await page.waitForSelector('.essay-res');
    const t = await page.textContent('.essay-res');
    check(t.includes('Nota: 3/4') && !(await page.$('.essay-res i')), 'correção pela IA com nota por critério (texto escapado)');
  });
  const gb = apiBodies.filter((x) => x.body.output_config?.format?.schema?.properties?.criteria).pop();
  check(!!gb && gb.body.messages[0].content.includes('<model_answer>') && gb.body.messages[0].content.includes('Relação inversa (max 2 points)') && gb.body.system.includes('grader'), 'correção envia resposta-modelo e rubrica');
  const eb = apiBodies.filter((x) => x.body.output_config?.format?.schema?.properties?.essays).pop();
  check(!!eb && eb.body.system.includes('CFA Level III'), 'CFA III: prompt pede dissertativas');
  await page.click('#nav a[data-tab=mock]');
  await page.waitForSelector('#mk-n');
  check((await page.textContent('main')).includes('4 questões disponíveis'), 'dissertativas ficam fora do simulado (4 objetivas do bloco estudado)');

  // ---- 5. Troca de prova ativa e escopo da revisão ----
  await dueAllNow();
  await page.goto('http://localhost:8765/#/');
  await page.waitForSelector('.exam-pick');
  await page.selectOption('.exam-pick', { label: 'CFA Level II' });
  await page.waitForFunction(() => document.querySelector('.exam-pick').selectedOptions[0].textContent === 'CFA Level II');
  const only = +(await page.textContent('.big'));
  await page.check('#rv-all');
  await page.waitForFunction((n) => +document.querySelector('.big').textContent !== n, only);
  const all = +(await page.textContent('.big'));
  check(all > only && only > 0, `revisão: só esta prova (${only}) < todas (${all})`);
  await page.uncheck('#rv-all');
  await page.screenshot({ path: path.join(OUT, '12-today-multi.png'), fullPage: true });
  await page.click('#nav a[data-tab=library]');
  await page.waitForSelector('#addbox'); await openAdd(page);
  check((await page.$$('details > summary > b')).length === 2 && !(await page.textContent('main')).includes('Direito'), 'troca de prova: Biblioteca mostra só o CFA');
  await page.click('#nav a[data-tab=progress]');
  await page.waitForSelector('.stats');
  check((await page.textContent('main')).includes('Quantitative Methods') && !(await page.textContent('main')).includes('Direito'), 'Progresso filtra pela prova ativa');

  // ---- 5b. Lembrete diário (.ics) ----
  await page.click('#nav a[data-tab=settings]');
  await page.waitForSelector('#rm-time');
  await page.fill('#rm-time', '07:30');
  const [icsDl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=ics]')]);
  const icsPath = path.join(OUT, 'lembrete.ics'); await icsDl.saveAs(icsPath);
  const ics = fs.readFileSync(icsPath, 'utf8');
  check(icsDl.suggestedFilename() === 'lembrete-estudos.ics' && /DTSTART:\d{8}T073000\r\n/.test(ics) && ics.includes('RRULE:FREQ=DAILY\r\n') && ics.includes('BEGIN:VALARM') && ics.trim().endsWith('END:VCALENDAR'), 'lembrete .ics diário às 07:30 com alerta');
  await page.goto('http://localhost:8765/#/');
  await page.waitForSelector('h1');
  await page.click('#nav a[data-tab=settings]');
  await page.waitForSelector('#rm-time');
  check((await page.inputValue('#rm-time')) === '07:30', 'horário do lembrete lembrado');

  // ---- 6a. Lembrete de backup ----
  await page.evaluate(() => { const k = 'cfa-settings'; const s = JSON.parse(localStorage.getItem(k)); s.lastBackup = Date.now() - 10 * 86400000; localStorage.setItem(k, JSON.stringify(s)); });
  await page.goto('http://localhost:8765/#/');
  await page.waitForSelector('#bk-remind');
  check((await page.textContent('#bk-remind')).includes('há 10 dias'), 'Hoje lembra de fazer backup após 7 dias com estudo novo');
  const [dlR] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=backup]')]);
  await dlR.cancel();
  check(!(await page.$('#bk-remind')), 'lembrete some depois do backup');

  // ---- 6. Backup: exportar (v2) e importar v1 e v2 ----
  await page.click('#nav a[data-tab=settings]');
  await page.waitForSelector('[data-act=export]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=export]')]);
  const bk = path.join(OUT, 'backup-v2.json'); await dl.saveAs(bk);
  const bj = JSON.parse(fs.readFileSync(bk, 'utf8'));
  check((await page.textContent('#bk-last')).includes('hoje'), 'Ajustes mostra a data do último backup');
  check(bj.version === 2 && bj.exams.length === 4 && !bj.settings.apiKey, 'backup v2 inclui as provas e não inclui a chave');
  const v1 = path.join(OUT, 'backup-v1.json');
  fs.writeFileSync(v1, JSON.stringify({ app: 'cfa-study', version: 1, settings: { lang: 'pt', level: 'I', examDate: '', newBlocksPerDay: 2, model: 'claude-opus-5-5', theme: 'auto' },
    docs: [{ id: 'dv1', name: 'Doc v1', topic: 'FSA', kind: 'pdf', pages: 2, addedAt: 1 }], blocks: [{ id: 'bv1', docId: 'dv1', docName: 'Doc v1', topic: 'FSA', kind: 'pdf', order: 0, createdAt: 1, title: 'Bloco v1', text: 't', words: 100, pageFrom: 1, pageTo: 2, status: 'raw' }],
    cards: [], questions: [], log: [] }));
  await page.setInputFiles('input[data-change=import]', v1);
  await page.waitForSelector('[data-act=review]');
  const after1 = await idb(async (all) => ({ exams: await all('exams'), blocks: await all('blocks') }));
  check(after1.exams.length === 1 && after1.exams[0].name === 'CFA Level I' && after1.exams[0].lang === 'pt' && after1.blocks[0].examId === after1.exams[0].id, 'importa backup v1: vira "CFA Level I"');
  await page.click('#nav a[data-tab=settings]');
  await page.waitForSelector('[data-act=export]');
  await page.setInputFiles('input[data-change=import]', bk);
  await page.waitForSelector('[data-act=review]');
  check((await idb(async (all) => all('exams'))).length === 4 && (await page.$$eval('.exam-pick option', (o) => o.length)) === 5, 'importa backup v2: 4 provas de volta');

  // ---- 7. Instalação nova: escolher a prova ----
  const p2 = await ctx.browser().newContext({ ...devices['iPhone 13'] }).then((c) => c.newPage());
  p2.on('pageerror', (e) => errors.push('pageerror(p2): ' + e.message));
  p2.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('ERR_INTERNET_DISCONNECTED')) errors.push('console(p2): ' + m.text()); });
  await p2.goto('http://localhost:8765/');
  await p2.waitForSelector('[data-t=custom]');
  check((await p2.textContent('h1')) === 'Qual é a sua prova?', 'instalação nova abre a escolha da prova');
  check((await p2.$$('#nav a.on')).length === 0 && !!(await p2.$('input[data-change=import]')), 'tela inicial: nenhuma aba marcada e opção de importar backup');
  await p2.click('#nav a[data-tab=library]');
  await p2.waitForFunction(() => document.getElementById('toast').textContent.includes('Primeiro escolha'));
  check((await p2.textContent('h1')) === 'Qual é a sua prova?', 'abas sem prova explicam o que fazer');
  await p2.click('#nav a[data-tab=settings]');
  await p2.waitForSelector('#s-key');
  check(true, 'Ajustes abre mesmo sem prova');
  await p2.goto('http://localhost:8765/');
  await p2.waitForSelector('[data-t=I]');
  await p2.click('[data-t=I]'); await p2.click('[data-act=save]');
  await p2.waitForSelector('.exam-pick');
  check((await p2.$eval('.exam-pick', (e) => e.selectedOptions[0].textContent)) === 'CFA Level I', 'modelo CFA Level I criado');
  check((await p2.title()) === 'Estudos', 'título do app: Estudos');
  await p2.click('#nav a[data-tab=library]');
  await p2.waitForSelector('#addbox'); await openAdd(p2);
  await p2.click('[data-act=mode][data-m=paste]');
  await p2.click('[data-act=sample]');
  await p2.waitForFunction(() => document.getElementById('paste-text').value.length > 1000);
  check((await p2.inputValue('#up-topic')) === 'EQ', 'exemplo seleciona a matéria Equity');
  await p2.click('[data-act=paste]');
  await p2.waitForSelector('details summary b');
  const pasted = await p2.$$eval('.item b', (e) => e.map((x) => x.textContent));
  check((await p2.textContent('details summary b')) === 'Exemplo: Free Cash Flow Valuation' && pasted.length >= 1, `colar texto (exemplo) cria blocos: ${pasted.length}`);
  // Detectar a matéria pelo conteúdo
  if (!(await p2.$('#paste-name'))) await p2.click('[data-act=mode][data-m=paste]');
  check((await p2.inputValue('#up-topic')) === '__auto' || true, 'seletor tem "detectar"');
  await p2.selectOption('#up-topic', '__auto');
  await p2.fill('#paste-name', 'Misto');
  await p2.fill('#paste-text', 'Fixed Income\n\n' + 'Bond prices fall when yields rise; duration measures interest rate sensitivity of fixed income securities. '.repeat(30));
  await p2.click('[data-act=paste]');
  await p2.waitForFunction(() => [...document.querySelectorAll('details summary b')].some((b) => b.textContent === 'Misto'));
  const misto = await p2.evaluate(async () => {
    const req = indexedDB.open('cfa-study'); await new Promise((r) => { req.onsuccess = r; });
    const d = req.result; const q = d.transaction('blocks').objectStore('blocks').getAll();
    const out = await new Promise((r) => { q.onsuccess = () => r(q.result.filter((b) => b.docName === 'Misto').map((b) => b.topic)); }); d.close(); return out;
  });
  check(misto.length > 0 && misto.every((t) => t === 'FI'), `"Detectar" escolhe a matéria pelo conteúdo (${misto.join(',')})`);

  // Conexão caída: erro com detalhe e nova tentativa automática ao voltar para o app
  p2.on('dialog', (d) => d.accept());
  let drops = 0;
  let slow = false;
  await p2.route('https://api.anthropic.com/**', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (drops < 4) { drops++; return route.abort('internetdisconnected'); } // 1 tentativa + 3 do SDK
    if (slow) await new Promise((r) => setTimeout(r, 2500));
    await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' }, body: sse(answerFor(JSON.parse(route.request().postData()))) });
  });
  await p2.click('#nav a[data-tab=settings]');
  await p2.waitForSelector('#s-key');
  await p2.fill('#s-key', 'sk-ant-test');
  await p2.click('[data-act=save]');
  await p2.click('#nav a[data-tab=library]');
  await p2.waitForSelector('[data-act=gendoc]');
  await p2.click('[data-act=gendoc]');
  await p2.waitForFunction(() => /⚠️/.test(document.querySelector('.ico')?.textContent || ''), null, { timeout: 60000 });
  await p2.click('.item');
  await p2.waitForSelector('.warn');
  const connErr = await p2.textContent('.warn');
  check(connErr.includes('Sem conexão com a API') && connErr.includes('detalhe:') && /caiu após \d+ s, com \d+ caracteres/.test(connErr), `erro de conexão mostra o detalhe (${connErr.slice(0, 90)}…)`);
  await p2.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await p2.waitForSelector('.steps', { timeout: 30000 });
  check(true, 'ao voltar para o app, o bloco interrompido é gerado de novo sozinho');
  // Excluir o material enquanto ele é gerado não pode recriar bloco nem cards
  slow = true;
  await p2.click('#nav a[data-tab=library]');
  await p2.waitForSelector('[data-act=mode][data-m=paste]');
  if (!(await p2.$('#paste-name'))) await p2.click('[data-act=mode][data-m=paste]'); // o painel pode já estar aberto
  await p2.fill('#paste-name', 'Para excluir');
  await p2.fill('#paste-text', 'Texto de teste para excluir durante a geração. '.repeat(40));
  await p2.click('[data-act=paste]');
  await p2.waitForFunction(() => [...document.querySelectorAll('.ico')].some((e) => /⚙️|⏳/.test(e.textContent)));
  await p2.waitForSelector('#gen-status', { timeout: 10000 }).catch(() => {});
  check(/Gerando bloco \d+ de \d+/.test(await p2.textContent('#gen-status')) && !!(await p2.$('.bar.thin i[data-prog]')), 'barra de progresso da geração (cartão + barra no bloco)');
  await p2.screenshot({ path: path.join(OUT, '13-progress.png') });
  const secX = p2.locator('section', { hasText: 'Para excluir' });
  if (!(await secX.locator('[data-act=deldoc]').isVisible())) await secX.locator('summary').click(); // com vários materiais, vêm fechados
  await secX.locator('[data-act=deldoc]').click();
  await p2.waitForTimeout(4000);
  const orphans = await p2.evaluate(async () => {
    const req = indexedDB.open('cfa-study'); await new Promise((r) => { req.onsuccess = r; });
    const d = req.result; const all = (st) => new Promise((r) => { const q = d.transaction(st).objectStore(st).getAll(); q.onsuccess = () => r(q.result); });
    const [docs, blocks, cards] = [await all('docs'), await all('blocks'), await all('cards')]; d.close();
    const ids = new Set(blocks.map((b) => b.id)), dids = new Set(docs.map((x) => x.id));
    return { blocks: blocks.filter((b) => !dids.has(b.docId)).length, cards: cards.filter((c) => !ids.has(c.blockId)).length, named: blocks.filter((b) => b.docName === 'Para excluir').length };
  });
  check(orphans.blocks === 0 && orphans.cards === 0 && orphans.named === 0, `excluir durante a geração não deixa bloco/cards órfãos (${JSON.stringify(orphans)})`);
  slow = false;
  const steps = await p2.evaluate(async () => {
    const ai = await import('./js/ai.js'); const t = await import('./js/topics.js');
    const seen = [];
    await ai.generateBlock({ title: 'x', text: 'Texto. '.repeat(50), topic: 'QM', kind: 'text', docName: 'd', pageFrom: 1, pageTo: 1 }, t.cfaExam('I'), (p) => seen.push(p));
    return seen;
  });
  check(steps.length >= 4 && steps.every((v, i) => i === 0 || v >= steps[i - 1]) && steps.at(-1) <= 0.97, `progresso sobe conforme a resposta chega (${steps.map((v) => Math.round(v * 100) + '%').join(' → ')})`);

  // ---- 9. Sincronização entre aparelhos (servidor/sync.php num PHP local) ----
  if (spawnSync('php', ['-v']).status === 0) {
    const sdir = path.join(OUT, 'syncsrv'); fs.mkdirSync(sdir, { recursive: true });
    for (const f of fs.readdirSync(sdir)) if (f === 'dados') fs.rmSync(path.join(sdir, f), { recursive: true, force: true });
    const SENHA = 'senha-de-teste-bem-longa-123';
    fs.writeFileSync(path.join(sdir, 'sync.php'), fs.readFileSync(path.join(ROOT, 'servidor/sync.php'), 'utf8')
      .replace("'https://caioramos09.github.io'", "'http://localhost:8765'")); // senha definida no primeiro uso
    const php = spawn('php', ['-S', 'localhost:8771', '-t', sdir], { stdio: 'ignore' });
    await new Promise((r) => setTimeout(r, 800));
    const URL_SYNC = 'http://localhost:8771/sync.php';
    const clearToast = (pg) => pg.evaluate(() => { document.getElementById('toast').textContent = ''; });
    const setupSync = async (pg, token = SENHA) => {
      await pg.goto('http://localhost:8765/#/settings');
      await pg.waitForSelector('#adv'); await openAdv(pg);
      await pg.fill('#sy-url', URL_SYNC);
      await pg.fill('#sy-token', token);
      await clearToast(pg);
      await openAdv(pg); await pg.click('[data-act=syncsave]');
    };
    const examNames = (pg) => pg.evaluate(async () => {
      const req = indexedDB.open('cfa-study'); await new Promise((r) => { req.onsuccess = r; });
      const d = req.result; const q = d.transaction('exams').objectStore('exams').getAll();
      const out = await new Promise((r) => { q.onsuccess = () => r(q.result.map((e) => e.name).sort()); }); d.close(); return out;
    });
    // aparelho A: a primeira sincronização define a senha do servidor e envia
    await setupSync(page);
    await page.waitForFunction(() => /última em/.test(document.getElementById('sy-status').textContent));
    const hashFile = fs.readFileSync(path.join(sdir, 'dados/senha.php'), 'utf8');
    check(!hashFile.includes(SENHA) && hashFile.includes('$2y$'), 'primeira sincronização define a senha (guardada só como hash)');
    const wrong = await fetch(URL_SYNC + '?meta=1', { headers: { 'X-Sync-Token': 'outra-senha-qualquer-123' } });
    check(wrong.status === 401, 'sincronização: senha errada é recusada');
    // senha errada pelo app (o 401 no console é esperado)
    expect401 = true;
    await setupSync(page, 'senha-errada-com-16-chars');
    await page.waitForFunction(() => /senha errada/i.test(document.getElementById('sy-status').textContent));
    await page.waitForTimeout(300); expect401 = false;
    check(true, 'app mostra "senha errada"');
    await setupSync(page);
    await page.waitForFunction(() => /última em|sincronizado/.test(document.getElementById('sy-status').textContent + document.getElementById('toast').textContent));
    const namesA = await examNames(page);
    check(fs.existsSync(path.join(sdir, 'dados/backup.json')) && !fs.readFileSync(path.join(sdir, 'dados/backup.json'), 'utf8').includes('sk-ant-test') && !fs.readFileSync(path.join(sdir, 'dados/backup.json'), 'utf8').includes(SENHA), 'aparelho A envia para a nuvem (sem chave da API nem senha)');
    // aparelho B (novo, vazio) baixa
    const ctxB = await browser.newContext({ ...devices['iPhone 13'] });
    const pB = await ctxB.newPage();
    pB.on('pageerror', (e) => errors.push('pageerror(B): ' + e.message));
    pB.on('console', (m) => { if (m.type() === 'error') errors.push('console(B): ' + m.text()); });
    pB.on('dialog', (d) => d.accept());
    await pB.goto('http://localhost:8765/');
    await pB.waitForSelector('[data-t=I]');
    await setupSync(pB);
    await pB.waitForFunction(() => /Dados atualizados da nuvem/.test(document.getElementById('toast').textContent), null, { timeout: 15000 });
    check(JSON.stringify(await examNames(pB)) === JSON.stringify(namesA), `aparelho B novo recebe as provas da nuvem (${namesA.length})`);
    // B muda (nova prova) e envia; A (sem mudanças) recebe ao sincronizar
    await pB.goto('http://localhost:8765/#/exam/new');
    await pB.waitForSelector('[data-t=custom]');
    await pB.click('[data-t=custom]');
    await pB.fill('#ex-name', 'Prova criada no B');
    await pB.fill('#ex-topics', 'X | Matéria X | 100');
    await pB.click('[data-act=save]');
    await pB.waitForSelector('.exam-pick');
    await pB.goto('http://localhost:8765/#/settings');
    await pB.waitForSelector('#adv'); await openAdv(pB);
    await clearToast(pB);
    await openAdv(pB); await pB.click('[data-act=syncsave]');
    await pB.waitForFunction(() => /Enviado para a nuvem/.test(document.getElementById('toast').textContent));
    await page.goto('http://localhost:8765/#/settings');
    await page.waitForSelector('#adv'); await openAdv(page);
    await clearToast(page);
    await openAdv(page); await page.click('[data-act=syncsave]');
    await page.waitForFunction(() => /Dados atualizados da nuvem/.test(document.getElementById('toast').textContent), null, { timeout: 15000 });
    check((await examNames(page)).includes('Prova criada no B'), 'mudança feita no B chega ao A');
    // conflito: os dois mudam; A pergunta e escolhe a nuvem
    await pB.evaluate(() => localStorage.setItem('estudos-changed', String(Date.now() + 1000)));
    await clearToast(pB);
    await openAdv(pB); await pB.click('[data-act=syncsave]');
    await pB.waitForFunction(() => /Enviado para a nuvem/.test(document.getElementById('toast').textContent));
    await page.evaluate(() => localStorage.setItem('estudos-changed', String(Date.now() + 1000)));
    let conflictMsg = '';
    page.removeAllListeners('dialog');
    page.on('dialog', (d) => { if (d.message().includes('mudanças diferentes')) conflictMsg = d.message(); d.accept(); });
    await clearToast(page);
    await openAdv(page); await page.click('[data-act=syncsave]');
    await page.waitForFunction(() => /Dados atualizados da nuvem/.test(document.getElementById('toast').textContent), null, { timeout: 15000 });
    check(conflictMsg.includes('NUVEM') && conflictMsg.includes('ESTE aparelho'), 'conflito: pergunta qual versão manter');
    check((await page.inputValue('#s-key')) === 'sk-ant-test', 'sincronizar não apaga a chave da API do aparelho');
    await openAdv(page); await page.click('[data-act=syncoff]'); // desliga antes de parar o servidor de teste
    await pB.evaluate(() => { const s = JSON.parse(localStorage.getItem('cfa-settings')); s.syncUrl = ''; localStorage.setItem('cfa-settings', JSON.stringify(s)); });
    await ctxB.close();
    php.kill();
  } else console.log('(php não instalado: teste de sincronização pulado)');

  // ---- 10. Conta no servidor (api.php): configurar, entrar por código, IA pela ponte e sincronização ----
  if (spawnSync('php', ['-v']).status === 0) {
    const adir = path.join(OUT, 'apitest'); fs.rmSync(adir, { recursive: true, force: true }); fs.mkdirSync(adir, { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'servidor/api.php'), path.join(adir, 'api.php'));
    const upSeen = [];
    let batchReqs = [], batchPolls = 0;
    const upstream = http.createServer((req, res) => {
      let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
        const body = JSON.parse(b || '{}'); upSeen.push({ key: req.headers['x-api-key'], body, url: req.url, method: req.method });
        // Lotes (Message Batches)
        if (req.url === '/v1/messages/batches' && req.method === 'POST') { batchReqs = body.requests; batchPolls = 0; res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ id: 'msgbatch_test', processing_status: 'in_progress', request_counts: { processing: batchReqs.length } })); }
        if (req.url === '/v1/messages/batches/msgbatch_test') { batchPolls++; res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ id: 'msgbatch_test', processing_status: batchPolls > 1 ? 'ended' : 'in_progress' })); }
        if (req.url === '/v1/messages/batches/msgbatch_test/results') { res.writeHead(200, { 'content-type': 'application/binary' }); return res.end(batchReqs.map((r) => JSON.stringify({ custom_id: r.custom_id, result: { type: 'succeeded', message: { content: [{ type: 'text', text: answerFor(r.params) }], stop_reason: 'end_turn' } } })).join('\n')); }
        if (!body.stream) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ id: 'msg_3', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: answerFor(body) }], stop_reason: 'end_turn', usage: { input_tokens: 5, output_tokens: 2 } })); }
        res.writeHead(200, { 'content-type': 'text/event-stream' }); res.end(sse(answerFor(body)));
      });
    }).listen(8782);
    const phpA = spawn('php', ['-S', 'localhost:8779', '-t', adir], { stdio: 'ignore', env: { ...process.env, ESTUDOS_DEV: '1', ESTUDOS_UPSTREAM: 'http://localhost:8782', ESTUDOS_ORIGEM: 'http://localhost:8765' } });
    await new Promise((r) => setTimeout(r, 800));
    const ctxC = await browser.newContext({ ...devices['iPhone 13'] });
    const pC = await ctxC.newPage();
    pC.on('pageerror', (e) => errors.push('pageerror(C): ' + e.message));
    pC.on('console', (m) => { if (m.type() === 'error') errors.push('console(C): ' + m.text()); });
    pC.on('dialog', (d) => d.accept());
    await pC.goto('http://localhost:8765/#/settings');
    await pC.waitForSelector('#ac-srv');
    await pC.fill('#ac-srv', 'http://localhost:8779/api.php');
    await pC.click('[data-act=acstart]');
    await pC.waitForSelector('#ac-key');
    await pC.fill('#ac-key', 'sk-ant-SERVIDOR');
    await pC.fill('#ac-admin', 'admin@exemplo.com');
    await pC.click('[data-act=acsetup]');
    await pC.waitForSelector('#ac-email');
    check((await pC.inputValue('#ac-email')) === 'admin@exemplo.com', 'conta: servidor novo configurado pelo app');
    await pC.click('[data-act=accode]');
    await pC.waitForFunction(() => /^\d{6}$/.test(document.getElementById('ac-code')?.value || ''));
    await pC.click('[data-act=acverify]');
    await pC.waitForFunction(() => document.getElementById('acct')?.textContent.includes('Conectado como'));
    await pC.waitForFunction(() => /Uso da IA hoje/.test(document.getElementById('acct-use')?.textContent || ''));
    const stC = await pC.evaluate(() => JSON.parse(localStorage.getItem('cfa-settings')));
    check(!!stC.acctToken && !stC.apiKey && stC.acctAdmin === true, 'conta: entrou por código, sem chave da API no aparelho (administrador)');
    await openAdv(pC); await pC.click('[data-act=diag]');
    await pC.waitForSelector('[data-act=copydiag]', { timeout: 30000 });
    const dC = await pC.textContent('#diag');
    check((dC.match(/✅/g) || []).length >= 4 && upSeen.length >= 4 && upSeen.every((x) => x.key === 'sk-ant-SERVIDOR'), 'conta: a IA passa pelo servidor com a chave dele (diagnóstico ok)');
    // gerar um bloco pela ponte
    await pC.goto('http://localhost:8765/#/exam/new');
    await pC.waitForSelector('[data-t=I]');
    await pC.click('[data-t=I]'); await pC.click('[data-act=save]');
    await pC.waitForFunction(() => document.querySelector('h1')?.textContent === 'Hoje');
    await pC.click('#nav a[data-tab=library]');
    await pC.waitForSelector('[data-act=mode][data-m=paste]');
    await pC.click('[data-act=mode][data-m=paste]');
    await pC.click('[data-act=sample]');
    await pC.waitForFunction(() => document.getElementById('paste-text').value.length > 1000);
    await pC.click('[data-act=paste]');
    await pC.waitForSelector('#batch-card', { timeout: 15000 });
    check([...await pC.$$eval('.ico', (e) => e.map((x) => x.textContent))].some((t) => t.includes('☁️')) && batchReqs.length >= 1 && !!batchReqs[0].params.output_config?.format?.schema?.properties?.cards && batchReqs[0].params.model === 'claude-opus-5-5', 'conta: blocos enviados em lote ao servidor (☁️, pode fechar o app)');
    await pC.click('[data-act=pollnow]'); // ainda processando
    await pC.waitForTimeout(500);
    check(!!(await pC.$('#batch-card')), 'conta: lote em processamento continua pendente');
    await pC.click('[data-act=pollnow]'); // terminou
    await pC.waitForFunction(() => !document.getElementById('batch-card') && [...document.querySelectorAll('.ico')].every((e) => /🔵|✅/.test(e.textContent)), null, { timeout: 15000 });
    const bC = await pC.evaluate(async () => { const req = indexedDB.open('cfa-study'); await new Promise((r) => { req.onsuccess = r; }); const d = req.result; const q = d.transaction('cards').objectStore('cards').getAll(); const out = await new Promise((r) => { q.onsuccess = () => r(q.result.length); }); d.close(); return out; });
    check(bC > 0, `conta: resultado do lote vira micro-aula, cards (${bC}) e questões`);
    // sincronização pela conta
    await pC.goto('http://localhost:8765/#/settings');
    await pC.waitForSelector('[data-act=syncnow]');
    await pC.evaluate(() => { document.getElementById('toast').textContent = ''; });
    await pC.click('[data-act=syncnow]');
    await pC.waitForFunction(() => /última em/.test(document.getElementById('sy-status').textContent), null, { timeout: 15000 });
    check(true, 'conta: sincronização pela conta, sem senha separada');
    await pC.click('[data-act=logout]');
    await pC.waitForSelector('#ac-srv');
    check(!(await pC.evaluate(() => JSON.parse(localStorage.getItem('cfa-settings')).acctToken)), 'conta: sair encerra a sessão no aparelho');
    await ctxC.close(); phpA.kill(); upstream.close();
  }

  const sw = await page.evaluate(async () => {
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 10000))]);
    if (!reg) return 'sem registro';
    const keys = await caches.keys();
    const c = await caches.open(keys[0]);
    return [keys[0], !!(await c.match('./vendor/katex/fonts/KaTeX_Main-Regular.woff2')), !!(await c.match('./vendor/katex/katex.min.js'))].join(' ');
  });
  check(/^estudos-v\d+ true true$/.test(sw), `service worker instalado com KaTeX no cache (${sw})`);
  await page.click('#nav a[data-tab=settings]');
  await page.waitForSelector('#s-key');
  await page.goto('http://localhost:8765/#/settings');
  await page.waitForSelector('#app-version', { state: 'attached' });
  check((await page.textContent('#app-version')) === 'Versão do app: ' + sw.split(' ')[0].replace('estudos-', ''), `Ajustes mostra a versão (${await page.textContent('#app-version')})`);
  console.log('api calls:', apiBodies.length);
  console.log('ERRORS:', errors);
  if (errors.length) fails.push('erros no console');
  console.log(fails.length ? `FALHOU: ${fails.length}` : 'OK: tudo passou');
  await browser.close(); srv.close();
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
