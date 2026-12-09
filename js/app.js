import { db, uid, settings, legacySettings, changes } from './db.js';
import { newState, schedule, retrievability, previewLabel } from './fsrs.js';
import { extract, chunk, looksScanned } from './ingest.js';
import { generateBlock, testKey, suggestExam, gradeEssay, planTopic, diagnose, gradeRecall, fixItem, varyQuestion, aiReady, submitBatch, batchResults, parseBlock, MODELS } from './ai.js';
import { cfaExam, blankExam, topicName, topicWeight, LANGS, FORMATS } from './topics.js';

const $app = document.getElementById('app');
const DAY = 86400000;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nl = (s) => esc(s).replace(/\n/g, '<br>');
const LETTERS = ['A', 'B', 'C', 'D', 'E'];
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const dayKey = (ts) => new Date(ts).toLocaleDateString('sv');

// Prova ativa (recarregada a cada rota). Biblioteca, Hoje, Simulado e Progresso mostram só os dados dela.
let exam = null;
let exams = [];
let examsById = {};
const mine = (rows) => rows.filter((r) => r.examId === exam?.id);
const optLabel = (q, j) => (q.tf ? '' : `<b>${LETTERS[j]}</b> `);
const ansName = (q) => (q.essay ? 'dissertativa' : q.tf ? esc(q.options[q.correct]) : LETTERS[q.correct]);
// Item set: caso-base mostrado acima da questão (aberto na primeira questão do caso).
const vignetteHtml = (q, open) => (q.vignette ? `<details class="vignette" ${open ? 'open' : ''}><summary>Caso${open ? '' : ' (o mesmo da anterior)'}</summary><div class="src">${nl(q.vignette)}</div></details>` : '');
const srcLabel = (b) => (b.kind === 'ai' ? 'sem material' : `${b.kind === 'slides' ? 'slides' : 'p.'} ${b.pageFrom}–${b.pageTo}`);
const fmtLabel = (e) => (e.format === 'tf' ? 'certo/errado' : `${e.options} alternativas${e.format === 'itemset' ? ', item set' : e.format === 'essay' ? ' + dissertativas' : ''}`);

let handlers = {};
// Ações disponíveis em qualquer tela.
const GLOBAL_ACTS = { pollnow: async () => { await queue.poll(); route(); } };
let view = { name: '', cleanup: null };

// ---------- Utilidades de interface ----------
function toast(msg, ms = 2600) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), ms);
}

// Fórmulas: KaTeX (vendor/katex) troca o texto pela versão renderizada; se falhar, fica o texto puro.
function renderMath(root) {
  for (const el of root.querySelectorAll('[data-tex]')) {
    try {
      const d = document.createElement('div');
      d.className = 'tex';
      window.katex.render(el.dataset.tex, d, { throwOnError: true, displayMode: true });
      el.replaceWith(d);
    } catch { /* mantém o texto puro */ }
  }
}

function render(html, h = {}) {
  handlers = h;
  $app.innerHTML = html;
  renderMath($app);
  window.scrollTo(0, 0);
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = handlers[el.dataset.act] || GLOBAL_ACTS[el.dataset.act];
  if (fn) { e.preventDefault(); fn(el, e); }
});
document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change]');
  if (el && handlers[el.dataset.change]) handlers[el.dataset.change](el, e);
});

function setNav(name) {
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('on', a.dataset.tab === name));
}

const topicOptions = (sel) => exam.topics.map((t) => `<option value="${esc(t.code)}" ${t.code === sel ? 'selected' : ''}>${esc(t.name)}</option>`).join('');
const AUTO = '__auto';
// Matéria pelo texto do bloco: procura o nome (e o código) de cada matéria, com peso maior no título.
const norm = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function detectTopic(title, text) {
  const t = norm(title), body = norm(String(text || '').slice(0, 2500));
  let best = null, bestScore = 0;
  for (const tp of exam.topics) {
    const name = norm(tp.name);
    const words = name.split(/[^a-z0-9]+/).filter((w) => w.length > 3);
    const count = (hay, needle) => (needle ? hay.split(needle).length - 1 : 0);
    let score = count(t, name) * 10 + count(body, name) * 3;
    for (const w of words) score += (t.includes(w) ? 2 : 0) + Math.min(3, count(body, w)) * 0.3;
    if (new RegExp(`\\b${norm(tp.code)}\\b`).test(t)) score += 4;
    if (score > bestScore) { best = tp.code; bestScore = score; }
  }
  return bestScore >= 2 ? best : null;
}

const examPicker = () => `<select class="exam-pick" data-change="pickexam" aria-label="Prova ativa">
  ${exams.map((e) => `<option value="${esc(e.id)}" ${e.id === exam.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}
  <option value="__new">＋ Nova prova…</option></select>`;
const pickExam = (el) => { if (el.value === '__new') return go('#/exam/new'); settings.set({ activeExam: el.value }); route(); };

// ---------- Fila de geração por IA ----------
// Sem conta: gera um bloco por vez, aqui (precisa do app aberto). Com conta: envia todos num lote ao servidor.
const queue = {
  running: false,
  current: null,
  pct: 0,   // progresso estimado do bloco atual (0-1)
  done: 0,  // blocos terminados nesta rodada
  total: 0, // blocos nesta rodada (terminados + na fila)
  listeners: new Set(),
  notify() { this.listeners.forEach((f) => f()); },
  async add(blockIds) {
    for (const id of blockIds) {
      const b = await db.get('blocks', id);
      if (b && (b.status === 'raw' || b.status === 'error' || (b.status === 'queued' && !this.running))) { b.status = 'queued'; b.error = ''; b.retries = 0; await db.put('blocks', b); }
    }
    this.run();
  },
  async runBatch() {
    if (this.running) return;
    this.running = true;
    try {
      const qd = await db.byIndex('blocks', 'status', 'queued');
      if (!qd.length) return;
      const items = [];
      for (const b of qd) items.push({ block: b, exam: examsById[b.examId] || (await db.get('exams', b.examId)) || exam });
      try {
        const batchId = await submitBatch(items);
        await db.putMany('blocks', qd.map((b) => ({ ...b, status: 'batched', batchId, batchedAt: Date.now(), error: '' })));
        toast(`${qd.length} bloco(s) enviados para gerar no servidor. Pode fechar o app; o conteúdo aparece quando você voltar.`, 6000);
      } catch (e) {
        await db.putMany('blocks', qd.map((b) => ({ ...b, status: 'error', error: e.message })));
        toast(e.message, 6000);
      }
    } finally { this.running = false; this.notify(); }
  },
  // Confere os lotes pendentes e salva os blocos prontos.
  async poll() {
    if (this.polling || !settings.get().acctToken || !navigator.onLine) return;
    this.polling = true;
    try {
      const pend = await db.byIndex('blocks', 'status', 'batched');
      for (const batchId of [...new Set(pend.map((b) => b.batchId))]) {
        let r;
        try { r = await batchResults(batchId); } catch { continue; }
        if (!r.ended) continue;
        for (const it of r.results) {
          const b = await db.get('blocks', it.id);
          if (!b || b.status !== 'batched') continue; // excluído ou já resolvido
          const ex = examsById[b.examId] || (await db.get('exams', b.examId)) || exam;
          try {
            if (it.error) throw new Error(it.error);
            await saveGenerated(b, parseBlock(it.text, ex));
          } catch (e) { b.status = 'error'; b.error = e.message; await db.put('blocks', b); }
        }
        const left = (await db.byIndex('blocks', 'status', 'batched')).filter((b) => b.batchId === batchId);
        for (const b of left) { b.status = 'error'; b.error = 'O servidor não devolveu este bloco. Tente gerar de novo.'; await db.put('blocks', b); }
        toast('Conteúdo novo gerado no servidor está pronto.');
      }
    } finally { this.polling = false; this.notify(); }
  },
  async run() {
    if (this.running) return;
    if (!aiReady()) { toast('Entre na sua conta ou coloque a chave da API em Ajustes para gerar o conteúdo.'); return; }
    if (settings.get().acctToken) return this.runBatch();
    this.running = true;
    this.done = 0;
    let lock = null;
    try { lock = await navigator.wakeLock?.request('screen'); } catch { /* sem wake lock */ }
    try {
      for (;;) {
        const next = (await db.byIndex('blocks', 'status', 'queued')).sort((a, b) => a.createdAt - b.createdAt || a.order - b.order)[0];
        if (!next) break;
        this.current = next.id;
        this.pct = 0;
        this.total = this.done + (await db.byIndex('blocks', 'status', 'queued')).length;
        next.status = 'generating';
        await db.put('blocks', next);
        this.notify();
        try {
          const { data } = await generateBlock(next, examsById[next.examId] || (await db.get('exams', next.examId)) || exam, (p) => { this.pct = p; paintProgress(); });
          await saveGenerated(next, data);
          this.pct = 1;
        } catch (e) {
          next.status = 'error';
          next.error = e.message;
          if (await db.get('blocks', next.id)) await db.put('blocks', next); // pode ter sido excluído durante a geração
          this.done--; // não conta como terminado
          if (/chave|Configure|Limite|conexão/i.test(e.message)) { toast(e.message, 5000); break; }
        }
        this.done++;
        this.notify();
      }
    } finally {
      this.running = false;
      this.current = null;
      lock?.release?.();
      this.notify();
    }
  },
};

// Barra de progresso da geração: atualiza só os elementos da barra (sem redesenhar a tela).
const genStatusText = () => `⚙️ Gerando bloco ${Math.min(queue.done + 1, Math.max(queue.total, 1))} de ${Math.max(queue.total, 1)} · ${queue.pct ? `${Math.round(queue.pct * 100)}%` : 'preparando (a IA está lendo o material)…'}`;
let batchedCount = 0; // blocos gerando no servidor (atualizado a cada rota)
const batchCard = () => (batchedCount ? `<section class="card" id="batch-card"><p class="small">☁️ Gerando no servidor: ${batchedCount} bloco(s). Pode fechar o app; o conteúdo aparece quando você voltar (em geral, minutos).</p><button class="btn small" data-act="pollnow">Verificar agora</button></section>` : '');
const genCard = () => batchCard() + (queue.running ? `<section class="card" id="gen-card"><p class="small" id="gen-status">${genStatusText()}</p>
  <div class="bar"><i id="gen-bar" style="width:${Math.round(queue.pct * 100)}%"></i></div>
  <p class="muted small">Mantenha o app aberto e a tela ligada. Se sair, a geração continua quando você voltar.</p></section>` : '');
let paintT = 0;
function paintProgress() {
  const now = Date.now();
  if (now - paintT < 200) return; // no máximo ~5 atualizações por segundo
  paintT = now;
  const w = `${Math.round(queue.pct * 100)}%`;
  const st = document.getElementById('gen-status'); if (st) st.textContent = genStatusText();
  const bar = document.getElementById('gen-bar'); if (bar) bar.style.width = w;
  document.querySelectorAll(`[data-prog="${queue.current}"]`).forEach((el) => { el.style.width = w; });
}

// Índice do objetivo de aprendizagem (LOS) que o item testa; null se inválido ou ausente.
const loOk = (lo, data) => (Number.isInteger(lo) && lo >= 0 && lo < (data.los?.length || 0) ? lo : null);

async function saveGenerated(block, data) {
  if (!(await db.get('blocks', block.id))) return; // material excluído enquanto gerava: não recria bloco nem cards
  const now = Date.now();
  block.title = data.title || block.title;
  block.lesson = {
    intro: data.intro || '', los: data.los, summary: data.summary, key_concepts: data.key_concepts, formulas: data.formulas,
    exam_traps: data.exam_traps, mnemonic: data.mnemonic, recall_prompt: data.recall_prompt,
  };
  block.status = 'ready';
  block.generatedAt = now;
  const oldCards = await db.byIndex('cards', 'blockId', block.id);
  const oldQs = await db.byIndex('questions', 'blockId', block.id);
  await db.delMany('cards', oldCards.filter((c) => !c.manual).map((c) => c.id));
  await db.delMany('questions', oldQs.map((q) => q.id));
  await db.putMany('cards', (data.cards || []).map((c) => ({
    id: uid(), examId: block.examId, blockId: block.id, topic: block.topic, type: c.type, front: c.front, back: c.back, lo: loOk(c.lo, data),
    active: false, ...newState(), due: Infinity,
  })));
  await db.putMany('questions', (data.mcqs || []).map((q) => ({
    id: uid(), examId: block.examId, blockId: block.id, topic: block.topic, stem: q.stem, options: q.options, correct: q.correct,
    explanation: q.explanation, difficulty: q.difficulty, tf: !!q.tf, lo: loOk(q.lo, data), attempts: 0, wrong: 0, inErrorLog: false,
    ...(q.vignette ? { vignette: q.vignette, setNo: q.setNo } : {}), ...(q.essay ? { essay: true, rubric: q.rubric } : {}),
  })));
  await db.put('blocks', block);
}

// ---------- Consultas comuns ----------
// Itens para revisar agora: cards e questões vencidos (questões marcadas com _q).
async function dueCards(allExams = settings.get().reviewAll) {
  const now = Date.now();
  const ok = (x) => x.active && x.due <= now && (allExams || x.examId === exam.id);
  const [cards, qs] = await Promise.all([db.all('cards'), db.all('questions')]);
  return [...cards.filter(ok), ...qs.filter((q) => !q.essay && ok(q)).map((q) => ({ ...q, _q: true }))];
}

async function streak() {
  const log = await db.all('log');
  const days = new Set(log.filter((l) => l.type === 'review' || l.type === 'study' || (l.type === 'question' && !l.pretest)).map((l) => dayKey(l.ts)));
  let n = 0;
  let d = new Date();
  if (!days.has(dayKey(d))) d = new Date(Date.now() - DAY);
  while (days.has(dayKey(d))) { n++; d = new Date(d.getTime() - DAY); }
  return n;
}

// Desempenho por matéria: retenção média estimada (FSRS) e acerto em questões (sem pré-teste).
async function topicPerf() {
  const [cards, log] = await Promise.all([db.all('cards').then(mine), db.all('log').then(mine)]);
  const now = Date.now();
  const perf = {};
  for (const t of exam.topics) {
    const rc = cards.filter((c) => c.topic === t.code && c.active && c.state !== 'new');
    const ql = log.filter((l) => l.type === 'question' && !l.pretest && l.topic === t.code);
    const ret = rc.length ? rc.reduce((a, c) => a + retrievability(c, now), 0) / rc.length : null;
    const acc = ql.length ? ql.filter((l) => l.correct).length / ql.length : null;
    const known = [ret, acc].filter((x) => x !== null);
    perf[t.code] = { ret, acc, score: known.length ? known.reduce((a, x) => a + x, 0) / known.length : null };
  }
  return perf;
}

// Escolhe os próximos blocos: prioridade = peso × (1 − cobertura) × fraqueza.
// Fraqueza vai de 1 (domina a matéria) a 2 (não lembra nada); matéria sem dados conta 1,5.
const weakness = (p) => (p?.score == null ? 1.5 : 2 - p.score);
async function nextBlocks(n) {
  const [blocks, perf] = await Promise.all([db.all('blocks').then(mine), topicPerf()]);
  const byTopic = {};
  for (const b of blocks) (byTopic[b.topic] ||= []).push(b);
  const pick = [];
  const state = Object.entries(byTopic).map(([t, bs]) => {
    const pending = bs.filter((b) => b.status === 'ready' && !b.studiedAt).sort((a, b) => a.createdAt - b.createdAt || a.order - b.order);
    return { t, pending, studied: bs.filter((b) => b.studiedAt).length, total: bs.length };
  });
  const prio = (s) => topicWeight(exam, s.t) * (1 - s.studied / s.total) * weakness(perf[s.t]);
  while (pick.length < n) {
    const cand = state.filter((s) => s.pending.length);
    if (!cand.length) break;
    cand.sort((a, b) => prio(b) - prio(a));
    const s = cand[0];
    const p = perf[s.t];
    const pct = (x) => Math.round(100 * x) + '%';
    let why;
    if (p?.score != null && p.score < 0.7) why = `Matéria fraca: ${[p.ret != null ? `retenção ${pct(p.ret)}` : '', p.acc != null ? `acerto ${pct(p.acc)}` : ''].filter(Boolean).join(' · ')}`;
    else if (!s.studied) why = 'Matéria ainda não iniciada';
    else if (cand.length > 1 && cand.every((c) => topicWeight(exam, c.t) <= topicWeight(exam, s.t))) why = `Maior peso na prova (${topicWeight(exam, s.t)}%)`;
    else why = `Peso ${topicWeight(exam, s.t)}% · cobertura ${pct(s.studied / s.total)}`;
    pick.push({ ...s.pending.shift(), why });
    s.studied++;
  }
  return pick;
}

function daysToExam() {
  const d = exam.examDate;
  if (!d) return null;
  return Math.ceil((new Date(d + 'T12:00:00') - Date.now()) / DAY);
}

// ---------- HOJE ----------
async function viewToday() {
  setNav('today');
  const reviewAll = settings.get().reviewAll && exams.length > 1;
  const [due, blocks, questions, st, next, log] = await Promise.all([dueCards(reviewAll), db.all('blocks').then(mine), db.all('questions').then(mine), streak(), nextBlocks(exam.newBlocksPerDay), db.all('log')]);
  // Lembrete de backup: houve estudo depois do último backup e já passou uma semana (ou nunca fez, com estudo de mais de uma semana).
  const lastBk = settings.get().lastBackup || 0;
  const studyLog = log.filter((l) => (l.type === 'study' || l.type === 'review') && l.ts > lastBk);
  const since = lastBk || Math.min(...studyLog.map((l) => l.ts), Date.now());
  const needBackup = studyLog.length > 0 && daysSince(since) >= BACKUP_DAYS;
  const today = dayKey(Date.now());
  const studiedToday = blocks.filter((b) => b.studiedAt && dayKey(b.studiedAt) === today).length;
  const errors = questions.filter((q) => q.inErrorLog).length;
  const pendingGen = blocks.filter((b) => ['raw', 'queued', 'generating', 'batched', 'error'].includes(b.status)).length;
  const dte = daysToExam();
  const remaining = blocks.filter((b) => !b.studiedAt).length;
  let plan = '';
  if (dte !== null && dte > 0) {
    const studyDays = Math.max(1, dte - 21); // últimas 3 semanas: só revisão e simulados
    const perDay = Math.ceil(remaining / studyDays);
    plan = `<p class="muted small">Faltam ${remaining} blocos. Para fechar tudo 3 semanas antes da prova: <b>${perDay} bloco(s)/dia</b>.${perDay > exam.newBlocksPerDay ? ' Considere aumentar a meta em Ajustes.' : ''}</p>`;
  }
  const hello = blocks.length === 0;
  // Sessão de hoje: revisões vencidas (cards + questões) e os blocos novos que faltam para a meta do dia.
  const newLeft = Math.max(0, exam.newBlocksPerDay - studiedToday);
  const newToday = next.slice(0, newLeft);
  const nQ = due.filter((x) => x._q).length;
  const mins = Math.round((due.length - nQ) * 0.3 + nQ * 1.5 + newToday.reduce((a, b) => a + Math.max(10, Math.round(b.words / 120)), 0));
  // Prontidão (estimativa): por matéria, cobertura do material × desempenho, ponderado pelo peso; ajustada pelo último simulado.
  const perf = await topicPerf();
  const mastery = exam.topics.map((t) => {
    const bs = blocks.filter((b) => b.topic === t.code);
    const cov = bs.length ? bs.filter((b) => b.studiedAt).length / bs.length : 0;
    const sc = perf[t.code]?.score ?? (cov ? 0.6 : 0);
    return { t, cov, m: cov * sc };
  });
  const W = exam.topics.reduce((a, t) => a + (t.weight || 0), 0) || 1;
  let ready = mastery.reduce((a, x) => a + (x.t.weight || 0) * x.m, 0) / W;
  const lastMock = mine(log).filter((l) => l.type === 'mock').sort((a, b) => b.ts - a.ts)[0];
  const calibrated = lastMock && Date.now() - lastMock.ts < 30 * DAY;
  if (calibrated) ready = 0.5 * ready + 0.5 * (lastMock.right / lastMock.total);
  const anyStudied = mastery.some((x) => x.cov > 0);
  const weak = mastery.filter((x) => x.cov > 0 && x.m < 0.7).sort((a, b) => (b.t.weight || 0) * (1 - b.m) - (a.t.weight || 0) * (1 - a.m)).slice(0, 2);
  const pctR = Math.round(ready * 100);
  const ring = `<svg width="72" height="72" viewBox="0 0 72 72" aria-hidden="true"><circle cx="36" cy="36" r="29" fill="none" stroke="var(--line)" stroke-width="9"/>${anyStudied ? `<circle cx="36" cy="36" r="29" fill="none" stroke="var(--accent)" stroke-width="9" stroke-linecap="round" stroke-dasharray="${(182 * ready).toFixed(1)} 182" transform="rotate(-90 36 36)"/>` : ''}<text x="36" y="41" text-anchor="middle" font-size="16" font-weight="800" fill="currentColor">${anyStudied ? pctR + '%' : '–'}</text></svg>`;
  const canStart = due.length || newToday.length;
  render(`
    <header class="top">
      <h1>Hoje</h1>
      <div class="chips">
        ${dte !== null ? `<span class="chip">${dte > 0 ? `${dte} dias p/ prova` : 'Dia da prova!'}</span>` : ''}
        <span class="chip">🔥 ${st} dia(s)</span>
      </div>
      ${examPicker()}
    </header>
    ${hello ? `
      <section class="card hero">
        <h2>Próximo passo: conteúdo</h2>
        <p>As questões nascem dos blocos de estudo. Envie um PDF ou slides, ou deixe a IA escrever o conteúdo de uma matéria. O app divide tudo em blocos de ~15 min com micro-aula, flashcards e questões no estilo da prova.</p>
        <div class="row gap"><button class="btn primary" data-act="lib">📄 Enviar material</button><button class="btn" data-act="libai">🧠 Gerar com IA</button></div>
        ${!aiReady() ? '<p class="muted small">Antes, entre na sua conta (ou coloque a chave da API) em Ajustes.</p>' : ''}
      </section>` : ''}
    ${hello ? '' : `<section class="card session">
      <div class="ready">${ring}<div><b>Prontidão</b><p class="muted small">${anyStudied ? `Estimativa: material estudado × desempenho${calibrated ? ', ajustada pelo último simulado' : '. Faça um simulado para calibrar'}.` : 'Estude o primeiro bloco para começar a medir.'}</p></div></div>
      <div class="row"><h2>Sessão de hoje</h2><span class="big" title="revisões pendentes" aria-label="revisões pendentes">${due.length}</span></div>
      <p class="muted small">${due.length} revisão(ões)${nQ ? ` (${nQ} questão(ões))` : ''} · ${newToday.length} bloco(s) novo(s)${mins ? ` · ~${mins} min` : ''}</p>
      ${exams.length > 1 ? `<label class="check"><input type="checkbox" id="rv-all" data-change="scope" ${reviewAll ? 'checked' : ''}> Incluir revisões de todas as provas</label>` : ''}
      <button class="btn hi wide" data-act="review" ${canStart ? '' : 'disabled'}>${canStart ? 'Começar' : 'Tudo em dia 🎉'}</button>
      ${weak.length ? `<p class="small" style="margin:4px 0 2px"><b>Onde você mais perde pontos</b></p>${weak.map((x) => `<div class="row small"><span>${esc(x.t.name)}</span><span class="muted">${Math.round(x.m * 100)}%</span></div><div class="bar"><i style="width:${Math.round(x.m * 100)}%;${x.m < 0.5 ? 'background:var(--bad)' : ''}"></i></div>`).join('')}` : ''}
    </section>`}
    <section class="card">
      <div class="row"><h2>Próximos blocos</h2><span class="muted small">${studiedToday} de ${exam.newBlocksPerDay} hoje</span></div>
      ${plan}
      ${next.length ? next.map((b) => blockRow(b)).join('') : `<p class="muted small">${pendingGen ? `${pendingGen} bloco(s) aguardando geração na Biblioteca.` : 'Nenhum bloco pronto. Envie material na Biblioteca.'}</p>`}
    </section>
    ${needBackup ? `<section class="card warnbox" id="bk-remind"><p class="small">💾 ${lastBk ? `Último backup há ${daysSince(lastBk)} dias.` : 'Você ainda não fez backup.'} Seus dados ficam só neste aparelho.</p>
      <button class="btn small" data-act="backup">Fazer backup agora</button></section>` : ''}
    ${errors ? `<section class="card"><div class="row"><h2>Caderno de erros</h2><span class="big">${errors}</span></div>
      <button class="btn" data-act="errors">Refazer questões erradas</button></section>` : ''}
    ${genCard()}
  `, {
    lib: () => { libMode = ''; go('#/library'); },
    libai: () => { libMode = 'ai'; go('#/library'); },
    backup: exportBackup,
    pickexam: pickExam,
    scope: (el) => { settings.set({ reviewAll: el.checked }); viewToday(); },
    review: () => (due.length ? go('#/review') : newToday[0] && go('#/block/' + newToday[0].id)),
    errors: () => go('#/errors'),
    open: (el) => go('#/block/' + el.dataset.id),
  });
}

function blockRow(b) { // b.why: motivo da sugestão (só na tela Hoje)
  const icon = { raw: '⚪', queued: '⏳', generating: '⚙️', batched: '☁️', error: '⚠️', ready: '🔵' }[b.status] || '⚪';
  return `<button class="item" data-act="open" data-id="${b.id}">
    <span class="ico">${b.studiedAt ? '✅' : icon}</span>
    <span class="grow"><b>${esc(b.title)}</b><br><span class="muted small">${esc(topicName(examsById[b.examId] || exam, b.topic))} · ${srcLabel(b)} · ~${Math.max(10, Math.round(b.words / 120))} min</span>${b.why ? `<br><span class="why small">💡 ${esc(b.why)}</span>` : ''}${b.status === 'generating' ? `<span class="bar thin"><i data-prog="${b.id}" style="width:${queue.current === b.id ? Math.round(queue.pct * 100) : 0}%"></i></span>` : ''}</span>
    <span class="chev">›</span></button>`;
}

// ---------- BIBLIOTECA ----------
let libMode = '';   // painel aberto: '' | 'paste' | 'ai'
let addOpen = false; // "Adicionar conteúdo" aberto pelo usuário nesta sessão
document.addEventListener('toggle', (e) => { if (e.target.id === 'addbox') addOpen = e.target.open; }, true);
let libTopic = '';  // última matéria escolhida
const libPanel = () => {
  if (libMode === 'paste') return `<div class="panel">
    <input id="paste-name" placeholder="Título do material">
    <textarea id="paste-text" rows="8" placeholder="Cole aqui o texto (apostila, resumo, anotações…)"></textarea>
    <button class="btn primary" data-act="paste">Criar blocos</button>
    ${exam.kind === 'cfa' ? '<button class="btn small" data-act="sample">Usar texto de exemplo (CFA Level II)</button>' : ''}
  </div>`;
  if (libMode === 'ai') return `<div class="panel">
    <p class="small">A IA divide a matéria em blocos, do básico ao avançado, e escreve cada um pelo que já sabe do assunto. Bom para temas amplos e consagrados; não segue um livro específico.</p>
    <label class="lbl">Foco (opcional)</label>
    <input id="ns-focus" placeholder="Ex.: silogismo aristotélico">
    <label class="lbl">Quantos blocos</label>
    <select id="ns-n">${[1, 3, 5, 8].map((n) => `<option ${n === 3 ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <button class="btn primary" data-act="nosource">Planejar com IA</button>
  </div>`;
  return '<p class="muted small">O arquivo é lido no próprio aparelho. Só o texto de cada bloco vai para a IA na hora de gerar.</p>';
};

async function viewLibrary() {
  setNav('library');
  const [docs, blocks] = await Promise.all([db.all('docs').then(mine), db.all('blocks').then(mine)]);
  const byDoc = {};
  for (const b of blocks) (byDoc[b.docId] ||= []).push(b);
  docs.sort((a, b) => b.addedAt - a.addedAt);
  const isPending = (b) => b.status === 'raw' || b.status === 'error' || (b.status === 'queued' && !queue.running);
  const pendingAll = blocks.filter(isPending).length;
  render(`
    <header class="top"><h1>Biblioteca</h1><span class="chip">${esc(exam.name)}</span></header>
    ${genCard()}
    <details class="card addbox" id="addbox" ${addOpen || !docs.length || libMode ? 'open' : ''}>
      <summary>＋ Adicionar conteúdo</summary>
      <label class="lbl">1. Matéria</label>
      <select id="up-topic" data-change="topic">${exam.topics.length > 1 ? `<option value="${AUTO}" ${!libTopic || libTopic === AUTO ? 'selected' : ''}>🔎 Detectar pelo conteúdo de cada bloco</option>` : ''}${topicOptions(libTopic)}</select>
      <label class="lbl">2. Como?</label>
      <div class="choices">
        <label class="choice">
          <input type="file" id="up-file" accept=".pdf,.pptx,.txt,.md,application/pdf" multiple data-change="upload" hidden>
          <span class="ci">📄</span><b>Enviar arquivo</b><small>PDF, PPTX ou TXT</small>
        </label>
        <button class="choice ${libMode === 'paste' ? 'on' : ''}" data-act="mode" data-m="paste"><span class="ci">📋</span><b>Colar texto</b><small>Apostila, resumo, anotações</small></button>
        <button class="choice ${libMode === 'ai' ? 'on' : ''}" data-act="mode" data-m="ai"><span class="ci">🧠</span><b>Gerar com IA</b><small>Sem material: a IA escreve</small></button>
      </div>
      <div id="up-panel">${libPanel()}</div>
      <div id="up-status"></div>
    </details>
    ${pendingAll ? `<section class="card"><p class="small">${pendingAll} bloco(s) sem conteúdo gerado.</p>${!aiReady() ? '<p class="warn small">⚠️ Falta entrar na conta ou colocar a chave da API neste app (cada app/navegador guarda a sua). Veja Ajustes.</p>' : ''}<button class="btn" data-act="genall">Gerar todos</button></section>` : ''}
    ${docs.map((d) => {
      const bs = (byDoc[d.id] || []).sort((a, b) => a.order - b.order);
      const done = bs.filter((b) => b.studiedAt).length;
      const ready = bs.filter((b) => b.status === 'ready').length;
      return `<section class="card">
        <details ${docs.length <= 2 ? 'open' : ''}>
          <summary><b>${esc(d.name)}</b><br><span class="muted small">${d.topic ? esc(topicName(exam, d.topic)) : 'Várias matérias'} · ${bs.length} blocos · ${ready} prontos · ${done} estudados</span></summary>
          <div class="bar"><i style="width:${bs.length ? (100 * done / bs.length) : 0}%"></i></div>
          ${bs.map(blockRow).join('')}
          <div class="row gap">
            ${bs.some(isPending) ? `<button class="btn small" data-act="gendoc" data-id="${d.id}">Gerar pendentes</button>` : ''}
            <button class="btn small danger" data-act="deldoc" data-id="${d.id}">Excluir</button>
          </div>
        </details></section>`;
    }).join('')}
  `, {
    upload: (el) => handleUpload([...el.files], document.getElementById('up-topic').value),
    mode: (el) => {
      libMode = libMode === el.dataset.m ? '' : el.dataset.m;
      document.querySelectorAll('.choice[data-m]').forEach((c) => c.classList.toggle('on', c.dataset.m === libMode));
      document.getElementById('up-panel').innerHTML = libPanel();
      document.getElementById('up-panel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    },
    topic: (el) => { libTopic = el.value; },
    paste: () => {
      const text = document.getElementById('paste-text').value.trim();
      const name = document.getElementById('paste-name').value.trim() || `Texto colado ${new Date().toLocaleDateString('pt-BR')}`;
      if (text.split(/\s+/).length < 50) return toast('Cole um texto um pouco maior (pelo menos ~50 palavras).');
      const topic = document.getElementById('up-topic').value;
      libMode = ''; // fecha o painel: o progresso aparece no topo
      handleUpload([new File([text], name.replace(/[\\/]/g, '-') + '.txt', { type: 'text/plain' })], topic);
    },
    nosource: async (el) => {
      if (!aiReady()) return toast('Configure a chave da API em Ajustes.');
      const topic = document.getElementById('up-topic').value;
      if (topic === AUTO) return toast('Escolha a matéria no passo 1 (a IA precisa saber o assunto).');
      const focus = document.getElementById('ns-focus').value.trim();
      const n = +document.getElementById('ns-n').value;
      const examId = exam.id;
      el.disabled = true; el.textContent = 'Planejando…';
      try {
        const plan = await planTopic(exam, topicName(exam, topic), focus, n);
        if (!plan.length) throw new Error('a IA não devolveu um plano.');
        const now = Date.now();
        const name = `${topicName(exam, topic)}${focus ? `: ${focus}` : ''} (sem material)`;
        const doc = { id: uid(), examId, name, topic, kind: 'ai', pages: 0, addedAt: now };
        const blocks = plan.map((p, i) => ({
          id: uid(), examId, docId: doc.id, docName: name, topic, kind: 'ai', order: i, createdAt: now,
          title: `${i + 1}. ${p.title}`, text: p.scope, words: 1800, pageFrom: 0, pageTo: 0, status: 'raw',
        }));
        await db.put('docs', doc);
        await db.putMany('blocks', blocks);
        libMode = '';
        if (confirm(`${blocks.length} bloco(s) planejados para "${name}". Gerar o conteúdo agora? (usa a API do Claude)`)) await queue.add(blocks.map((b) => b.id));
        viewLibrary();
      } catch (e) { toast(e.message, 5000); el.disabled = false; el.textContent = 'Planejar com IA'; }
    },
    sample: async () => {
      // Texto de exemplo para testar sem material próprio (exemplos/, escrito para o app).
      try {
        const r = await fetch('./exemplos/cfa-l2-free-cash-flow.txt');
        if (!r.ok) throw new Error(r.status);
        document.getElementById('paste-text').value = await r.text();
        document.getElementById('paste-name').value = 'Exemplo: Free Cash Flow Valuation';
        const eq = exam.topics.find((t) => t.code === 'EQ');
        if (eq) document.getElementById('up-topic').value = 'EQ';
        toast('Texto de exemplo carregado. Toque em "Criar blocos".');
      } catch { toast('Não consegui carregar o exemplo (precisa de internet na primeira vez).'); }
    },
    open: (el) => go('#/block/' + el.dataset.id),
    genall: async () => { await queue.add(blocks.filter(isPending).map((b) => b.id)); viewLibrary(); },
    gendoc: async (el) => { await queue.add((byDoc[el.dataset.id] || []).filter(isPending).map((b) => b.id)); viewLibrary(); },
    deldoc: async (el) => {
      if (!confirm('Excluir este material, seus blocos, cards e questões?')) return;
      const bs = byDoc[el.dataset.id] || [];
      for (const b of bs) {
        await db.delMany('cards', (await db.byIndex('cards', 'blockId', b.id)).map((c) => c.id));
        await db.delMany('questions', (await db.byIndex('questions', 'blockId', b.id)).map((q) => q.id));
      }
      await db.delMany('blocks', bs.map((b) => b.id));
      await db.del('docs', el.dataset.id);
      viewLibrary();
    },
  });
}

// Sumário/índice: poucas páginas e muitas linhas terminando em número de página.
function looksLikeToc(pages) {
  if (pages.length > 30) return false;
  const lines = pages.flatMap((p) => p.text.split('\n')).map((l) => l.trim()).filter((l) => l.length > 3);
  return lines.length >= 8 && lines.filter((l) => /(\.{2,}|\s)\d{1,4}$/.test(l)).length / lines.length > 0.4;
}

async function handleUpload(files, topic) {
  const examId = exam.id;
  const status = document.getElementById('up-status');
  for (const file of files) {
    try {
      status.innerHTML = `<p class="small">Lendo ${esc(file.name)}…</p>`;
      const { kind, pages } = await extract(file, (p) => { status.innerHTML = `<p class="small">Lendo ${esc(file.name)}… ${Math.round(p * 100)}%</p>`; });
      if (looksScanned(pages)) { toast('Esse PDF parece ser imagem escaneada, sem texto. Use um PDF com texto selecionável.', 6000); continue; }
      if (looksLikeToc(pages) && !confirm(`"${file.name}" parece ser só um sumário ou índice. Os blocos e as questões sairiam sobre a lista de capítulos.\n\nPara a IA escrever o conteúdo de cada capítulo, cancele e use "Gerar com IA". Para montar as matérias a partir do sumário, use Nova prova → Criar com IA.\n\nEnviar mesmo assim?`)) continue;
      const parts = chunk(pages, kind);
      const now = Date.now();
      // "Detectar": cada bloco recebe a matéria cujo nome aparece no seu título/texto (senão, a anterior ou a primeira).
      let prev = exam.topics[0]?.code;
      const topicsOf = parts.map((p) => (topic === AUTO ? (prev = detectTopic(p.guessTitle, p.text) || prev) : topic));
      const docTopic = topicsOf.every((x) => x === topicsOf[0]) ? topicsOf[0] : '';
      const doc = { id: uid(), examId, name: file.name.replace(/\.[^.]+$/, ''), topic: docTopic, kind, pages: pages.length, addedAt: now };
      const blocks = parts.map((p, i) => ({
        id: uid(), examId, docId: doc.id, docName: doc.name, topic: topicsOf[i], kind, order: i, createdAt: now,
        title: `${i + 1}. ${p.guessTitle}`, text: p.text, words: p.words, pageFrom: p.pageFrom, pageTo: p.pageTo, status: 'raw',
      }));
      await db.put('docs', doc);
      await db.putMany('blocks', blocks);
      toast(`${file.name}: ${blocks.length} blocos criados.`);
      if (aiReady() && confirm(`Gerar agora o conteúdo dos ${blocks.length} blocos de "${doc.name}"? (usa a API do Claude)`)) {
        await queue.add(blocks.map((b) => b.id));
      }
    } catch (e) {
      console.error(e);
      toast('Erro ao ler ' + file.name + ': ' + e.message, 6000);
    }
  }
  if (view.name === 'library') viewLibrary();
}

// ---------- BLOCO (fluxo de estudo) ----------
async function viewBlock(id) {
  setNav('library');
  const b = await db.get('blocks', id);
  if (!b) return go('#/library');
  const [qs, cards] = await Promise.all([db.byIndex('questions', 'blockId', id), db.byIndex('cards', 'blockId', id)]);
  const ed = { cards, qs: null, editing: null };

  if (b.status !== 'ready') {
    render(`
      <header class="top"><button class="back" data-act="back">‹</button><h1 class="sm">${esc(b.title)}</h1></header>
      <section class="card">
        ${b.status === 'error' ? `<p class="warn">⚠️ ${esc(b.error)}</p>` : ''}
        ${b.status === 'generating' ? `<p id="gen-status" class="small">${genStatusText()}</p><div class="bar"><i id="gen-bar" style="width:${Math.round(queue.pct * 100)}%"></i></div><p class="muted small">Mantenha o app aberto e a tela ligada.</p>`
          : b.status === 'queued' && queue.running ? '<p>⏳ Na fila de geração… mantenha o app aberto.</p>'
          : `${!aiReady() ? '<p class="warn small">⚠️ Falta entrar na conta ou colocar a chave da API neste app. Veja Ajustes.</p>' : ''}<button class="btn primary" data-act="gen">Gerar micro-aula, cards e questões</button>`}
        <button class="btn" data-act="read">${b.studiedAt ? 'Lido ✅' : 'Marcar como lido (sem IA)'}</button>
      </section>
      ${manageBox(b, ed, false)}
      <section class="card"><h2>${b.kind === 'ai' ? 'Escopo (sem material)' : 'Texto original'}</h2><div class="src">${nl(b.text)}</div></section>
    `, {
      back: () => history.back(),
      settopic: (el) => setBlockTopic(b, el.value),
      gen: async () => { await queue.add([id]); viewBlock(id); },
      read: async () => { await finishBlock(b, cards); viewBlock(id); },
      ...editorHandlers(b, ed),
    });
    if (b.status !== 'raw') { // atualiza quando a geração (ou nova tentativa) terminar
      const f = () => { if (location.hash === '#/block/' + id) viewBlock(id); };
      queue.listeners.add(f);
      view.cleanup = () => queue.listeners.delete(f);
    }
    return;
  }

  // Fluxo: pré-teste → micro-aula → recordação livre → quiz → fim.
  const L = b.lesson;
  // Pré-teste só com questões objetivas; no quiz, as do mesmo caso ficam juntas e as dissertativas vão por último.
  const objective = shuffle(qs.filter((q) => !q.essay));
  const pre = objective.slice(0, Math.min(2, Math.max(0, objective.length - 2)));
  const post = [...objective.slice(pre.length).sort((x, y) => (x.setNo ?? 0) - (y.setNo ?? 0)), ...qs.filter((q) => q.essay)];
  const drafts = {};
  Object.assign(ed, { qs, also: [pre, post] });
  let step = b.studiedAt ? 'lesson' : (pre.length ? 'pre' : 'lesson');
  const answers = {};

  // Mini-aula antes de cada rodada de questões: introdução antes do pré-teste, "relembre" antes do quiz.
  const introHtml = () => `<section class="card intro"><h3>Introdução</h3>
    ${L.intro ? `<p>${nl(L.intro)}</p>` : ''}
    ${L.los?.length ? `<p class="small"><b>Neste bloco você vai:</b></p><ul class="small">${L.los.slice(0, 4).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <p class="muted small">Agora, um pré-teste rápido. Chute sem medo: errar antes de estudar ajuda a fixar. A micro-aula vem logo depois.</p></section>`;
  const recapHtml = () => (L.summary?.length ? `<section class="card intro"><h3>Relembre antes das questões</h3>
    <ul class="small">${L.summary.slice(0, 3).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>` : '');
  const lessonHtml = () => `
    ${!pre.length && L.intro ? `<section class="card intro"><h3>Introdução</h3><p>${nl(L.intro)}</p></section>` : ''}
    ${b.kind === 'ai' ? '<section class="card warnbox"><p class="small">🧠 Gerado sem material, pelo conhecimento geral da IA. Confira pontos importantes em boas fontes.</p></section>' : ''}
    ${L.los?.length ? `<section class="card"><h3>LOS</h3><ul>${L.los.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>` : ''}
    <section class="card"><h3>Essencial</h3><ul>${(L.summary || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>
    ${L.key_concepts?.length ? `<section class="card"><h3>Conceitos-chave</h3><dl>${L.key_concepts.map((k) => `<dt>${esc(k.term)}</dt><dd>${esc(k.explanation)}</dd>`).join('')}</dl></section>` : ''}
    ${L.formulas?.length ? `<section class="card"><h3>Fórmulas</h3>${L.formulas.map((f) => `<div class="formula"><b>${esc(f.name)}</b><code ${f.latex ? `data-tex="${esc(f.latex)}"` : ''}>${esc(f.formula)}</code><span class="muted small">${esc(f.variables)}</span></div>`).join('')}</section>` : ''}
    ${L.exam_traps?.length ? `<section class="card trap"><h3>Pegadinhas de prova</h3><ul>${L.exam_traps.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>` : ''}
    ${L.mnemonic ? `<section class="card"><h3>Para lembrar</h3><p>${esc(L.mnemonic)}</p></section>` : ''}
    <details class="card"><summary>${b.kind === 'ai' ? 'Escopo do bloco' : `Texto original (${srcLabel(b)})`}</summary><div class="src">${nl(b.text)}</div></details>`;

  const essayHtml = (q, i) => {
    const a = answers[q.id];
    const max = (q.rubric || []).reduce((t, r) => t + r.points, 0);
    const model = `<div class="expl"><b>Resposta-modelo</b><br>${nl(q.explanation)}
      ${q.rubric?.length ? `<br><b>Rubrica</b><ul>${q.rubric.map((r) => `<li>${esc(r.criterion)} (${r.points} pt)</li>`).join('')}</ul>` : ''}</div>`;
    let res = '';
    if (a?.res) {
      res = `<div class="expl essay-res"><b>Nota: ${a.res.score}/${a.res.max}</b> ${a.ok ? '✅' : '❌'}
        <ul>${a.res.rows.map((r) => `<li>${esc(r.criterion)}: <b>${r.awarded}/${r.max}</b>. ${esc(r.comment)}</li>`).join('')}</ul>${nl(a.res.feedback)}</div>${model}`;
    } else if (a?.self) res = model;
    return `<section class="card q">
      <p class="muted small">Questão ${i + 1} · dissertativa${max ? ` · ${max} pontos` : ''}</p>
      <p class="stem">${nl(q.stem)}</p>
      ${a?.text !== undefined ? `<div class="src">${nl(a.text)}</div>` : `<textarea data-essay="${esc(q.id)}" rows="8" placeholder="Sua resposta (como na prova: direto ao ponto, com justificativa)">${esc(drafts[q.id] || '')}</textarea>`}
      ${a?.res ? '' : `<div class="row gap"><button class="btn" data-act="gradeessay" data-q="${esc(q.id)}">Corrigir com IA</button><button class="btn small" data-act="showmodel" data-q="${esc(q.id)}">Ver resposta-modelo</button></div>`}
      ${res}
    </section>`;
  };

  const qHtml = (q, i, phase, list) => {
    if (q.essay) return essayHtml(q, i);
    const a = answers[q.id];
    return `<section class="card q">
      <p class="muted small">${phase === 'pre' ? 'Pré-teste: chute sem medo, errar antes de estudar ajuda a fixar' : `Questão ${i + 1}`}</p>
      ${vignetteHtml(q, list.findIndex((x) => x.vignette === q.vignette) === i)}
      <p class="stem">${nl(q.stem)}</p>
      ${q.options.map((o, j) => {
        let cls = '';
        if (a !== undefined) cls = j === q.correct ? 'right' : (j === a ? 'wrong' : '');
        return `<button class="opt ${cls}" data-act="ans" data-q="${q.id}" data-j="${j}" ${a !== undefined ? 'disabled' : ''}>${optLabel(q, j)}${esc(o)}</button>`;
      }).join('')}
      ${a !== undefined ? `<div class="expl">${a === q.correct ? '✅ Correto.' : `❌ Resposta: ${ansName(q)}.`}<br>${nl(q.explanation)}</div>${srcChip(b)}${reportBox('question', q.id)}` : ''}
    </section>`;
  };

  const steps = ['pre', 'lesson', 'recall', 'quiz', 'done'].filter((s) => s !== 'pre' || pre.length).filter((s) => s !== 'quiz' || post.length);
  const draw = () => {
    document.querySelectorAll('textarea[data-essay]').forEach((t) => { drafts[t.dataset.essay] = t.value; });
    const idx = steps.indexOf(step);
    const progress = `<div class="steps">${steps.map((s, i) => `<i class="${i <= idx ? 'on' : ''}"></i>`).join('')}</div>`;
    let body = '';
    let nextLabel = 'Continuar';
    if (step === 'pre') { body = introHtml() + pre.map((q, i) => qHtml(q, i, 'pre', pre)).join(''); nextLabel = 'Ir para a micro-aula'; }
    if (step === 'lesson') { body = lessonHtml(); nextLabel = b.studiedAt ? 'Refazer recordação e quiz' : 'Já li: testar memória'; }
    if (step === 'recall') {
      body = `<section class="card"><h3>Recordação livre</h3>
        <p>${esc(L.recall_prompt || 'Explique com suas palavras o que acabou de estudar.')}</p>
        <textarea id="recall" rows="7" placeholder="Escreva (ou dite) tudo o que lembrar, sem consultar."></textarea>
        <p class="muted small">Puxar da memória fixa muito mais do que reler. Depois compare com o resumo.</p>
        <div class="row gap"><button class="btn" data-act="recallai">Corrigir com IA</button><button class="btn" data-act="compare">Comparar com o essencial</button></div>
        <div id="cmp"></div></section>`;
      nextLabel = post.length ? 'Ir para o quiz' : 'Concluir bloco';
    }
    if (step === 'quiz') { body = recapHtml() + post.map((q, i) => qHtml(q, i, 'quiz', post)).join(''); nextLabel = 'Concluir bloco'; }
    if (step === 'done') {
      const all = [...pre, ...post];
      const right = all.filter((q) => (q.essay ? answers[q.id]?.ok : answers[q.id] === q.correct)).length;
      body = `<section class="card hero"><h2>Bloco concluído ✅</h2>
        <p>${all.length ? `Acertos: <b>${right}/${all.length}</b>. ` : ''}${cards.length} cards entraram na sua revisão espaçada.</p>
        <p class="muted small">A primeira revisão aparece amanhã. É ela que segura o conteúdo.</p>
        <button class="btn primary" data-act="home">Voltar para Hoje</button></section>`;
    }
    render(`
      <header class="top"><button class="back" data-act="back">‹</button><h1 class="sm">${esc(b.title)}</h1></header>
      ${progress}${body}
      ${step !== 'done' ? `<button class="btn primary wide" data-act="next">${nextLabel}</button>` : ''}
      ${step === 'lesson' ? manageBox(b, ed, true) : ''}
    `, {
      back: () => history.back(),
      settopic: (el) => setBlockTopic(b, el.value),
      home: () => go('#/'),
      fix: (el) => fixFlow(el, (it) => { const q = [...pre, ...post].find((x) => x.id === it.id); if (q) Object.assign(q, it); draw(); }),
      ans: async (el) => {
        const q = [...pre, ...post].find((x) => x.id === el.dataset.q);
        answers[q.id] = +el.dataset.j;
        await recordAnswer(q, answers[q.id] === q.correct, step === 'pre');
        draw();
      },
      gradeessay: async (el) => {
        const q = post.find((x) => x.id === el.dataset.q);
        const text = (document.querySelector(`textarea[data-essay="${CSS.escape(q.id)}"]`)?.value || '').trim();
        if (text.length < 10) return toast('Escreva sua resposta antes de corrigir.');
        el.disabled = true; el.textContent = 'Corrigindo…';
        try {
          const res = await gradeEssay(q, text, examsById[b.examId] || exam);
          answers[q.id] = { text, res, ok: res.max > 0 && res.score / res.max >= 0.7 };
          await recordAnswer(q, answers[q.id].ok);
        } catch (e) { toast(e.message, 5000); }
        draw();
      },
      showmodel: (el) => { answers[el.dataset.q] = { ...answers[el.dataset.q], self: true }; draw(); },
      recallai: async (el) => {
        const text = document.getElementById('recall').value.trim();
        if (text.length < 15) return toast('Escreva o que lembrar antes de corrigir.');
        el.disabled = true; el.textContent = 'Corrigindo…';
        try {
          const r = await gradeRecall(L, text, examsById[b.examId] || exam);
          const list = (title, arr, cls) => (arr?.length ? `<p class="small"><b>${title}</b></p><ul class="small ${cls}">${arr.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
          document.getElementById('cmp').innerHTML = `<div class="expl recall-res">${list('✅ Lembrou', r.got, '')}${list('⚠️ Faltou', r.missed, '')}${list('❌ Erros', r.errors, '')}<p class="small">${esc(r.feedback)}</p></div>`;
          await db.put('log', { type: 'recall', ts: Date.now(), examId: b.examId, blockId: b.id, got: r.got?.length || 0, missed: r.missed?.length || 0, errors: r.errors?.length || 0 });
        } catch (e) { toast(e.message, 5000); }
        el.disabled = false; el.textContent = 'Corrigir com IA';
      },
      compare: () => {
        document.getElementById('cmp').innerHTML = `<h3>Essencial</h3><ul>${(L.summary || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
          <p class="muted small">O que você não lembrou é exatamente o que mais precisa revisar.</p>`;
      },
      next: async () => {
        const i = steps.indexOf(step);
        step = steps[i + 1];
        if (step === 'done') await finishBlock(b, cards);
        draw();
      },
      regen: async () => { if (confirm('Gerar de novo substitui cards e questões deste bloco (o progresso deles será perdido). Continuar?')) { b.status = 'raw'; await db.put('blocks', b); await queue.add([id]); viewBlock(id); } },
      ...editorHandlers(b, ed),
    });
  };
  draw();
}

// Fonte de cada card/questão (material e páginas do bloco de origem) e "reportar erro" (a IA corrige o item).
const srcText = (b) => (!b ? '' : b.kind === 'ai' ? `${b.docName} · sem material` : `${b.docName} · ${b.kind === 'slides' ? 'slides' : 'p.'} ${b.pageFrom}–${b.pageTo}`);
const srcChip = (b) => (b ? `<span class="srcchip">fonte: ${esc(srcText(b))}</span>` : '');
const reportBox = (kind, id) => `<details class="report"><summary>Reportar erro</summary>
  <textarea class="rp-note" rows="2" placeholder="O que está errado? (opcional)"></textarea>
  <button class="btn small" data-act="fix" data-kind="${kind}" data-id="${esc(id)}">Corrigir com IA</button></details>`;
// Corrige e salva; mantém o histórico de revisão (FSRS) do item. onDone recebe o item atualizado.
async function fixFlow(el, onDone) {
  const kind = el.dataset.kind;
  const store = kind === 'question' ? 'questions' : 'cards';
  const item = await db.get(store, el.dataset.id);
  if (!item) return toast('Item não encontrado.');
  const block = await db.get('blocks', item.blockId);
  const note = el.closest('.report')?.querySelector('.rp-note')?.value.trim() || '';
  el.disabled = true; el.textContent = 'Corrigindo…';
  try {
    const r = await fixItem(kind, item, note, block, examsById[item.examId] || exam);
    if (r.verdict === 'corrected') {
      Object.assign(item, kind === 'question' ? { stem: r.stem, options: r.options, correct: r.correct, explanation: r.explanation } : { front: r.front, back: r.back }, { fixedAt: Date.now() });
      await db.put(store, item);
      toast('Corrigido: ' + r.reason, 6000);
    } else toast('Está correto: ' + r.reason, 6000);
    await db.put('log', { type: 'report', ts: Date.now(), examId: item.examId, kind, id: item.id, verdict: r.verdict });
    onDone(item);
  } catch (e) { toast(e.message, 5000); el.disabled = false; el.textContent = 'Corrigir com IA'; }
}

// Prepara, em segundo plano, a variação que será mostrada na próxima revisão da questão.
const varying = new Set();
async function prepareVariant(id) {
  if (varying.has(id) || !aiReady() || !navigator.onLine) return;
  const q = await db.get('questions', id);
  if (!q || q.tf || q.essay || !q.options?.length) return;
  varying.add(id);
  try {
    const v = await varyQuestion(q, await db.get('blocks', q.blockId), examsById[q.examId] || exam);
    const fresh = await db.get('questions', id);
    if (fresh) await db.put('questions', { ...fresh, variant: { ...v, at: Date.now() } });
  } catch { /* sem variação: na próxima vez aparece a original */ } finally { varying.delete(id); }
}

// Cards e questões do bloco: adicionar, editar e excluir (inclusive os gerados pela IA).
// Atualiza só estas seções, sem sair do passo atual do estudo.
const cardsInner = (ed) => `<summary>Cards (${ed.cards.length})</summary>
  ${ed.cards.map((c) => (ed.editing === c.id ? `<div class="mini">
      <textarea id="ce-front" rows="2">${esc(c.front)}</textarea><textarea id="ce-back" rows="2">${esc(c.back)}</textarea>
      <div class="row gap"><button class="btn small" data-act="savecard" data-id="${esc(c.id)}">Salvar</button><button class="btn small" data-act="canceledit">Cancelar</button></div></div>`
    : `<div class="mini"><b>${esc(c.front)}</b><br>${esc(c.back)}
      <div class="row gap"><button class="btn small" data-act="editcard" data-id="${esc(c.id)}">Editar</button><button class="btn small danger" data-act="delcard" data-id="${esc(c.id)}">Excluir</button></div></div>`)).join('')}
  <input id="mc-front" placeholder="Nova pergunta"><textarea id="mc-back" rows="2" placeholder="Resposta"></textarea>
  <button class="btn small" data-act="addcard">Adicionar card</button>`;
const qsInner = (ed) => `<summary>Questões (${ed.qs.length})</summary>
  <p class="muted small">Exclua questões mal formuladas ou com gabarito errado.</p>
  ${ed.qs.map((q) => `<div class="mini">${esc(q.stem.slice(0, 200))}${q.stem.length > 200 ? '…' : ''}
    <div class="row"><span class="muted small">Resposta: ${ansName(q)}</span><button class="btn small danger" data-act="delq" data-id="${esc(q.id)}">Excluir</button></div></div>`).join('')}`;

// "Gerenciar bloco": matéria, cards, questões e gerar de novo, juntos e recolhidos no fim da tela.
let manageOpen = false;
document.addEventListener('toggle', (e) => { if (e.target.id === 'manage') manageOpen = e.target.open; }, true);
const manageBox = (b, ed, regen) => `<details class="card manage" id="manage" ${manageOpen ? 'open' : ''}><summary>Gerenciar bloco</summary>
  ${topicPicker(b)}${editorSection(ed)}${regen ? '<button class="btn small" data-act="regen">Gerar de novo com IA</button>' : ''}</details>`;

function editorSection(ed) {
  return `<details class="card" id="ed-cards">${cardsInner(ed)}</details>${ed.qs ? `<details class="card" id="ed-qs">${qsInner(ed)}</details>` : ''}`;
}

function editorHandlers(b, ed) {
  const refill = () => {
    const c = document.getElementById('ed-cards'); if (c) c.innerHTML = cardsInner(ed);
    const q = document.getElementById('ed-qs'); if (q && ed.qs) q.innerHTML = qsInner(ed);
  };
  const card = (el) => ed.cards.find((c) => c.id === el.dataset.id);
  return {
    addcard: async () => {
      const front = document.getElementById('mc-front').value.trim();
      const back = document.getElementById('mc-back').value.trim();
      if (!front || !back) return toast('Preencha pergunta e resposta.');
      const active = !!b.studiedAt;
      const c = { id: uid(), examId: b.examId, blockId: b.id, topic: b.topic, type: 'qa', front, back, manual: true, active, ...newState(), due: active ? Date.now() : Infinity };
      await db.put('cards', c);
      ed.cards.push(c);
      toast('Card adicionado.');
      refill();
    },
    editcard: (el) => { ed.editing = el.dataset.id; refill(); },
    canceledit: () => { ed.editing = null; refill(); },
    savecard: async (el) => {
      const c = card(el);
      const front = document.getElementById('ce-front').value.trim();
      const back = document.getElementById('ce-back').value.trim();
      if (!front || !back) return toast('Preencha pergunta e resposta.');
      Object.assign(c, { front, back });
      await db.put('cards', c);
      ed.editing = null;
      toast('Card salvo.');
      refill();
    },
    delcard: async (el) => {
      if (!confirm('Excluir este card?')) return;
      await db.del('cards', el.dataset.id);
      ed.cards.splice(ed.cards.indexOf(card(el)), 1);
      refill();
    },
    delq: async (el) => {
      if (!confirm('Excluir esta questão?')) return;
      await db.del('questions', el.dataset.id);
      for (const arr of [ed.qs, ...(ed.also || [])]) { const i = arr.findIndex((q) => q.id === el.dataset.id); if (i >= 0) arr.splice(i, 1); }
      refill();
    },
  };
}

// Matéria do bloco (corrige uploads com a matéria errada). Muda também os cards e as questões dele.
const topicPicker = (b) => {
  const ex = examsById[b.examId] || exam;
  return `<label class="topicpick small">Matéria: <select data-change="settopic">${ex.topics.map((t) => `<option value="${esc(t.code)}" ${t.code === b.topic ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>`;
};
async function setBlockTopic(b, code) {
  b.topic = code;
  await db.put('blocks', b);
  const [cs, qs] = await Promise.all([db.byIndex('cards', 'blockId', b.id), db.byIndex('questions', 'blockId', b.id)]);
  await db.putMany('cards', cs.map((c) => ({ ...c, topic: code })));
  await db.putMany('questions', qs.map((q) => ({ ...q, topic: code })));
  const siblings = (await db.byIndex('blocks', 'docId', b.docId));
  const doc = await db.get('docs', b.docId);
  if (doc) { doc.topic = siblings.every((x) => x.topic === code) ? code : ''; await db.put('docs', doc); }
  toast(`Matéria alterada para ${topicName(examsById[b.examId] || exam, code)}.`);
}

async function finishBlock(b, cards) {
  const now = Date.now();
  if (!b.studiedAt) {
    b.studiedAt = now;
    await db.put('blocks', b);
    // Cards entram na revisão: primeira aparição no dia seguinte.
    await db.putMany('cards', cards.filter((c) => !c.active).map((c) => ({ ...c, active: true, due: now + DAY * 0.8 })));
    // Questões ainda não agendadas entram na revisão em 2 dias (as do quiz já foram agendadas pela resposta).
    const qs = await db.byIndex('questions', 'blockId', b.id);
    await db.putMany('questions', qs.filter((q) => !q.active && !q.essay).map((q) => ({ ...q, ...newState(), active: true, due: now + DAY * 2 })));
    await db.put('log', { type: 'study', ts: now, examId: b.examId, blockId: b.id, topic: b.topic, minutes: Math.max(10, Math.round(b.words / 120)) });
  }
}

// Questões também entram na repetição espaçada (reaprendizagem sucessiva). A nota vem do acerto e da confiança:
// errou → 1 (volta logo); acertou chutando → 2; achando que sabia → 3; com certeza → 4.
const CONF = [['chute', 'Chute'], ['acho', 'Acho que sei'], ['certeza', 'Certeza']];
const qGrade = (correct, conf) => (!correct ? 1 : conf === 'chute' ? 2 : conf === 'certeza' ? 4 : 3);

async function recordAnswer(q, correct, pretest = false, conf = '') {
  const now = Date.now();
  q.attempts = (q.attempts || 0) + 1;
  if (!correct) { q.wrong = (q.wrong || 0) + 1; if (!pretest && !q.essay) q.inErrorLog = true; } else if (q.inErrorLog) q.inErrorLog = false;
  q.lastAt = now;
  if (!pretest && !q.essay) {
    Object.assign(q, schedule(q.state ? q : { ...q, ...newState() }, qGrade(correct, conf), now), { active: true });
    q.overconf = !correct && conf === 'certeza'; // errar com certeza: prioridade na próxima sessão
  }
  await db.put('questions', q);
  await db.put('log', { type: 'question', ts: now, examId: q.examId, qid: q.id, topic: q.topic, correct, pretest, conf });
}

// ---------- REVISÃO (FSRS) ----------
async function viewReview() {
  setNav('today');
  // Intercala matérias: embaralha e evita dois cards seguidos do mesmo bloco quando possível.
  let deck = shuffle(await dueCards()).slice(0, 200);
  deck.sort((a, b) => (b.overconf ? 1 : 0) - (a.overconf ? 1 : 0)); // erros com certeza primeiro
  for (let i = 1; i < deck.length; i++) {
    if (deck[i].blockId === deck[i - 1].blockId) {
      const j = deck.findIndex((c, k) => k > i && c.blockId !== deck[i - 1].blockId);
      if (j > 0) [deck[i], deck[j]] = [deck[j], deck[i]];
    }
  }
  const blockOf = Object.fromEntries((await db.all('blocks')).map((b) => [b.id, b]));
  let shown = false;
  let done = 0;
  let t0 = Date.now();
  let conf = '';
  let picked;
  const drawQuestion = (q0) => {
    const q = q0.variant ? { ...q0, ...q0.variant, isVariant: true } : q0; // variação preparada na revisão anterior
    const answered = picked !== undefined;
    render(`
      <header class="top"><button class="back" data-act="home">‹</button><h1>Revisão</h1><span class="chip">${deck.length} restantes</span></header>
      <section class="card q">
        <p class="muted small">${esc(topicName(examsById[q.examId], q.topic))} · questão${q.isVariant ? ' · variação (mesma ideia, outros números)' : ''}${q.overconf ? ' · você errou com certeza da última vez' : ''}</p>
        ${vignetteHtml(q, true)}
        <p class="stem">${nl(q.stem)}</p>
        ${answered ? '' : `<p class="muted small">Antes de responder: quão seguro você está?</p>
          <div class="conf">${CONF.map(([v, l]) => `<button class="${conf === v ? 'on' : ''}" data-act="conf" data-c="${v}">${l}</button>`).join('')}</div>`}
        ${q.options.map((o, j) => {
          const cls = answered ? (j === q.correct ? 'right' : j === picked ? 'wrong' : '') : '';
          return `<button class="opt ${cls}" data-act="qans" data-j="${j}" ${answered || !conf ? 'disabled' : ''}>${optLabel(q, j)}${esc(o)}</button>`;
        }).join('')}
        ${answered ? `<div class="expl">${picked === q.correct ? '✅ Correto.' : `❌ Resposta: ${ansName(q)}.`}<br>${nl(q.explanation)}</div>${srcChip(blockOf[q.blockId])}${reportBox('question', q.id)}` : ''}
      </section>
      ${answered ? '<button class="btn primary wide" data-act="qnext">Continuar</button>' : ''}
    `, {
      home: () => go('#/'),
      conf: (el) => { conf = el.dataset.c; drawQuestion(q0); },
      fix: (el) => fixFlow(el, (it) => { Object.assign(q0, it, { variant: null }); drawQuestion(q0); }),
      qans: async (el) => {
        picked = +el.dataset.j;
        const stored = await db.get('questions', q0.id);
        if (stored) {
          stored.variant = null; // variação usada; outra será preparada
          await recordAnswer(stored, picked === q.correct, false, conf);
          if (stored.due - Date.now() < 20 * 60000) deck.push({ ...stored, _q: true }); // errou: volta nesta sessão
          prepareVariant(stored.id);
        }
        drawQuestion(q0);
      },
      qnext: () => { deck.shift(); done++; conf = ''; picked = undefined; t0 = Date.now(); draw(); },
    });
  };
  const draw = () => {
    const c = deck[0];
    if (!c) {
      nextBlocks(1).then(([nb]) => {
        render(`<header class="top"><button class="back" data-act="home">‹</button><h1>Revisão</h1></header>
          <section class="card hero"><h2>Revisão concluída 🎉</h2><p>${done} item(ns) revisados.</p>
          ${nb ? `<p class="small">Próximo da sessão: <b>${esc(nb.title)}</b></p><button class="btn hi" data-act="nextblock">Continuar com o bloco novo</button>` : ''}
          <button class="btn ${nb ? '' : 'primary'}" data-act="home">Voltar</button></section>`, { home: () => go('#/'), nextblock: () => go('#/block/' + nb.id) });
      });
      return;
    }
    if (c._q) return drawQuestion(c);
    const front = c.type === 'cloze' ? esc(c.front).replace(/_{3,}/g, '<span class="cloze">[ … ]</span>') : nl(c.front);
    render(`
      <header class="top"><button class="back" data-act="home">‹</button><h1>Revisão</h1><span class="chip">${deck.length} restantes</span></header>
      <section class="card flash" data-act="flip">
        <p class="muted small">${esc(topicName(examsById[c.examId], c.topic))}${c.type === 'formula' ? ' · fórmula' : ''}</p>
        <div class="front">${front}</div>
        ${shown ? `<hr><div class="back">${nl(c.back)}</div>${srcChip(blockOf[c.blockId])}` : '<p class="muted small tap">Pense na resposta e toque para ver</p>'}
      </section>
      ${shown ? reportBox('card', c.id) : ''}
      ${shown ? `<div class="grade">
        ${[[1, 'Errei'], [2, 'Difícil'], [3, 'Bom'], [4, 'Fácil']].map(([g, l]) => `<button class="g g${g}" data-act="grade" data-g="${g}">${l}<small>${previewLabel(c, g)}</small></button>`).join('')}
      </div>` : ''}
    `, {
      home: () => go('#/'),
      flip: (el, e) => { if (!shown && !e.target.closest('.report')) { shown = true; draw(); } },
      fix: (el) => fixFlow(el, (it) => { Object.assign(c, it); draw(); }),
      grade: async (el) => {
        const g = +el.dataset.g;
        const now = Date.now();
        const updated = schedule(c, g, now);
        await db.put('cards', updated);
        await db.put('log', { type: 'review', ts: now, examId: c.examId, cardId: c.id, topic: c.topic, grade: g, ms: now - t0 });
        deck.shift();
        if (updated.due - now < 20 * 60000) deck.push(updated); // reaparece nesta sessão
        done++;
        shown = false;
        t0 = Date.now();
        draw();
      },
    });
  };
  draw();
}

// ---------- CADERNO DE ERROS ----------
async function viewErrors() {
  setNav('today');
  const qs = shuffle(mine(await db.all('questions')).filter((q) => q.inErrorLog));
  runQuiz(qs, { title: 'Caderno de erros', timed: false, onEnd: () => go('#/') });
}

// ---------- SIMULADO ----------
async function viewMock() {
  setNav('mock');
  const [qs, blocks, log] = await Promise.all([db.all('questions').then((r) => mine(r).filter((q) => !q.essay)), db.all('blocks').then(mine), db.all('log').then(mine)]);
  const studied = new Set(blocks.filter((b) => b.studiedAt).map((b) => b.id));
  const pool = qs.filter((q) => studied.has(q.blockId)); // dissertativas ficam fora do simulado (qs já vem sem elas)
  const mocks = log.filter((l) => l.type === 'mock').sort((a, b) => b.ts - a.ts).slice(0, 5);
  render(`
    <header class="top"><h1>Simulado</h1><span class="chip">${esc(exam.name)}</span></header>
    <section class="card">
      <p>Questões dos blocos que você já estudou, sorteadas pelos pesos da prova, com cronômetro de ~${exam.secsPerQ} s por questão (ritmo da prova).</p>
      <p class="muted small">${pool.length} questões disponíveis${qs.length > pool.length ? ` (+${qs.length - pool.length} de blocos ainda não estudados)` : ''}.</p>
      <label class="lbl">Número de questões</label>
      <select id="mk-n">${[10, 20, 30, 60, 90].map((n) => `<option ${n === 20 ? 'selected' : ''}>${n}</option>`).join('')}</select>
      <label class="check"><input type="checkbox" id="mk-all"> Incluir blocos não estudados</label>
      <label class="check"><input type="checkbox" id="mk-timed" checked> Cronometrado</label>
      <button class="btn primary" data-act="start" ${qs.length ? '' : 'disabled'}>Começar</button>
    </section>
    ${mocks.length ? `<section class="card"><h2>Últimos simulados</h2>${mocks.map((m) => `<div class="row"><span>${new Date(m.ts).toLocaleDateString('pt-BR')} · ${m.total} q.</span><b>${Math.round(100 * m.right / m.total)}%</b></div>`).join('')}
      <p class="muted small">Referência de mercado: acertar ~70% com folga nos simulados costuma indicar preparo para aprovação.</p></section>` : ''}
  `, {
    start: () => {
      const n = +document.getElementById('mk-n').value;
      const src = document.getElementById('mk-all').checked ? qs : pool;
      if (!src.length) return toast('Estude alguns blocos primeiro (ou marque "incluir não estudados").');
      runQuiz(weightedSample(src, n), { title: 'Simulado', timed: document.getElementById('mk-timed').checked, secs: exam.secsPerQ, mock: true, onEnd: () => go('#/mock') });
    },
  });
}

function weightedSample(qs, n) {
  const byTopic = {};
  for (const q of qs) (byTopic[q.topic] ||= []).push(q);
  for (const t in byTopic) byTopic[t] = shuffle(byTopic[t]);
  const topics = Object.keys(byTopic);
  const totalW = topics.reduce((a, t) => a + topicWeight(exam, t), 0);
  const out = [];
  for (const t of topics) out.push(...byTopic[t].splice(0, Math.round(n * topicWeight(exam, t) / totalW)));
  const rest = shuffle(topics.flatMap((t) => byTopic[t]));
  while (out.length < n && rest.length) out.push(rest.pop());
  return shuffle(out).slice(0, n);
}

function runQuiz(qs, { title, timed, secs: perQ = exam.secsPerQ, mock, onEnd }) {
  if (!qs.length) { render(`<header class="top"><h1>${esc(title)}</h1></header><section class="card"><p>Nenhuma questão aqui.</p><button class="btn" data-act="end">Voltar</button></section>`, { end: onEnd }); return; }
  let i = 0;
  const answers = {};
  const limit = qs.length * perQ;
  const start = Date.now();
  let timer = null;
  const tick = () => {
    const el = document.getElementById('clock');
    if (!el) return;
    const left = limit - Math.floor((Date.now() - start) / 1000);
    el.textContent = `${left < 0 ? '-' : ''}${Math.floor(Math.abs(left) / 60)}:${String(Math.abs(left) % 60).padStart(2, '0')}`;
    el.classList.toggle('late', left < 0);
  };
  if (timed) { timer = setInterval(tick, 1000); view.cleanup = () => clearInterval(timer); }

  const finish = async () => {
    clearInterval(timer);
    const right = qs.filter((q) => answers[q.id] === q.correct).length;
    for (const q of qs) if (answers[q.id] !== undefined) await recordAnswer(q, answers[q.id] === q.correct);
    const byT = {};
    for (const q of qs) { const t = (byT[q.topic] ||= { r: 0, n: 0 }); t.n++; if (answers[q.id] === q.correct) t.r++; }
    const secs = Math.round((Date.now() - start) / 1000);
    if (mock) await db.put('log', { type: 'mock', ts: Date.now(), examId: exam.id, total: qs.length, right, secs, byTopic: byT });
    render(`
      <header class="top"><h1>${esc(title)}: resultado</h1></header>
      <section class="card hero"><h2>${right}/${qs.length} · ${Math.round(100 * right / qs.length)}%</h2>
        <p class="muted small">Tempo: ${Math.floor(secs / 60)} min ${secs % 60} s${timed ? ` (meta: ${Math.round(limit / 60)} min)` : ''}</p></section>
      <section class="card"><h3>Por matéria</h3>${Object.entries(byT).map(([t, v]) => `<div class="row"><span class="small">${esc(topicName(exam, t))}</span><b>${v.r}/${v.n}</b></div><div class="bar"><i style="width:${100 * v.r / v.n}%"></i></div>`).join('')}</section>
      <section class="card"><h3>Correção</h3>${qs.map((q, k) => {
        const a = answers[q.id];
        return `<details class="mini"><summary>${a === q.correct ? '✅' : '❌'} ${k + 1}. ${esc(q.stem.slice(0, 90))}${q.stem.length > 90 ? '…' : ''}</summary>
          ${vignetteHtml(q, true)}<p class="stem">${nl(q.stem)}</p>${q.options.map((o, j) => `<div class="opt ${j === q.correct ? 'right' : (j === a ? 'wrong' : '')}">${optLabel(q, j)}${esc(o)}</div>`).join('')}
          <div class="expl">${nl(q.explanation)}</div></details>`;
      }).join('')}</section>
      <button class="btn primary wide" data-act="end">Concluir</button>
    `, { end: onEnd });
  };

  const draw = () => {
    const q = qs[i];
    const a = answers[q.id];
    const reveal = !mock && a !== undefined; // no simulado, correção só no fim
    render(`
      <header class="top"><button class="back" data-act="quit">‹</button><h1 class="sm">${esc(title)} · ${i + 1}/${qs.length}</h1>${timed ? '<span class="chip" id="clock"></span>' : ''}</header>
      <section class="card q">
        <p class="muted small">${esc(topicName(exam, q.topic))}</p>
        ${vignetteHtml(q, true)}
        <p class="stem">${nl(q.stem)}</p>
        ${q.options.map((o, j) => {
          let cls = a === j ? 'sel' : '';
          if (reveal) cls = j === q.correct ? 'right' : (j === a ? 'wrong' : '');
          return `<button class="opt ${cls}" data-act="ans" data-j="${j}" ${reveal ? 'disabled' : ''}>${optLabel(q, j)}${esc(o)}</button>`;
        }).join('')}
        ${reveal ? `<div class="expl">${a === q.correct ? '✅ Correto.' : `❌ Resposta: ${ansName(q)}.`}<br>${nl(q.explanation)}</div>` : ''}
      </section>
      <div class="row gap">
        <button class="btn" data-act="prev" ${i === 0 ? 'disabled' : ''}>‹ Anterior</button>
        ${i < qs.length - 1 ? '<button class="btn primary grow" data-act="nextq">Próxima ›</button>' : '<button class="btn primary grow" data-act="finish">Finalizar</button>'}
      </div>
    `, {
      quit: () => { if (confirm('Sair? As respostas não serão salvas.')) { clearInterval(timer); onEnd(); } },
      ans: (el) => { answers[q.id] = +el.dataset.j; draw(); },
      prev: () => { i--; draw(); },
      nextq: () => { i++; draw(); },
      finish: () => {
        const blank = qs.filter((x) => answers[x.id] === undefined).length;
        if (blank && !confirm(`${blank} questão(ões) em branco. Finalizar mesmo assim?`)) return;
        finish();
      },
    });
    if (timed) tick();
  };
  draw();
}

// ---------- PROGRESSO ----------
async function viewProgress() {
  setNav('progress');
  const [blocks, cards, log, st, questions] = await Promise.all([db.all('blocks').then(mine), db.all('cards').then(mine), db.all('log').then(mine), streak(), db.all('questions').then(mine)]);
  const now = Date.now();
  // Mapa de domínio: um quadrado por bloco. Domínio = média da retenção (cards e questões já revisados) e do acerto nas questões.
  const qBlock = Object.fromEntries(questions.map((q) => [q.id, q.blockId]));
  const qLo = Object.fromEntries(questions.map((q) => [q.id, q.lo]));
  // Objetivos de um bloco: os LOS da micro-aula, se os itens apontam para eles (blocos novos); senão, o bloco inteiro.
  const unitsOf = (b) => {
    const los = b.lesson?.los || [];
    const linked = [...cards, ...questions].some((x) => x.blockId === b.id && Number.isInteger(x.lo));
    return linked && los.length ? los.map((text, i) => ({ text, lo: i })) : [{ text: b.title, lo: undefined }];
  };
  // lo === undefined: o bloco inteiro; lo = i: só os itens do objetivo i.
  const blockMastery = (b, lo) => {
    if (!b.studiedAt) return null;
    const items = [...cards, ...questions].filter((x) => x.blockId === b.id && (lo === undefined || x.lo === lo) && x.active && x.state && x.state !== 'new');
    const ret = items.length ? items.reduce((a, x) => a + retrievability(x, now), 0) / items.length : null;
    const ql = log.filter((l) => l.type === 'question' && !l.pretest && qBlock[l.qid] === b.id && (lo === undefined || qLo[l.qid] === lo));
    const acc = ql.length ? ql.filter((l) => l.correct).length / ql.length : null;
    const known = [ret, acc].filter((x) => x !== null);
    return known.length ? known.reduce((a, x) => a + x, 0) / known.length : 0.8;
  };
  const tone = (m) => (m === null ? 'dm-none' : m >= 0.9 ? 'dm-top' : m >= 0.7 ? 'dm-mid' : 'dm-low');
  const mapHtml = exam.topics.map((t) => {
    const bs = blocks.filter((b) => b.topic === t.code).sort((a, b) => a.createdAt - b.createdAt || a.order - b.order);
    if (!bs.length) return '';
    return `<div class="dm"><div class="row"><b class="small">${esc(t.name)}</b><span class="muted small">peso ${t.weight}%</span></div>
      <div class="dmgrid">${bs.flatMap((b) => unitsOf(b).map((u) => { const m = blockMastery(b, u.lo); const tip = `${u.text} · ${m === null ? 'não estudado' : `domínio ${Math.round(m * 100)}%`}`; return `<button class="sq ${tone(m)}" data-act="open" data-id="${esc(b.id)}" title="${esc(tip)}" aria-label="${esc(tip)}"></button>`; })).join('')}</div></div>`;
  }).join('');
  const minutes = log.filter((l) => l.type === 'study').reduce((a, l) => a + (l.minutes || 0), 0)
    + Math.round(log.filter((l) => l.type === 'review').reduce((a, l) => a + Math.min(l.ms || 0, 120000), 0) / 60000);
  const qlog = log.filter((l) => l.type === 'question' && !l.pretest);
  const rows = exam.topics.map(({ code, name, weight: w }) => {
    const bs = blocks.filter((b) => b.topic === code);
    const studied = bs.filter((b) => b.studiedAt).length;
    const rc = cards.filter((c) => c.topic === code && c.active && c.state !== 'new');
    const ret = rc.length ? rc.reduce((a, c) => a + retrievability(c, now), 0) / rc.length : null;
    const ql = qlog.filter((l) => l.topic === code);
    const acc = ql.length ? ql.filter((l) => l.correct).length / ql.length : null;
    return { code, name, w, total: bs.length, studied, ret, acc, n: rc.length };
  });
  const last14 = [...Array(14)].map((_, k) => {
    const d = dayKey(now - (13 - k) * DAY);
    return log.filter((l) => (l.type === 'review' || l.type === 'study') && dayKey(l.ts) === d).length;
  });
  const max = Math.max(1, ...last14);
  const pct = (x) => (x === null ? '–' : Math.round(100 * x) + '%');
  const topicRow = (r) => `<div class="topic">
        <div class="row"><b class="small">${esc(r.name)}</b><span class="muted small">${r.w}%</span></div>
        <div class="bar"><i style="width:${r.total ? 100 * r.studied / r.total : 0}%"></i></div>
        <div class="row muted small"><span>${r.studied}/${r.total} blocos</span><span>Retenção ${pct(r.ret)}</span><span>Acerto ${pct(r.acc)}</span></div>
      </div>`;
  render(`
    <header class="top"><h1>Progresso</h1><span class="chip">${esc(exam.name)}</span></header>
    <section class="card stats">
      <div><b>${blocks.filter((b) => b.studiedAt).length}/${blocks.length}</b><span>blocos</span></div>
      <div><b>${Math.round(minutes / 60 * 10) / 10} h</b><span>estudadas</span></div>
      <div><b>${st}</b><span>dias seguidos</span></div>
    </section>
    ${mapHtml ? `<section class="card"><h3>Mapa de domínio</h3>
      <p class="muted small">Cada quadrado é um objetivo de aprendizagem (em blocos antigos, o bloco inteiro). <span class="lg dm-top"></span> domina <span class="lg dm-mid"></span> em progresso <span class="lg dm-low"></span> esquecendo <span class="lg dm-none"></span> não estudado. Toque para abrir.</p>
      ${mapHtml}</section>` : ''}
    <section class="card"><h3>Atividade: 14 dias</h3><div class="spark">${last14.map((v) => `<i style="height:${Math.max(4, 100 * v / max)}%" title="${v}"></i>`).join('')}</div></section>
    <section class="card"><h3>Por matéria</h3>
      <p class="muted small">Peso na prova · cobertura · retenção estimada (FSRS) · acerto em questões</p>
      ${rows.filter((r) => r.total).map(topicRow).join('') || '<p class="muted small">Nenhum material ainda.</p>'}
      ${rows.some((r) => !r.total) ? `<details class="more"><summary>${rows.filter((r) => !r.total).length} matéria(s) ainda sem material</summary>${rows.filter((r) => !r.total).map(topicRow).join('')}</details>` : ''}
    </section>
  `, { open: (el) => go('#/block/' + el.dataset.id) });
}

// ---------- CONTA (servidor/api.php) ----------
const defaultApiUrl = () => (/github\.io$|localhost$/.test(location.hostname) ? '' : location.origin + location.pathname.replace(/[^/]*$/, '') + 'servidor/api.php');
let acctEmail = '';
async function acctApi(path, body) {
  const srv = document.getElementById('ac-srv')?.value.trim().replace(/\/+$/, '') || settings.get().acctServer;
  let res;
  try { res = await fetch(srv + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' }); } catch (e) {
    throw new Error(`Não consegui falar com o servidor (${e.message}). Confira o endereço.`);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok && res.status !== 503) throw new Error(data.erro || `Erro ${res.status} no servidor.`);
  return { srv, data, status: res.status };
}
// Passos: start (confere o servidor) → setup (primeira vez: chave e administrador) → code (envia código) → verify (entra).
async function acctFlow(step) {
  const box = document.getElementById('ac-step');
  const v = (id) => document.getElementById(id)?.value.trim() || '';
  try {
    if (step === 'start') {
      const { data } = await acctApi('/status');
      if (!data.configurado) {
        box.innerHTML = `<p class="small">Servidor novo: configure uma vez. A chave fica só no servidor.</p>
          <label class="lbl">Chave da API da Anthropic</label><input id="ac-key" type="password" autocomplete="off" placeholder="sk-ant-…">
          <label class="lbl">E-mail do administrador (você)</label><input id="ac-admin" type="email" autocomplete="email">
          <button class="btn primary" data-act="acsetup">Configurar servidor</button>`;
      } else acctEmailStep(box);
    }
    if (step === 'setup') {
      await acctApi('/setup', { anthropicKey: v('ac-key'), adminEmail: v('ac-admin') });
      toast('Servidor configurado.');
      acctEmailStep(box, v('ac-admin'));
    }
    if (step === 'code') {
      acctEmail = v('ac-email');
      const { data } = await acctApi('/auth/code', { email: acctEmail });
      box.innerHTML = `<p class="small">Enviamos um código de 6 dígitos para <b>${esc(acctEmail)}</b> (veja também o spam).</p>
        <label class="lbl">Código</label><input id="ac-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" value="${esc(data.devCode || '')}">
        <div class="row gap"><button class="btn primary" data-act="acverify">Entrar</button><button class="btn small" data-act="acstart">Voltar</button></div>`;
    }
    if (step === 'verify') {
      const { srv, data } = await acctApi('/auth/verify', { email: acctEmail, code: v('ac-code') });
      settings.set({ acctServer: srv, acctToken: data.token, acctEmail: data.email, acctAdmin: data.admin, syncVersion: '', syncAt: 0 });
      toast('Pronto! Você entrou na conta.');
      await viewSettings();
      sync.run(false);
    }
  } catch (e) { toast(e.message, 6000); }
}
const acctEmailStep = (box, email = '') => {
  box.innerHTML = `<label class="lbl">Seu e-mail</label><input id="ac-email" type="email" autocomplete="email" value="${esc(email)}">
    <button class="btn primary" data-act="accode">Enviar código</button>`;
};

// ---------- AJUSTES ----------
let diagText = '';
let advOpen = false; // "Avançado" aberto/fechado durante a sessão
document.addEventListener('toggle', (e) => { if (e.target.id === 'adv') advOpen = e.target.open; }, true);
const BACKUP_DAYS = 7;
const daysSince = (ts) => Math.floor((Date.now() - ts) / DAY);
const backupLabel = (ts) => (ts ? `${new Date(ts).toLocaleDateString('pt-BR')} (${daysSince(ts) === 0 ? 'hoje' : `há ${daysSince(ts)} dia(s)`})` : 'nunca');
async function viewSettings() {
  setNav('settings');
  const s = settings.get();
  const persisted = (await navigator.storage?.persisted?.()) ?? false;
  const est = await navigator.storage?.estimate?.();
  const ver = ((await globalThis.caches?.keys?.().catch(() => [])) || []).filter((k) => k.startsWith('estudos-v')).sort((a, b) => +b.slice(9) - +a.slice(9))[0] || '';
  render(`
    <header class="top"><h1>Ajustes</h1></header>
    <section class="card" id="acct">
      <h2>Conta</h2>
      ${s.acctToken ? `<p>Conectado como <b>${esc(s.acctEmail)}</b>${s.acctAdmin ? ' (administrador)' : ''}.</p>
        <p class="muted small">A IA usa a chave do servidor e seus dados sincronizam pela conta. <span id="acct-use"></span></p>
        <p class="small" id="sy-status">Sincronização: ${syncLabel()}</p>
        <div class="row gap"><button class="btn" data-act="syncnow">Sincronizar agora</button><button class="btn small" data-act="logout">Sair</button></div>`
      : `<p class="muted small">Com conta, a IA roda pelo servidor (sem chave no aparelho), gera com o app fechado e seus dados ficam iguais no iPhone e no Mac.</p>
        <label class="lbl">Servidor</label>
        <input id="ac-srv" type="url" inputmode="url" autocomplete="off" placeholder="https://seudominio.com/estudos/servidor/api.php" value="${esc(s.acctServer || defaultApiUrl())}">
        <div id="ac-step"><button class="btn" data-act="acstart">Continuar</button></div>`}
    </section>
    <section class="card">
      <h2>Prova</h2>
      ${exam ? `${examPicker()}
      <p class="muted small">${exam.topics.length} matérias · ${fmtLabel(exam)} · ${exam.secsPerQ} s/questão${exam.examDate ? ` · prova em ${esc(new Date(exam.examDate + 'T12:00:00').toLocaleDateString('pt-BR'))}` : ''}</p>
      <div class="row gap"><button class="btn" data-act="editexam">Editar prova</button><button class="btn" data-act="newexam">Nova prova</button></div>`
      : '<button class="btn" data-act="newexam">Criar prova</button>'}
    </section>
    <section class="card">
      <h2>IA</h2>
      <label class="lbl">Modelo</label>
      <select id="s-model">${MODELS.map(([id, l]) => `<option value="${id}" ${id === s.model ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
      ${s.acctToken ? '' : `<label class="lbl">Chave da API (só sem conta)</label>
      <input id="s-key" type="password" autocomplete="off" placeholder="sk-ant-…" value="${esc(s.apiKey)}">
      <p class="muted small">Crie em console.anthropic.com → API Keys. Fica salva só neste aparelho.</p>`}
      <button class="btn" data-act="save">Salvar</button>
    </section>
    <section class="card">
      <h2>Lembrete diário</h2>
      <div class="row gap"><input id="rm-time" type="time" value="${esc(s.reminderTime || '20:00')}" style="max-width:9em"><button class="btn" data-act="ics">Adicionar ao Calendário</button></div>
      <p class="muted small">Cria um evento diário no Calendário, com alerta no horário.</p>
    </section>
    <section class="card">
      <h2>Dados</h2>
      <p class="small">Último backup: <b id="bk-last">${backupLabel(s.lastBackup)}</b> · ${persisted ? 'armazenamento protegido' : 'armazenamento não protegido (instale na Tela de Início)'}${est ? ` · ${(est.usage / 1048576).toFixed(1)} MB` : ''}</p>
      <div class="row gap"><button class="btn" data-act="export">Exportar backup</button>
      <label class="btn file">Importar<input type="file" accept=".json,application/json" data-change="import" hidden></label></div>
    </section>
    <details class="card adv" id="adv" ${advOpen ? 'open' : ''}>
      <summary>Avançado e diagnóstico</summary>
      <h3>Testar a IA</h3>
      <div class="row gap"><button class="btn small" data-act="test">Testar chave</button><button class="btn small" data-act="diag">Diagnóstico da API</button><button class="btn small" data-act="longtest">Teste de geração completa (~US$ 0,05)</button></div>
      <div id="diag"></div>
      ${s.acctToken ? '' : `<h3>Sincronização sem conta (sync.php)</h3>
      <label class="lbl">Endereço do sync.php</label>
      <input id="sy-url" type="url" inputmode="url" autocomplete="off" placeholder="https://seudominio.com/estudos/sync.php" value="${esc(s.syncUrl || defaultSyncUrl())}">
      <label class="lbl">Senha (na primeira vez, a que você digitar vira a senha do servidor; 16+ caracteres)</label>
      <input id="sy-token" type="password" autocomplete="off" value="${esc(s.syncToken || '')}">
      <div class="row gap"><button class="btn small" data-act="syncsave">Salvar e sincronizar</button>${s.syncUrl ? '<button class="btn small" data-act="syncoff">Desativar</button>' : ''}</div>
      <p class="small" id="sy-status">Sincronização: ${syncLabel()}</p>`}
      <h3>Instalar no iPhone</h3>
      <p class="small">No Safari: Compartilhar → <b>Adicionar à Tela de Início</b>. O app instalado guarda os dados separado do Safari: para levar o que já fez, exporte o backup e importe no app.</p>
      <h3>Apagar</h3>
      <button class="btn small danger" data-act="wipe">Apagar tudo deste aparelho</button>
      ${ver ? `<p class="muted small" id="app-version">Versão do app: ${esc(ver.replace('estudos-', ''))}</p>` : ''}
    </details>
  `, {
    save: () => {
      settings.set({
        ...(document.getElementById('s-key') ? { apiKey: document.getElementById('s-key').value.trim() } : {}),
        model: document.getElementById('s-model').value,
      });
      toast('Salvo.');
    },
    diag: async (el) => {
      handlers.save();
      const box = document.getElementById('diag');
      const env = `${navigator.onLine ? 'online' : 'OFFLINE'} · ${matchMedia('(display-mode: standalone)').matches || navigator.standalone ? 'app instalado' : 'navegador'} · ${navigator.userAgent.replace(/^Mozilla\/5.0 /, '').slice(0, 120)}`;
      const show = (rows, done) => {
        box.innerHTML = `<div class="diag">${rows.map((r) => `<div class="mini"><b>${r.skip ? '➖' : r.ok ? '✅' : '❌'} ${esc(r.name)}</b><br><span class="small">${r.skip ? 'não se aplica' : esc(r.info)}</span>${r.raw ? `<br><span class="muted small">${esc(r.raw)}</span>` : ''}</div>`).join('')}
          ${done ? '' : '<p class="small">⏳ Testando…</p>'}<p class="muted small">${esc(env)}</p>
          ${done ? '<button class="btn small" data-act="copydiag">Copiar resultado</button>' : ''}</div>`;
        diagText = rows.map((r) => `${r.skip ? '-' : r.ok ? 'OK' : 'FALHOU'} ${r.name}: ${r.skip ? 'n/a' : r.info}${r.raw ? ` [${r.raw}]` : ''}`).join('\n') + `\n${env}\nmodelo: ${settings.get().model}`;
      };
      el.disabled = true;
      show([], false);
      try { show(await diagnose(exam, (rows) => show(rows, false)), true); } catch (e) { box.innerHTML = `<p class="warn">${esc(e.message)}</p>`; }
      el.disabled = false;
    },
    longtest: async (el) => {
      handlers.save();
      if (!exam) return toast('Crie uma prova primeiro.');
      const box = document.getElementById('diag');
      const t0 = Date.now();
      const env = `${navigator.onLine ? 'online' : 'OFFLINE'} · ${matchMedia('(display-mode: standalone)').matches || navigator.standalone ? 'app instalado' : 'navegador'} · ${settings.get().model}`;
      const paint = (msg) => { box.innerHTML = `<div class="diag"><div class="mini"><b>Teste de geração completa</b><br><span class="small">${esc(msg)}</span></div><p class="muted small">${esc(env)}</p>${diagText ? '<button class="btn small" data-act="copydiag">Copiar resultado</button>' : ''}</div>`; };
      el.disabled = true;
      diagText = '';
      paint('Mantenha esta tela aberta e o iPhone desbloqueado…');
      const fake = { title: 'Teste', text: 'Teste de diagnóstico: explique o conceito central da primeira matéria em nível introdutório.', topic: exam.topics[0]?.code, kind: 'ai', docName: 'Teste', pageFrom: 0, pageTo: 0 };
      let last = 0;
      try {
        const { data } = await generateBlock(fake, exam, (p) => { if (Date.now() - last > 300) { last = Date.now(); paint(`Recebendo… ${Math.round(p * 100)}% · ${Math.round((Date.now() - t0) / 1000)} s`); } });
        diagText = `OK geração completa: ${Math.round((Date.now() - t0) / 1000)} s, ${data.cards?.length || 0} cards, ${data.mcqs?.length || 0} questões\n${env}\n${navigator.userAgent}`;
        paint(`✅ Gerou em ${Math.round((Date.now() - t0) / 1000)} s: ${data.cards?.length || 0} cards e ${data.mcqs?.length || 0} questões. A geração funciona neste aparelho.`);
      } catch (e) {
        diagText = `FALHOU geração completa: ${e.message}\n${env}\n${navigator.userAgent}`;
        paint('❌ ' + e.message);
      }
      el.disabled = false;
    },
    acstart: () => acctFlow('start'),
    acsetup: () => acctFlow('setup'),
    accode: () => acctFlow('code'),
    acverify: () => acctFlow('verify'),
    logout: async () => {
      const st = settings.get();
      try { await fetch(st.acctServer + '/auth/logout', { method: 'POST', headers: { 'X-Session': st.acctToken } }); } catch { /* offline: só sai daqui */ }
      settings.set({ acctToken: '', acctEmail: '', acctAdmin: false, syncVersion: '', syncAt: 0 });
      toast('Você saiu da conta.');
      viewSettings();
    },
    syncsave: async () => {
      const url = document.getElementById('sy-url').value.trim();
      const token = document.getElementById('sy-token').value.trim();
      if (!/^https:\/\//.test(url) && !/^http:\/\/localhost/.test(url)) return toast('O endereço precisa começar com https://');
      if (token.length < 16) return toast('Use a senha do sync.php (16 caracteres ou mais).');
      const changed = url !== settings.get().syncUrl;
      settings.set({ syncUrl: url, syncToken: token, ...(changed ? { syncVersion: '', syncAt: 0 } : {}) });
      await sync.run(false);
    },
    syncnow: () => sync.run(false),
    syncoff: () => { settings.set({ syncUrl: '', syncToken: '', syncVersion: '', syncAt: 0 }); toast('Sincronização desativada.'); viewSettings(); },
    copydiag: async () => {
      try { await navigator.clipboard.writeText(diagText); toast('Copiado. Cole na conversa com o Claude.'); } catch { toast('Não consegui copiar; tire um print da tela.'); }
    },
    test: async (el) => {
      handlers.save();
      el.disabled = true; el.textContent = 'Testando…';
      try { const m = await testKey(); toast('Chave OK ✅ (' + m + ')'); } catch (e) { toast(e.message, 5000); }
      el.disabled = false; el.textContent = 'Testar chave';
    },
    pickexam: pickExam,
    editexam: () => go('#/exam/' + exam.id),
    newexam: () => go('#/exam/new'),
    ics: () => {
      const t = document.getElementById('rm-time').value || '20:00';
      settings.set({ reminderTime: t });
      reminderIcs(t);
    },
    export: exportBackup,
    import: (el) => importBackup(el.files[0]),
    wipe: async () => {
      if (!confirm('Apagar TODOS os materiais, cards e progresso? Isso não tem volta.')) return;
      for (const st of db.stores) await db.clear(st);
      toast('Tudo apagado.');
      go('#/');
    },
  });
  if (s.acctToken) {
    fetch(s.acctServer + '/me', { headers: { 'X-Session': s.acctToken }, cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((me) => {
      const el = document.getElementById('acct-use');
      if (el && me) el.textContent = me.limite ? `Uso da IA hoje: ${me.usoHoje} de ${me.limite} pedidos.` : `Uso da IA hoje: ${me.usoHoje} pedidos (sem limite).`;
    }).catch(() => {});
  }
}

// Lembrete: arquivo .ics com evento diário recorrente (o iOS só notifica PWA via Web Push, que exige servidor).
function reminderIcs(hhmm) {
  const [h, m] = hhmm.split(':').map((x) => String(+x || 0).padStart(2, '0'));
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const url = location.origin + location.pathname;
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Estudos//Lembrete//PT', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT', `UID:estudos-lembrete-${Date.now()}@estudos`, `DTSTAMP:${stamp}`,
    `DTSTART:${ymd}T${h}${m}00`, 'DURATION:PT15M', 'RRULE:FREQ=DAILY',
    'SUMMARY:Estudar: revisões do dia', `DESCRIPTION:Abra o app Estudos: ${url}`, `URL:${url}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Hora de estudar', 'TRIGGER:PT0M', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = 'lembrete-estudos.ics';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast(`Lembrete diário às ${h}:${m}: abra o arquivo e toque em "Adicionar".`, 5000);
}

// Configurações que nunca saem do aparelho (nem no backup, nem na sincronização).
const LOCAL_ONLY = ['apiKey', 'syncUrl', 'syncToken', 'syncVersion', 'syncAt', 'lastBackup', 'acctServer', 'acctToken', 'acctEmail', 'acctAdmin'];

async function buildBackup() {
  const s = settings.get();
  for (const k of LOCAL_ONLY) delete s[k];
  const data = { app: 'cfa-study', version: 2, exportedAt: new Date().toISOString(), settings: s };
  for (const st of db.stores) data[st] = await db.all(st);
  // Infinity não existe em JSON: cards inativos usam due = null.
  data.cards = data.cards.map((c) => ({ ...c, due: Number.isFinite(c.due) ? c.due : null }));
  return data;
}

async function applyBackup(data) {
  if (data.app !== 'cfa-study') throw new Error('Arquivo não é um backup deste app.');
  await changes.silently(async () => {
    for (const st of db.stores) {
      await db.clear(st);
      let rows = data[st] || [];
      if (st === 'cards') rows = rows.map((c) => ({ ...c, due: c.due ?? Infinity }));
      await db.putMany(st, rows);
    }
  });
  const keep = Object.fromEntries(LOCAL_ONLY.map((k) => [k, settings.get()[k]]));
  const incoming = { ...data.settings };
  for (const k of LOCAL_ONLY) delete incoming[k];
  settings.set({ ...incoming, ...keep });
  await changes.silently(migrate);
}

async function exportBackup() {
  const data = await buildBackup();
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const file = new File([blob], `estudos-backup-${dayKey(Date.now())}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Backup Estudos' }); backupDone(); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  backupDone();
}

function backupDone() {
  settings.set({ lastBackup: Date.now() });
  const el = document.getElementById('bk-last');
  if (el) el.textContent = backupLabel(Date.now());
  document.getElementById('bk-remind')?.remove();
}

async function importBackup(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    // "cfa-study" é o identificador interno do formato (mantido para aceitar backups antigos, version 1, sem provas).
    if (data.app !== 'cfa-study') throw new Error('Arquivo não é um backup deste app.');
    if (!confirm('Importar substitui todos os dados atuais. Continuar?')) return;
    await applyBackup(data);
    // Importar é uma mudança local: com sincronização ativa, vai para a nuvem no próximo envio.
    localStorage.setItem('estudos-changed', String(Date.now()));
    toast('Backup importado.');
    go('#/');
  } catch (e) { toast('Erro ao importar: ' + e.message, 5000); }
}

// ---------- SINCRONIZAÇÃO (servidor próprio, ex.: Hostinger: servidor/sync.php) ----------
// Guarda o backup inteiro na nuvem. Ao abrir/voltar ao app: baixa se a nuvem mudou; depois de estudar: envia.
// Se os dois lados mudaram, pergunta qual manter.
const sync = {
  busy: false,
  on: () => { const s = settings.get(); return !!(s.acctToken || (s.syncUrl && s.syncToken)); },
  dirty: () => changes.last() > (settings.get().syncAt || 0),
  async req(method, { query = '', body, base } = {}) {
    const s = settings.get();
    const headers = s.acctToken ? { 'X-Session': s.acctToken } : { 'X-Sync-Token': s.syncToken };
    const url = s.acctToken ? s.acctServer + '/sync' : s.syncUrl;
    if (body) headers['Content-Type'] = 'application/json';
    if (base !== undefined) headers['X-Base-Version'] = base;
    let res;
    try { res = await fetch(url + query, { method, headers, body, cache: 'no-store' }); } catch (e) {
      throw new Error(`Não consegui falar com o servidor de sincronização (${e.message}). Confira o endereço e a internet.`);
    }
    if (res.status === 401) throw new Error(s.acctToken ? 'Sincronização: sua sessão expirou. Entre de novo em Ajustes → Conta.' : 'Sincronização: senha errada (confira o sync.php e Ajustes).');
    return res;
  },
  async push(force = false) {
    const data = await buildBackup();
    data.syncedAt = String(Date.now());
    const res = await this.req('PUT', { query: force ? '?force=1' : '', body: JSON.stringify(data), base: settings.get().syncVersion || '' });
    if (res.status === 409) return 'conflict';
    if (!res.ok) throw new Error(`Sincronização: erro ${res.status} ao enviar. ${(await res.text()).slice(0, 120)}`);
    settings.set({ syncVersion: (await res.json()).version, syncAt: Date.now() });
    return 'pushed';
  },
  async pull() {
    if (queue.running) return 'later'; // não troca os dados durante a geração
    const res = await this.req('GET');
    if (res.status === 404) return 'empty';
    if (!res.ok) throw new Error(`Sincronização: erro ${res.status} ao baixar.`);
    const data = await res.json();
    await applyBackup(data);
    settings.set({ syncVersion: String(data.syncedAt), syncAt: Date.now() });
    return 'pulled';
  },
  // Decide o que fazer. auto=true: chamado sozinho (abrir, voltar, depois de mudanças).
  async run(auto = true) {
    if (!this.on() || this.busy || (auto && !navigator.onLine)) return;
    if (auto && BUSY_VIEWS.includes(view.name)) return; // não troca a tela no meio de um estudo
    this.busy = true;
    try {
      const meta = await (await this.req('GET', { query: '?meta=1' })).json();
      const remote = meta.version || '';
      const known = settings.get().syncVersion || '';
      const hasLocal = (await db.count('exams')) > 0;
      let r = 'same';
      if (!remote) r = hasLocal ? await this.push() : 'empty';
      else if (remote === known) r = this.dirty() ? await this.push() : 'same';
      else if (!hasLocal || (known && !this.dirty())) r = await this.pull();
      else r = 'conflict';
      if (r === 'conflict') {
        const baixar = confirm('Este aparelho e a nuvem têm mudanças diferentes.\n\nOK = usar os dados da NUVEM (as mudanças deste aparelho são descartadas).\nCancelar = enviar ESTE aparelho para a nuvem (substitui o que está lá).');
        r = baixar ? await this.pull() : await this.push(true);
      }
      if (r === 'pulled') { toast('Dados atualizados da nuvem.'); route(); }
      if (r === 'pushed' && !auto) toast('Enviado para a nuvem.');
      if (r === 'same' && !auto) toast('Já está tudo sincronizado.');
      paintSync();
    } catch (e) {
      if (!auto) toast(e.message, 6000);
      paintSync(e.message);
    } finally { this.busy = false; }
  },
};
// App servido pela Hostinger (Git): o sync.php fica junto, em servidor/sync.php.
const defaultSyncUrl = () => (/github\.io$|localhost$/.test(location.hostname) ? '' : location.origin + location.pathname.replace(/[^/]*$/, '') + 'servidor/sync.php');
const syncLabel = () => { const s = settings.get(); return !sync.on() ? 'desativada' : s.syncAt ? `última em ${new Date(s.syncAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : 'ainda não sincronizou'; };
function paintSync(err) {
  const el = document.getElementById('sy-status');
  if (el) el.textContent = err ? `⚠️ ${err}` : `Sincronização: ${syncLabel()}`;
}
let syncT = 0;
addEventListener('estudos-change', () => { if (!sync.on()) return; clearTimeout(syncT); syncT = setTimeout(() => sync.run(true), 15000); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync.run(true); else if (sync.on() && sync.dirty()) sync.run(true); });
addEventListener('online', () => sync.run(true));

// ---------- PROVA (criar / editar) ----------
const topicsText = (e) => e.topics.map((t) => `${t.code} | ${t.name} | ${t.weight}`).join('\n');

const SYL_PAGES = 40;

// Uma matéria por linha: "CÓDIGO | Nome | Peso" (ou "Nome | Peso"; o código é gerado).
function parseTopics(txt) {
  const out = [];
  for (const line of txt.split('\n').map((l) => l.trim()).filter(Boolean)) {
    let p = line.split('|').map((x) => x.trim());
    let weight = 0;
    if (p.length > 1 && /^\d+([.,]\d+)?%?$/.test(p[p.length - 1])) weight = parseFloat(p.pop().replace(',', '.'));
    let [code, name] = p.length > 1 ? p : ['', p[0]];
    if (!name) continue;
    code = (code || name.normalize('NFD').replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).map((w) => w[0]).join('') || 'T').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'T';
    let c = code;
    for (let k = 2; out.some((t) => t.code === c); k++) c = code + k;
    out.push({ code: c, name, weight: weight || 5 });
  }
  return out;
}

async function viewExam(id) {
  const editing = id && id !== 'new' ? examsById[id] : null;
  const first = !exams.length;
  setNav(first ? '' : 'settings'); // primeira vez: nenhuma aba marcada (não é a tela de Ajustes)
  const back = () => (first ? null : history.back());
  const header = (title) => `<header class="top">${first ? '' : '<button class="back" data-act="back">‹</button>'}<h1 class="sm">${esc(title)}</h1></header>`;

  const pick = () => render(`
    ${header(first ? 'Qual é a sua prova?' : 'Nova prova')}
    <section class="card">
      ${first ? '<p>Escolha um modelo pronto ou monte a sua. Dá para estudar para várias provas em paralelo.</p>' : ''}
      ${['I', 'II', 'III'].map((l) => `<button class="item" data-act="tpl" data-t="${l}"><span class="grow"><b>CFA Level ${l}</b><br><span class="muted small">Modelo pronto: matérias e pesos do CFA, 3 alternativas</span></span><span class="chev">›</span></button>`).join('')}
      <button class="item" data-act="tpl" data-t="custom"><span class="grow"><b>Prova personalizada</b><br><span class="muted small">Do zero: você define matérias, pesos e formato</span></span><span class="chev">›</span></button>
      <button class="item" data-act="tpl" data-t="ai"><span class="grow"><b>Criar com IA</b><br><span class="muted small">Envie ou cole o edital, a ementa ou o sumário; a IA sugere matérias e pesos para você revisar</span></span><span class="chev">›</span></button>
    </section>
    ${first ? `<section class="card">
      <h2>Já usava o app no Safari?</h2>
      <p class="small">No iPhone, o app da Tela de Início guarda os dados separado do Safari. Para trazer suas provas e seu progresso: no Safari, abra Ajustes → <b>Exportar backup</b> e salve em Arquivos; depois importe aqui.</p>
      <label class="btn file">Importar backup<input type="file" accept=".json,application/json" data-change="import" hidden></label>
      <p class="muted small">A chave da API não vai no backup: coloque de novo em Ajustes.</p>
    </section>` : ''}`, {
    back,
    import: (el) => importBackup(el.files[0]),
    tpl: (el) => {
      const t = el.dataset.t;
      if (t === 'ai') return aiStep();
      form(t === 'custom' ? blankExam() : cfaExam(t));
    },
  });

  const aiStep = () => render(`
    ${header('Criar com IA')}
    <section class="card">
      <label class="lbl">Edital, ementa ou sumário de um livro</label>
      <label class="btn file">Enviar arquivo (PDF / PPTX / TXT)
        <input type="file" id="ex-file" accept=".pdf,.pptx,.txt,.md,application/pdf" data-change="sylfile" hidden>
      </label>
      <p class="muted small">De um PDF, só as primeiras ${SYL_PAGES} páginas são lidas (onde fica o sumário de um livro). O texto aparece abaixo para você conferir.</p>
      <textarea id="ex-syl" rows="12" placeholder="Ou cole aqui o texto: edital (matérias, nº de questões, tempo, banca) ou o sumário do livro (capítulos com páginas)"></textarea>
      <p class="muted small">Só este texto vai para a IA. Você revisa tudo antes de salvar.</p>
      <button class="btn primary" data-act="suggest">Sugerir com IA</button>
    </section>`, {
    back: pick,
    sylfile: async (el) => {
      const file = el.files[0];
      if (!file) return;
      const box = document.getElementById('ex-syl');
      try {
        box.value = 'Lendo arquivo…';
        const { pages } = await extract(file, (p) => { box.value = `Lendo arquivo… ${Math.round(p * 100)}%`; }, SYL_PAGES);
        const txt = pages.map((p) => p.text).join('\n\n').trim();
        if (txt.length < 30) throw new Error('não encontrei texto (PDF escaneado?)');
        box.value = txt.slice(0, 60000);
        toast('Texto carregado. Confira e toque em "Sugerir com IA".');
      } catch (e) { box.value = ''; toast('Erro ao ler o arquivo: ' + e.message, 5000); }
    },
    suggest: async (el) => {
      const txt = document.getElementById('ex-syl').value.trim();
      if (txt.length < 30) return toast('Envie um arquivo ou cole o texto primeiro.');
      el.disabled = true; el.textContent = 'Analisando…';
      try {
        const sp = await suggestExam(txt);
        const tf = sp.format === 'tf';
        form({
          ...blankExam(), name: String(sp.name || '').slice(0, 80),
          topics: parseTopics((sp.topics || []).map((t) => `${t.code} | ${String(t.name).replace(/\|/g, '/')} | ${+t.weight || 5}`).join('\n')),
          format: tf ? 'tf' : 'mcq', options: tf ? 2 : Math.min(5, Math.max(2, +sp.options || 4)),
          secsPerQ: Math.min(600, Math.max(20, +sp.secs_per_question || 120)),
          lang: LANGS.some((l) => l[0] === sp.lang) ? sp.lang : 'pt', style: String(sp.style || ''),
        }, 'Sugestão da IA: revise nome, matérias e pesos antes de salvar.');
      } catch (e) { toast(e.message, 5000); el.disabled = false; el.textContent = 'Sugerir com IA'; }
    },
  });

  const form = (d, note = '') => render(`
    ${header(editing ? 'Editar prova' : 'Nova prova')}
    ${note ? `<section class="card"><p class="small">✨ ${esc(note)}</p></section>` : ''}
    <section class="card">
      <label class="lbl">Nome</label>
      <input id="ex-name" value="${esc(d.name)}" placeholder="Ex.: OAB 1ª fase">
      <label class="lbl">Matérias: uma por linha, "CÓDIGO | Nome | Peso %"</label>
      <textarea id="ex-topics" rows="8" placeholder="CIV | Direito Civil | 15&#10;PEN | Direito Penal | 10">${esc(topicsText(d))}</textarea>
      ${editing ? '<p class="muted small">Mudar um código desliga os materiais já enviados daquela matéria.</p>' : ''}
      <label class="lbl">Formato das questões</label>
      <select id="ex-fmt">${FORMATS.map(([v, l]) => `<option value="${v}" ${v === d.format ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <label class="lbl">Alternativas por questão (não vale para certo/errado)</label>
      <select id="ex-opts">${[2, 3, 4, 5].map((n) => `<option ${n === +d.options ? 'selected' : ''}>${n}</option>`).join('')}</select>
      <label class="lbl">Segundos por questão no simulado</label>
      <input id="ex-secs" type="number" min="10" max="900" value="${+d.secsPerQ || 120}">
      <label class="lbl">Idioma do conteúdo gerado</label>
      <select id="ex-lang">${LANGS.map(([v, l]) => `<option value="${v}" ${v === d.lang ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <label class="lbl">Data da prova</label>
      <input id="ex-date" type="date" value="${esc(d.examDate)}">
      <label class="lbl">Blocos novos por dia</label>
      <input id="ex-new" type="number" min="1" max="20" value="${+d.newBlocksPerDay || 2}">
      <label class="lbl">Estilo, banca e observações (vai para a IA)</label>
      <textarea id="ex-style" rows="3" placeholder="Ex.: banca FGV, enunciados longos, cobra jurisprudência do STJ">${esc(d.style)}</textarea>
    </section>
    <button class="btn primary wide" data-act="save">Salvar prova</button>
    ${editing ? '<button class="btn small danger wide" data-act="delexam">Excluir prova e todo o material dela</button>' : ''}
  `, {
    back: editing ? back : pick,
    save: async () => {
      const val = (k) => document.getElementById(k).value;
      const name = val('ex-name').trim();
      const topics = parseTopics(val('ex-topics'));
      if (!name) return toast('Dê um nome à prova.');
      if (!topics.length) return toast('Cadastre pelo menos uma matéria.');
      const f = val('ex-fmt');
      const ex = {
        ...d, id: d.id || uid(), createdAt: d.createdAt || Date.now(), name, topics,
        format: f, options: f === 'tf' ? 2 : +val('ex-opts'),
        secsPerQ: Math.max(10, +val('ex-secs') || 120), lang: val('ex-lang'), examDate: val('ex-date'),
        newBlocksPerDay: Math.max(1, +val('ex-new') || 2), style: val('ex-style').trim(),
      };
      await db.put('exams', ex);
      settings.set({ activeExam: ex.id });
      toast('Prova salva.');
      go('#/');
    },
    delexam: async () => {
      if (!confirm(`Excluir "${d.name}" com todos os materiais, cards, questões e histórico dela? Isso não tem volta.`)) return;
      for (const st of ['docs', 'blocks', 'cards', 'questions', 'log']) await db.delMany(st, (await db.all(st)).filter((r) => r.examId === d.id).map((r) => r.id));
      await db.del('exams', d.id);
      settings.set({ activeExam: '' });
      toast('Prova excluída.');
      go('#/');
    },
  });

  if (editing) form({ ...editing }); else pick();
}

// ---------- Migração: dados sem prova (versão 1 ou backup antigo) vão para "CFA Level <nível>" ----------
async function migrate() {
  const list = await db.all('exams');
  const orphans = {};
  for (const st of ['docs', 'blocks', 'cards', 'questions', 'log']) orphans[st] = (await db.all(st)).filter((r) => !r.examId);
  const has = Object.values(orphans).some((a) => a.length);
  if (!has && (list.length || !legacySettings())) return;
  const s = settings.get();
  let target = list.find((e) => e.id === s.activeExam) || list[0];
  if (!target) {
    target = { ...cfaExam(s.level, { lang: s.lang === 'pt' ? 'pt' : 'en', examDate: s.examDate || '', newBlocksPerDay: +s.newBlocksPerDay || 2 }), id: uid(), createdAt: Date.now() };
    await db.put('exams', target);
  }
  for (const [st, rows] of Object.entries(orphans)) if (rows.length) await db.putMany(st, rows.map((r) => ({ ...r, examId: target.id })));
  if (!list.some((e) => e.id === s.activeExam)) settings.set({ activeExam: target.id });
}

// ---------- Roteador ----------
function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }

let reloadPending = false;
const BUSY_VIEWS = ['block', 'review', 'errors', 'mock', 'exam'];

async function route() {
  if (reloadPending && !BUSY_VIEWS.includes((location.hash || '#/').split('/')[1])) { location.reload(); return; }
  view.cleanup?.();
  view.cleanup = null;
  const [, name = '', arg] = (location.hash || '#/').split('/');
  view.name = name || 'today';
  try {
    exams = (await db.all('exams')).sort((a, b) => a.createdAt - b.createdAt);
    batchedCount = (await db.byIndex('blocks', 'status', 'batched')).length;
    examsById = Object.fromEntries(exams.map((e) => [e.id, e]));
    exam = examsById[settings.get().activeExam] || exams[0] || null;
    if (name === 'exam') await viewExam(arg);
    else if (!exam && name !== 'settings') { // primeira vez: escolher a prova antes de usar as outras telas
      if (name) toast('Primeiro escolha ou crie uma prova.');
      await viewExam('new');
    }
    else if (name === 'library') await viewLibrary();
    else if (name === 'block') await viewBlock(arg);
    else if (name === 'review') await viewReview();
    else if (name === 'errors') await viewErrors();
    else if (name === 'mock') await viewMock();
    else if (name === 'progress') await viewProgress();
    else if (name === 'settings') await viewSettings();
    else await viewToday();
  } catch (e) {
    console.error(e);
    render(`<section class="card"><p class="warn">Erro: ${esc(e.message)}</p><button class="btn" data-act="home">Início</button></section>`, { home: () => go('#/') });
  }
}

window.addEventListener('hashchange', route);
queue.listeners.add(() => { if (view.name === 'library' || view.name === 'today') route(); });
// Lotes no servidor: confere ao abrir, ao voltar para o app e a cada minuto enquanto houver pendentes.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') queue.poll(); });
setInterval(() => { if (document.visibilityState === 'visible' && batchedCount) queue.poll(); }, 60000);

// Geração interrompida por falta de conexão (app em segundo plano, tela apagada, internet oscilando):
// ao voltar para o app ou a internet voltar, tenta de novo (até 3 vezes por bloco).
async function resumeAfterDrop() {
  if (document.visibilityState !== 'visible' || queue.running || !aiReady()) return;
  const failed = (await db.byIndex('blocks', 'status', 'error')).filter((b) => /conexão/i.test(b.error || '') && (b.retries || 0) < 3);
  for (const b of failed) { b.retries = (b.retries || 0) + 1; b.status = 'queued'; b.error = ''; await db.put('blocks', b); }
  if (failed.length) toast(`Retomando ${failed.length} bloco(s) interrompido(s)…`);
  if ((await db.byIndex('blocks', 'status', 'queued')).length) queue.run();
}
document.addEventListener('visibilitychange', resumeAfterDrop);
window.addEventListener('online', resumeAfterDrop);

(async function init() {
  await migrate();
  // Blocos que estavam sendo gerados quando o app fechou voltam para a fila.
  const stuck = await db.byIndex('blocks', 'status', 'generating');
  for (const b of stuck) { b.status = 'queued'; await db.put('blocks', b); }
  if ((await db.byIndex('blocks', 'status', 'queued')).length) queue.run();
  queue.poll();
  navigator.storage?.persist?.();
  route();
  sync.run(true);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
      // Ao voltar para o app, confere se há versão nova.
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    });
    // Versão nova ativada: recarrega para usá-la (mas não no meio de um estudo, quiz ou simulado).
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloadPending) return;
      reloadPending = true;
      if (!BUSY_VIEWS.includes(view.name)) location.reload();
    });
  }
})();
