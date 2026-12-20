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
  micros: [0, 1, 2].map((i) => ({ title: `Ideia ${i}`, points: ['PV = FV/(1+r)^N', 'Taxa maior, PV menor'], question: `Pergunta ${i}: o que acontece com o PV quando a taxa sobe?`, answer: 'Cai.', dated: i === 0 })),
  questions: [0, 1, 2, 3, 4, 5].map((i) => ({ stem: `Q${i}: PV de 110 em 1 ano a 10% é mais próximo de:`, options: ['90,9', '100', '121', '99', '110'].slice(0, n), correct: 1, explanation: '110/1,1 = 100.', difficulty: 'easy' })),
});
let failNext = 0;
function answerFor(body) {
  const sc = body.output_config.format.schema;
  if (sc.properties.ok) return { ok: true };
  if (sc.properties.topics) return { topics: ['Gramática', 'Lógica', 'Retórica'] };
  if (sc.properties.verdict) {
    const u = body.messages[0].content;
    const blank = { has: false, title: '', points: [], question: '', answer: '' };
    if (u.includes('FINISH NOW')) return { feedback: 'Boa conversa.', verdict: 'none', question: '', done: true, summary: 'Você domina a relação entre **taxa** e PV; revise o efeito do prazo.', gap: blank };
    if (!u.includes('LEARNER:')) return { feedback: '', verdict: 'none', question: 'O que acontece com o PV quando a taxa sobe?', done: false, summary: '', gap: blank };
    if (/LEARNER: Não sei\.\s*$/.test(u.split('\nThe learner')[0].split('\nWrite the next')[0])) return { feedback: 'Sem problema: o prazo maior desconta por mais períodos, então o PV **cai**.', verdict: 'wrong', question: 'E se a taxa for zero, quanto vale o PV?', done: false, summary: '', gap: { has: true, title: 'Prazo e PV', points: ['Prazo maior, PV menor'], question: 'O que acontece com o PV quando o prazo aumenta?', answer: 'Cai.' } };
    return { feedback: 'Isso: com taxa maior o desconto é maior.', verdict: 'correct', question: 'E quando o prazo aumenta?', done: false, summary: '', gap: blank };
  }
  if (sc.properties.changed) return sc.properties.stem
    ? { changed: true, note: 'A resposta certa estava trocada.', stem: 'Q corrigida', options: ['1', '2', '3', '4'], correct: 2, explanation: 'Agora sim.', source: '', dated: false }
    : { changed: true, note: 'A alíquota mudou; ajustei com o ano de referência.', title: 'Ideia corrigida', points: ['Regra vigente em 2025'], question: 'Pergunta corrigida?', answer: 'Resposta corrigida.', source: '', dated: true };
  if (sc.properties.faq) return { faq: [{ q: 'Quando uso PV e quando uso FV?', a: 'PV traz o valor para hoje; FV leva para o futuro.' }, { q: 'Taxa maior aumenta ou diminui o PV?', a: 'Diminui: \\(PV = FV/(1+r)\\).' }] };
  if (sc.properties.formulas) return { summary: 'Valor do dinheiro no tempo em uma página.', sections: [{ heading: 'Base', bullets: ['PV cai quando a taxa sobe', 'Prazo maior, PV menor'] }], formulas: [{ latex: 'PV = \\frac{FV}{(1+r)^N}', meaning: 'r taxa por período; N períodos' }], traps: ['Misturar taxa anual com período mensal'], example: '110 em 1 ano a 10%: PV = 100.' };
  if (sc.properties.sections) return lesson;
  if (sc.properties.text) return { text: 'Explicação **simples**: pense no PV como o preço hoje de um dinheiro que só chega depois.\n\nPara lembrar: \\(PV = FV/(1+r)\\).' };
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
  await page.waitForSelector('.card.src');
  const c1 = await idb(async (all) => ({ courses: await all('courses'), topics: await all('topics') }));
  check(c1.courses.length === 2 && c1.courses.find((c) => c.name === 'CFA Level II').track === 'CFA' && c1.topics.length === 4, 'importa cursos e tópicos do app antigo (trilha CFA detectada)');

  // ---- 2. Chave da API ----
  await page.click('a[href="#/ajustes"]:visible');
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
  check((await page.inputValue('#c-topics')).split('\n').length === 6 && (await page.inputValue('#c-track')) === 'CFP', 'modelo CFP preenche trilha e 6 módulos');
  await page.click('[data-act=save]');
  await waitTitle('Fontes');
  const groups = await page.$$eval('.pick optgroup', (g) => g.map((x) => x.label + ':' + [...x.querySelectorAll('option')].map((o) => o.textContent).join('|')));
  check(groups.some((g) => g.startsWith('CFA:') && g.includes('CFA Level II')) && groups.some((g) => g === 'CFP:CFP (Planejar)'), `trilhas separadas no seletor (${groups.join(' · ')})`);
  check((await page.$$('.card.src')).length === 6 && !(await page.textContent('main')).includes('Quantitative'), 'Fontes do CFP mostram só os módulos dele');
  check((await page.$$('.addb')).length === 3 && (await page.textContent('[data-act=bulk]')).includes('6 módulos vazios'), 'Fontes: adicionar PDF, Texto ou IA; gerar os módulos vazios');
  await page.screenshot({ path: path.join(OUT, 'v3-1-fontes.png'), fullPage: true });

  // ---- 4. Adicionar uma fonte (texto) a um módulo: gera objetivos, questões e aula ----
  await page.click('a[href="#/fonte/texto"]');
  await waitTitle('Adicionar texto');
  await page.fill('#f-name', 'Apostila CFP');
  await page.fill('#f-text', 'Material: valor presente e taxa de desconto. '.repeat(20));
  await page.click('[data-act=fgo]');
  await waitTitle('Fontes');
  await page.waitForFunction(() => document.querySelector('.card.src')?.textContent.includes('aula completa'), null, { timeout: 30000 });
  const src1 = await page.textContent('.card.src');
  check(src1.includes('Apostila CFP') && src1.includes('3 objetivos') && src1.includes('6 questões'), 'fonte vira objetivos, questões e aula do módulo');
  const kinds = bodies.map((b) => Object.keys(b.body.output_config.format.schema.properties)[0]).filter((k) => ['micros', 'questions', 'summary'].includes(k));
  check(kinds.join(',') === 'micros,questions,summary', `objetivos e questões são gerados antes da aula (${kinds.join(',')})`);
  const microReq = bodies.find((b) => b.body.output_config.format.schema.properties.micros);
  check(microReq.body.messages[0].content.includes('<source') && !!microReq.body.output_config.format.schema.properties.micros.items.properties.source, 'objetivos usam o material e pedem a fonte de cada item');
  const qReq = bodies.find((b) => b.body.output_config.format.schema.properties.questions);
  check(qReq.body.system.includes('exactly 4 "options"') && !!qReq.body.output_config.format.schema.properties.questions.items.properties.source, 'questões com 4 alternativas (CFP) e fonte');
  // Página do módulo: anotações, peso, aula
  await page.click('.card.src');
  await page.waitForSelector('.parts');
  check((await page.inputValue('#t-w')) === '16.7', 'peso do módulo (CFP: pesos iguais, editáveis)');
  await page.fill('#t-notes', 'Lembrar: PV cai quando a taxa sobe.');
  await page.waitForFunction(() => document.getElementById('notes-st')?.textContent.includes('Salvo'));
  await page.click('.parts a[href^="#/ler/"]');
  await page.waitForSelector('article.lesson');
  const art = await page.textContent('article.lesson');
  check(art.includes('A ideia central') && art.includes('Para levar') && art.includes('Erros comuns') && !!(await page.$('nav.toc')), 'aula completa com seções, sumário, pontos-chave e erros comuns');
  check((await page.$$('article .katex')).length >= 2 && !(await page.$('article img')) && (await page.$$eval('article b', (e) => e.map((x) => x.textContent))).includes('taxa de desconto'), 'fórmulas desenhadas, negrito permitido e HTML da IA escapado');
  const lessonReq = bodies.find((b) => b.body.output_config.format.schema.properties.sections);
  check(lessonReq.body.messages[0].content.includes('Brazilian Portuguese') && lessonReq.body.fallbacks === 'default', 'pedido da aula leva o idioma e a troca automática de modelo');
  await page.click('[data-act=read]');
  await page.waitForFunction(() => document.querySelector('.done')?.textContent.includes('Lida em'));
  await page.goto('http://localhost:8765/#/notas');
  await waitTitle('Minhas anotações');
  check((await page.textContent('main')).includes('PV cai quando a taxa sobe'), 'anotações do módulo salvas e listadas');

  // ---- 5. Hoje → Sessão mista (objetivos novos, questões com confiança, revisões) ----
  await page.click('#tabs a[data-tab=hoje]');
  await page.waitForSelector('.sess');
  const hoje = await page.textContent('main');
  check(/Bom dia|Boa tarde|Boa noite/.test(hoje) && hoje.includes('0 revisões · 3 objetivos novos · 3 questões mistas') && hoje.includes('Prontidão') && hoje.includes('para calibrar'), 'Hoje: saudação, prontidão (ainda sem dados) e sessão de hoje');
  await page.screenshot({ path: path.join(OUT, 'v3-2-hoje.png'), fullPage: true });
  await page.click('[data-act=start]');
  await page.waitForSelector('.sessbar');
  check(!(await page.isVisible('#tabs')), 'sessão esconde as abas e mostra a barra "Sessão · itens · pausar"');
  let nQ = 0, nRev = 0, sawConf = false, sawSrc = false, paused = false, exOk = false, exCache = false, exRev = false, repInQ = false;
  for (let i = 0; i < 25; i++) {
    await page.waitForSelector('[data-act=got], [data-act=confirm], [data-act=show], .end');
    if (await page.$('.end')) break;
    if (await page.$('[data-act=got]')) {
      if (!paused) { // pausa no meio e continua pelo Hoje
        paused = true;
        await page.click('[data-act=pause]');
        await page.waitForSelector('[data-act=resume]');
        await page.click('[data-act=resume]');
        await page.waitForSelector('[data-act=got]');
      }
      await page.$eval('[data-act=got]', (b) => b.click()); await page.waitForFunction((n) => !document.querySelector('[data-act=got]') || document.querySelector('.sesshead')?.textContent !== n, await page.textContent('.sesshead')); continue;
    }
    if (await page.$('[data-act=confirm]')) {
      sawConf = sawConf || (await page.$$('.conf button')).length === 3;
      sawSrc = sawSrc || (await page.textContent('.srcchip')).includes('Apostila CFP');
      if (nQ === 0) await page.screenshot({ path: path.join(OUT, 'v3-3-questao.png'), fullPage: true });
      await page.click('.conf button[data-c="2"]');
      await page.locator('[data-act=pick]', { hasText: nQ === 0 ? '90,9' : '100' }).click();
      await page.click('[data-act=confirm]');
      await page.waitForSelector('[data-act=next]');
      if (nQ === 0) {
        const n0 = bodies.length;
        await page.click('.exb[data-m=analogia]');
        await page.waitForSelector('.exbox');
        const exReq = bodies.slice(n0).find((b) => b.body.output_config.format.schema.properties.text);
        exOk = (await page.textContent('.exbox')).includes('Com analogia') && !!(await page.$('.exbox .katex')) && exReq?.body.model === 'claude-sonnet-5-5' && exReq.body.system.includes('ONE concrete everyday analogy') && exReq.body.messages[0].content.includes('The learner chose');
        await page.click('.exb[data-m=simples]'); await page.waitForFunction(() => document.querySelector('.exbox b')?.textContent === 'Simples');
        const n1 = bodies.length;
        await page.click('.exb[data-m=analogia]'); await page.waitForFunction(() => document.querySelector('.exbox b')?.textContent === 'Com analogia');
        exCache = bodies.length === n1 && !!(await page.$('.exb.has[data-m=analogia]'));
        repInQ = !!(await page.$('.report [data-act=rep]'));
        await page.screenshot({ path: path.join(OUT, 'v3-3b-explicar.png'), fullPage: true });
      }
      nQ++;
      await page.click('[data-act=next]'); continue;
    }
    await page.click('[data-act=show]');
    await page.waitForSelector('.grades');
    exRev = exRev || (await page.$$('.explain .exb')).length === 5;
    await page.click(`[data-act=grade][data-g="${nRev === 0 ? 1 : 3}"]`);
    nRev++;
  }
  await page.waitForSelector('.end');
  const endTxt = await page.textContent('main');
  check(sawConf && sawSrc && nQ === 3, 'questões pedem a confiança antes e mostram a fonte');
  check(paused, 'pausar guarda a sessão e "Continuar" volta de onde parou');
  check(exOk, '"Explicar de outro jeito": explicação curta, com fórmula, pelo Sonnet, considerando a alternativa errada');
  check(exCache, 'explicação já gerada fica guardada (tocar de novo não chama a IA)');
  check(exRev, 'revisão de objetivo também oferece os 5 jeitos de explicar');
  check(repInQ, 'questão respondida tem "Reportar erro"');
  check(endTxt.includes('Sessão concluída') && endTxt.includes('4 revisões') && endTxt.includes('2/3 questões certas') && endTxt.includes('1 erro(s) com "certeza"'), 'fim da sessão: revisões (com "não lembrei" repetido), acertos e erros com certeza');
  check((await page.textContent('.card.badge.new')).includes('Primeiro passo'), 'conquista nova aparece no fim da sessão');
  await page.screenshot({ path: path.join(OUT, 'v3-4-fim.png'), fullPage: true });
  await page.click('a[href="#/hoje"]');
  await page.waitForSelector('.loss');
  const hoje2 = await page.textContent('main');
  check(hoje2.includes('Onde você mais perde pontos') && hoje2.includes('67%') && hoje2.includes('Meta do dia 4/20') && hoje2.includes('Sessão de hoje feita'), 'Hoje depois da sessão: onde perde pontos, meta do dia e sessão feita');

  // ---- 6. Simulado (alternativas embaralhadas) ----
  await page.click('#tabs a[data-tab=sim]');
  await waitTitle('Simulados');
  await page.selectOption('#s-n', '5');
  await page.click('[data-act=start]');
  await page.waitForSelector('#clock');
  await page.screenshot({ path: path.join(OUT, 'v3-5-sim.png'), fullPage: true });
  for (let i = 0; i < 5; i++) {
    await page.locator('[data-act=ans]', { hasText: i < 3 ? '100' : '90,9' }).click();
    if (await page.$('[data-act=next]')) await page.click('[data-act=next]'); else await page.click('[data-act=finish]');
  }
  await page.waitForSelector('.hero .big');
  check((await page.textContent('.hero .big')).trim() === '60%' && (await page.$$('details.corr')).length === 5 && (await page.$$('details.corr .explain')).length === 5, 'simulado: nota, por módulo e correção (com "explicar de outro jeito")');
  await page.click('#tabs a[data-tab=sim]');
  await waitTitle('Simulados');
  check((await page.textContent('label:has(#s-wrong)')).includes('(2)'), 'opção "só as que errei" com as 2 erradas');

  // ---- 7. Mapa de domínio, revisar um objetivo, desafio e progresso ----
  await page.click('#tabs a[data-tab=mapa]');
  await waitTitle('Mapa de domínio');
  check((await page.$$('.mod')).length === 6 && (await page.$$('.mod:first-of-type .tile.t-l')).length === 3 && (await page.textContent('.mod')).includes('peso 16,7%'), 'mapa: 6 módulos com peso; objetivos revisados aparecem como "aprendendo"');
  await page.screenshot({ path: path.join(OUT, 'v3-6-mapa.png'), fullPage: true });
  await page.click('.mod .tile');
  await page.waitForSelector('[data-act=show]');
  await page.click('[data-act=show]'); await page.click('[data-act=grade][data-g="3"]');
  await page.waitForSelector('.end');
  check((await page.textContent('main')).includes('1 micro-aula(s) revisada(s)') || (await page.textContent('main')).includes('1 revis'), 'tocar num quadrado revisa só aquele objetivo');
  await page.click('[data-act=tomapa]');
  await waitTitle('Mapa de domínio');
  await page.click('.mod .modh');
  await page.waitForSelector('[data-act=challenge]');
  await page.click('[data-act=challenge]');
  await page.waitForSelector('#clock');
  check((await page.textContent('main')).includes('Desafio · 1 de 6'), 'desafio do módulo abre um mini-simulado do módulo');
  for (let i = 0; i < 6; i++) {
    await page.locator('[data-act=ans]', { hasText: '100' }).click();
    if (await page.$('[data-act=next]')) await page.click('[data-act=next]'); else await page.click('[data-act=finish]');
  }
  await page.waitForSelector('.win');
  check((await page.textContent('.hero')).includes('100%'), 'desafio superado com 70% ou mais');
  await page.goto('http://localhost:8765/#/progresso');
  await waitTitle('Progresso');
  const prog = await page.textContent('main');
  check(prog.includes('prontidão') && prog.includes('1/6') && prog.includes('Conquistas') && prog.includes('peso 16,7%'), 'progresso detalhado: prontidão, aulas lidas, módulos e conquistas');
  await page.click('#tabs a[data-tab=hoje]');
  await page.waitForSelector('.readiness');
  check(/\d+%/.test(await page.textContent('.readiness .rtxt')), 'prontidão calibrada depois de 10+ respostas');
  await page.screenshot({ path: path.join(OUT, 'v3-7-hoje-calibrado.png'), fullPage: true });

  // ---- 7b. Revisão rápida do módulo: dúvidas comuns, resumo de 1 página, questões mais prováveis, guia ----
  await page.click('#tabs a[data-tab=fontes]');
  await waitTitle('Fontes');
  await page.click('.card.src');
  await page.waitForSelector('[data-act=gen][data-k=faq]');
  const tidCfp = page.url().split('/').pop();
  await page.click('[data-act=gen][data-k=faq]');
  await page.waitForSelector('a[href^="#/duvidas/"]', { timeout: 20000 });
  await page.click('[data-act=gen][data-k=sheet]');
  await page.waitForSelector('a[href^="#/resumo/"]', { timeout: 20000 });
  await page.click('[data-act=gen][data-k=likely]');
  await page.waitForFunction(() => document.querySelector('main')?.textContent.includes('questões, entram nos simulados'), null, { timeout: 20000 });
  const likReq = bodies.find((b) => b.body.system.includes('MOST LIKELY'));
  check(!!likReq && !!likReq.body.output_config.format.schema.properties.questions.items.properties.why, 'questões "mais prováveis" pedidas com o motivo de cada uma');
  await page.screenshot({ path: path.join(OUT, 'v3-8-modulo.png'), fullPage: true });
  await page.click('a[href^="#/duvidas/"]');
  await page.waitForSelector('.faq');
  check((await page.$$('.faq')).length === 2 && !!(await page.$('.faq .katex')), 'dúvidas mais comuns do módulo, com resposta');
  await page.click('[data-act=back]');
  await page.click('a[href^="#/resumo/"]');
  await page.waitForSelector('.sheet');
  check((await page.$$('.sheet .sbox')).length === 4 && !!(await page.$('.sheet .katex')) && (await page.textContent('.sheet')).includes('Pegadinhas') && !!(await page.$('[data-act=print]')), 'resumo de 1 página: blocos, fórmula, pegadinhas, exemplo e imprimir');
  await page.screenshot({ path: path.join(OUT, 'v3-9-resumo.png'), fullPage: true });
  await page.click('#tabs a[data-tab=sim]');
  await waitTitle('Simulados');
  check((await page.textContent('label:has(#s-likely)')).includes('(6)'), 'simulado: opção "só as mais prováveis"');
  await page.selectOption('#s-n', '5');
  await page.selectOption('#s-dist', 'w');
  await page.check('#s-likely');
  await page.click('[data-act=start]');
  await page.waitForSelector('#clock');
  check((await page.textContent('main')).includes('de 5'), 'simulado pelos pesos da prova com as questões mais prováveis');
  await page.click('[data-act=quit]');
  await waitTitle('Simulados');
  await page.goto('http://localhost:8765/#/guia');
  await waitTitle('CFP (Planejar)');
  check((await page.$$('.gmod')).length === 6 && (await page.$$('.gmod:first-of-type .sbox')).length === 4 && (await page.textContent('[data-act=genmiss]')).includes('5 resumo'), 'guia de estudos do curso: resumos por módulo e botão para gerar os que faltam');
  await page.screenshot({ path: path.join(OUT, 'v3-10-guia.png'), fullPage: true });
  // ---- 7c. Reportar erro: a IA corrige o item mantendo o histórico; ou remove ----
  await page.goto('http://localhost:8765/#/micro/' + tidCfp);
  await page.waitForSelector('.card.micro');
  check((await page.$$('.card.micro .warnchip')).length === 1, 'objetivo com regra que muda com o tempo mostra o aviso "confira a vigente"');
  await page.click('.card.micro >> nth=0 >> [data-act=rep]');
  await page.fill('.repform textarea', 'A alíquota citada mudou em 2025.');
  const nb = bodies.length;
  await page.click('[data-act=repfix]');
  await page.waitForSelector('.report .exbox');
  const fixReq = bodies.slice(nb).find((b) => b.body.output_config.format.schema.properties.changed);
  const fixedM = await idb(async (all, tid) => (await all('micros')).filter((m) => m.topicId === tid).find((m) => m.fixedAt), tidCfp);
  check((await page.textContent('.report .exbox')).includes('Corrigido') && fixReq?.body.messages[0].content.includes('A alíquota citada mudou') && fixedM?.title === 'Ideia corrigida' && fixedM.reps > 0 && fixedM.dated === true, 'reportar erro: a IA corrige o item e mantém o histórico de revisão');
  await page.screenshot({ path: path.join(OUT, 'v3-11-reportar.png'), fullPage: true });
  await page.click('.card.micro >> nth=1 >> [data-act=rep]');
  await page.click('.card.micro >> nth=1 >> [data-act=repdel]');
  await page.waitForFunction(() => document.querySelectorAll('.card.micro').length === 2);
  check((await idb(async (all, tid) => (await all('micros')).filter((m) => m.topicId === tid).length, tidCfp)) === 2, 'reportar erro: remover tira o item das revisões');
  // ---- 7d. Tutor socrático do módulo ----
  await page.goto('http://localhost:8765/#/aula/' + tidCfp);
  await page.click('a[href^="#/tutor/"]');
  await page.waitForSelector('[data-act=start]');
  check(!(await page.isVisible('#tabs')), 'tutor abre em tela cheia (sem abas)');
  const nt = bodies.length;
  await page.click('[data-act=start]');
  await page.waitForSelector('.bub.tutor:not(.typing)');
  const tuReq = bodies.slice(nt).find((b) => b.body.output_config.format.schema.properties.verdict);
  check((await page.textContent('.chat')).includes('O que acontece com o PV') && tuReq?.body.model === 'claude-sonnet-5-5' && tuReq.body.system.includes('Socratic') && tuReq.body.messages[0].content.includes('Ideia corrigida'), 'tutor faz a primeira pergunta usando os objetivos do módulo');
  await page.fill('#tu-a', 'Cai, porque o desconto é maior.');
  await page.click('[data-act=send]');
  await page.waitForSelector('.vd.v-correct');
  await page.click('[data-act=dunno]');
  await page.waitForSelector('.gapnote');
  const gapM = await idb(async (all, tid) => (await all('micros')).filter((m) => m.topicId === tid && m.source === 'tutor'), tidCfp);
  check((await page.$$('.bub.me')).length === 2 && !!(await page.$('.vd.v-wrong')) && gapM.length === 1 && gapM[0].state === 'new', 'resposta certa e "não sei": a lacuna vira objetivo novo no Mapa');
  await page.screenshot({ path: path.join(OUT, 'v3-12-tutor.png'), fullPage: true });
  await page.click('[data-act=finish]');
  await page.waitForSelector('[data-act=restart]');
  await page.reload();
  await page.waitForSelector('.exbox');
  check((await page.textContent('.exbox')).includes('Resumo da conversa') && (await page.$$('.bub')).length === 6 && (await page.textContent('.kicker')).includes('1 de 2 certas'), 'encerrar mostra o resumo; a conversa fica guardada');
  await page.goto('http://localhost:8765/#/hoje');
  await page.waitForSelector('.inpick');

  // ---- 8. Trocar de curso: CFA não mistura com CFP ----
  await page.selectOption('.inpick', { label: 'CFA Level II' });
  await page.click('#tabs a[data-tab=fontes]');
  await waitTitle('Fontes');
  const cfa = await page.textContent('main');
  check(cfa.includes('Quantitative Methods') && !cfa.includes('Planejamento') && !cfa.includes('Apostila'), 'CFA Level II tem só os módulos dele');
  await page.click('#tabs a[data-tab=mapa]');
  await waitTitle('Mapa de domínio');
  check((await page.textContent('main')).includes('peso 12,5%') && !(await page.$('.tile')), 'pesos oficiais do CFA no mapa; objetivos do CFP não aparecem');
  await page.click('#tabs a[data-tab=hoje]');
  await page.waitForSelector('.sess');
  check((await page.textContent('.sess')).includes('Adicione uma fonte'), 'Hoje do CFA sem conteúdo convida a adicionar fonte');

  // ---- 9. Erro de geração aparece no módulo ----
  await page.click('#tabs a[data-tab=fontes]');
  await waitTitle('Fontes');
  failNext = 4; expect401 = true;
  await page.click('.card.src');
  await page.waitForSelector('[data-act=gen][data-k=lesson]');
  await page.click('[data-act=gen][data-k=lesson]');
  await page.waitForSelector('.part .st.bad', { timeout: 20000 });
  expect401 = false;
  check((await page.textContent('.part .st.bad')).includes('Chave da API inválida'), 'erro de geração aparece com motivo claro');

  // ---- 10. Backup ----
  await page.click('a[href="#/ajustes"]:visible');
  await waitTitle('Ajustes');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=export]')]);
  const bk = path.join(OUT, 'estudos2-backup.json'); await dl.saveAs(bk);
  const bj = JSON.parse(fs.readFileSync(bk, 'utf8'));
  check(bj.app === 'estudos2' && bj.courses.length === 3 && bj.micros.length === 3 && bj.attempts.length === 2, 'backup exporta cursos, objetivos, simulado e desafio');
  await page.setInputFiles('input[data-change=import]', bk);
  await page.waitForSelector('.card.src');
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
    await page.goto('http://localhost:8765/#/fontes');
    await page.waitForSelector('.card.src');
    const tid = await page.$$eval('.card.src', (as) => as.find((a) => !/\d+ objetivo/.test(a.textContent)).getAttribute('href').split('/').pop());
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
