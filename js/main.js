// Estudos: cursos → tópicos. Cada tópico tem aula completa, micro-aulas (para lembrar) e questões (para os simulados).
import { db, uid, settings } from './store.js';
import { generateLesson, generateMicros, generateQuestions, generateFaq, generateSheet, suggestTopics, testKey, MODELS, EXPLAIN_MODES, explainItem, fixItem, tutorTurn } from './ai.js';
import { esc, inline, lessonHtml, words } from './render.js';
import { newState, schedule, retrievability } from './fsrs.js';
import { extract } from './ingest.js';
import { GOAL, daily, achievements, tier, tierUp, tileOf, colorOf, ring } from './game.js';
import { serverOn, syncNow, syncInfo, resetSync, onRemoteData, api, ServerDrop } from './server.js';

const DAY = 86400000;
const canGen = () => !!settings.get().apiKey || serverOn();
const $ = (id) => document.getElementById(id);
const app = $('app');
const hdr = $('hdr');
const LETTERS = 'ABCDE';
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const dayKey = (ts) => new Date(ts).toLocaleDateString('sv');
const pct = (x) => (x == null ? '–' : Math.round(x * 100) + '%');
const minutes = (l) => Math.max(3, Math.round(words(l) / 200));
const LANG_NAMES = [['pt', 'Português'], ['en', 'Inglês'], ['es', 'Espanhol']];

// Modelos prontos. Trilhas separam certificações diferentes (CFA ≠ CFP); cada curso tem tudo próprio.
const CFA_I = ['Ethical and Professional Standards', 'Quantitative Methods', 'Economics', 'Financial Statement Analysis', 'Corporate Issuers', 'Equity Investments', 'Fixed Income', 'Derivatives', 'Alternative Investments', 'Portfolio Management'];
const TEMPLATES = [
  { key: 'cfa1', track: 'CFA', name: 'CFA Level I', lang: 'en', options: 3, secs: 90, topics: CFA_I },
  { key: 'cfa2', track: 'CFA', name: 'CFA Level II', lang: 'en', options: 3, secs: 90, style: 'Level II: vignette-based (item set) style questions.', topics: ['Ethical and Professional Standards', 'Quantitative Methods', 'Economics', 'Financial Statement Analysis', 'Corporate Issuers', 'Equity Valuation', 'Fixed Income', 'Derivatives', 'Alternative Investments', 'Portfolio Management'] },
  { key: 'cfa3', track: 'CFA', name: 'CFA Level III', lang: 'en', options: 3, secs: 90, style: 'Level III: application to client cases, asset allocation and portfolio construction.', topics: ['Ethical and Professional Standards', 'Asset Allocation', 'Portfolio Construction', 'Performance Measurement', 'Derivatives and Risk Management', 'Pathway (Portfolio Management, Private Markets or Private Wealth)'] },
  { key: 'cfp', track: 'CFP', name: 'CFP (Planejar)', lang: 'pt', options: 4, secs: 150, style: 'Exame CFP da Planejar (Brasil): legislação e produtos brasileiros, casos de clientes.', topics: ['Planejamento financeiro, ética e regulação', 'Gestão de ativos e investimentos', 'Planejamento de aposentadoria e previdência', 'Gestão de riscos e seguros', 'Planejamento tributário', 'Planejamento sucessório'] },
];
const trackOf = (c) => c.track || (String(c.name).match(/^(CFA|CFP)\b/i)?.[1] || '').toUpperCase();

// ---------- Interface básica ----------
let H = {};
function render(html, handlers = {}, keepScroll = false) {
  H = handlers;
  app.innerHTML = html;
  if (!keepScroll) window.scrollTo(0, 0);
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  const fn = el && (H[el.dataset.act] || GLOBAL[el.dataset.act]);
  if (!fn) return;
  e.preventDefault();
  fn(el, e);
});
document.addEventListener('input', (e) => {
  const el = e.target.closest('[data-input]');
  if (el && H[el.dataset.input]) H[el.dataset.input](el, e);
});
document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change]');
  if (el && (H[el.dataset.change] || GLOBAL[el.dataset.change])) (H[el.dataset.change] || GLOBAL[el.dataset.change])(el, e);
});
function toast(msg, ms = 2800) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), ms);
}
const go = (hash) => (location.hash === hash ? route() : (location.hash = hash));
const bar = (x, cls = '') => `<div class="bar ${cls}"><i style="width:${Math.round(Math.max(0, Math.min(1, x || 0)) * 100)}%"></i></div>`;

// ---------- Estado: curso ativo ----------
let courses = [];
let course = null;
let topics = [];
async function load() {
  courses = (await db.all('courses')).sort((a, b) => a.createdAt - b.createdAt);
  course = courses.find((c) => c.id === settings.get().course) || courses[0] || null;
  topics = course ? (await db.by('topics', 'courseId', course.id)).sort((a, b) => a.order - b.order) : [];
}
// "Explicar de outro jeito": botões sob uma questão ou objetivo; a explicação fica guardada no item.
const paras = (t) => String(t).split(/\n{2,}/).map((p) => `<p>${inline(p)}</p>`).join('');
function explainBox(kind, item, pick) {
  const ex = item.explain || {};
  return `<div class="explain" data-kind="${kind}" data-id="${esc(item.id)}"${pick != null ? ` data-pick="${pick}"` : ''}>
    <p class="muted small">Não ficou claro? Explicar de outro jeito:</p>
    <div class="exrow">${EXPLAIN_MODES.map(([m, l]) => `<button class="exb ${ex[m] ? 'has' : ''}" data-act="explain" data-m="${m}">${l}</button>`).join('')}</div>
    <div class="exout"></div>
  </div>`;
}
// "Reportar erro": o aluno descreve o problema; a IA corrige o item ali mesmo (mantém o histórico de revisão) ou explica por que já estava certo.
const datedChip = (x) => (x.dated ? '<span class="srcchip warnchip">⚠ regra que muda com o tempo: confira a vigente</span>' : '');
function reportBox(kind, item) {
  return `<div class="report" data-kind="${kind}" data-id="${esc(item.id)}"><button class="replink" data-act="rep">⚑ Reportar erro</button><div class="repout"></div></div>`;
}
function fixedHtml(kind, x) {
  return kind === 'q'
    ? `<p><b>${inline(x.stem)}</b></p><ul>${x.options.map((o, j) => `<li>${j === x.correct ? '<b>✓ ' : ''}${inline(o)}${j === x.correct ? '</b>' : ''}</li>`).join('')}</ul><div class="expl">${inline(x.explanation)}</div>`
    : `<p><b>${inline(x.question)}</b></p><p>${inline(x.answer)}</p><ul>${(x.points || []).map((p) => `<li>${inline(p)}</li>`).join('')}</ul>`;
}
const GLOBAL = {
  rep: (el) => {
    const box = el.closest('.report'); const out = box.querySelector('.repout');
    if (out.querySelector('textarea')) { out.innerHTML = ''; return; }
    out.innerHTML = `<div class="card repform"><label>O que está errado?<textarea rows="3" placeholder="Ex.: a alíquota mudou; a resposta certa é a C; a pergunta está ambígua…"></textarea></label>
      <div class="row"><button class="btn small primary" data-act="repfix">Corrigir com a IA</button><button class="btn small ghost danger" data-act="repdel">Remover este item</button></div></div>`;
    out.querySelector('textarea').focus();
  },
  repfix: async (el) => {
    const box = el.closest('.report'); const out = box.querySelector('.repout');
    const complaint = out.querySelector('textarea').value.trim();
    if (complaint.length < 4) return toast('Diga em poucas palavras o que está errado.');
    if (!canGen()) return toast('Conecte o servidor ou coloque a chave da API nos ajustes.');
    const kind = box.dataset.kind, store = kind === 'q' ? 'questions' : 'micros';
    const item = await db.get(store, box.dataset.id);
    if (!item) return toast('Este item não existe mais.');
    out.innerHTML = '<p class="muted small">Conferindo e corrigindo…</p>';
    try {
      const c = await db.get('courses', item.courseId), t = await db.get('topics', item.topicId);
      const r = await fixItem(c, t, kind, item, complaint);
      const cur = await db.get(store, item.id);
      if (r.changed && cur) {
        const keep = kind === 'q' ? { stem: r.stem, options: r.options, correct: r.correct, explanation: r.explanation } : { title: r.title, points: r.points, question: r.question, answer: r.answer };
        Object.assign(cur, keep, { source: r.source || cur.source || '', dated: !!r.dated, explain: {}, fixedAt: Date.now(), report: complaint });
        await db.put(store, cur);
      }
      if (out.isConnected) out.innerHTML = `<div class="card exbox"><b>${r.changed ? 'Corrigido ✓' : 'O item estava certo'}</b><p>${inline(r.note)}</p>${r.changed ? `<div class="fixed">${fixedHtml(kind, cur || r)}</div><p class="muted small">A versão corrigida já vale nas próximas revisões e simulados.</p>` : ''}</div>`;
    } catch (e) {
      if (out.isConnected) out.innerHTML = `<p class="st bad small">${esc(e.message)}</p>`;
    }
  },
  repdel: async (el) => {
    const box = el.closest('.report');
    if (!confirm('Remover este item? Ele sai das revisões e dos simulados.')) return;
    const store = box.dataset.kind === 'q' ? 'questions' : 'micros';
    await db.del(store, box.dataset.id);
    box.closest('.card.micro')?.remove();
    box.querySelector('.repout').innerHTML = '<p class="muted small">Removido. Ele não aparece mais.</p>';
    box.querySelector('.replink')?.remove();
  },
  explain: async (el) => {
    const box = el.closest('.explain'); const out = box.querySelector('.exout');
    const kind = box.dataset.kind, id = box.dataset.id, mode = el.dataset.m;
    const label = el.textContent.replace(' ✓', '');
    box.querySelectorAll('.exb').forEach((b) => b.classList.toggle('on', b === el));
    const store = kind === 'q' ? 'questions' : 'micros';
    const item = await db.get(store, id);
    if (!item) return;
    if (item.explain?.[mode]) { out.innerHTML = `<div class="card exbox"><b>${esc(label)}</b>${paras(item.explain[mode])}</div>`; return; }
    if (!canGen()) { out.innerHTML = '<p class="st bad small">Conecte o servidor ou coloque a chave da API nos ajustes.</p>'; return; }
    out.innerHTML = '<p class="muted small">Escrevendo a explicação…</p>';
    box.querySelectorAll('.exb').forEach((b) => { b.disabled = true; });
    try {
      const c = await db.get('courses', item.courseId);
      const t = await db.get('topics', item.topicId);
      const text = await explainItem(c, t, kind, item, mode, box.dataset.pick != null ? +box.dataset.pick : null);
      const cur = await db.get(store, id); // pode ter mudado (revisão) enquanto gerava
      if (cur) { cur.explain = { ...(cur.explain || {}), [mode]: text }; await db.put(store, cur); }
      if (out.isConnected) { out.innerHTML = `<div class="card exbox"><b>${esc(label)}</b>${paras(text)}</div>`; el.classList.add('has'); }
    } catch (e) {
      if (out.isConnected) out.innerHTML = `<p class="st bad small">${esc(e.message)}</p>`;
    } finally { box.querySelectorAll('.exb').forEach((b) => { b.disabled = false; }); }
  },
  pickcourse: (el) => {
    if (el.value === '__new') return go('#/novo');
    settings.set({ course: el.value });
    route();
  },
};
const GEAR = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>';
const courseSelect = (cls) => `<select class="${cls}" data-change="pickcourse" aria-label="Curso">
      ${[...new Set(courses.map(trackOf))].map((tr) => `<optgroup label="${esc(tr || 'Outros cursos')}">${courses.filter((c) => trackOf(c) === tr).map((c) => `<option value="${esc(c.id)}" ${c.id === course.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</optgroup>`).join('')}
      <option value="__new">＋ Novo curso…</option>
    </select>`;
function header() {
  hdr.innerHTML = course ? `
    ${courseSelect('pick')}
    <a class="gear" href="#/ajustes" aria-label="Ajustes"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg></a>`
    : '<span class="brand">Estudos</span><a class="gear" href="#/ajustes" aria-label="Ajustes"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg></a>';
}
function setTab(name) { document.querySelectorAll('#tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === name)); }

// ---------- Fila de geração: cada tópico tem 3 tarefas independentes (aula, micro-aulas, questões) ----------
const KINDS = ['micros', 'questions', 'lesson']; // o que "gerar o módulo" cria
const EXTRA = ['faq', 'sheet', 'likely']; // revisão rápida: só quando pedido
const ALL_KINDS = [...KINDS, ...EXTRA];
const KIND_LABEL = { lesson: 'Aula completa', micros: 'Objetivos (micro-aulas)', questions: 'Questões', faq: 'Dúvidas mais comuns', sheet: 'Resumo de 1 página', likely: 'Questões mais prováveis' };
const KIND_DOING = { lesson: 'Escrevendo a aula', micros: 'Criando objetivos', questions: 'Criando questões', faq: 'Levantando as dúvidas comuns', sheet: 'Escrevendo o resumo', likely: 'Prevendo as questões' };
const jobOf = (t, k) => t.jobs?.[k]; // 'queued' | 'running' | { error, tries } | undefined
const gen = {
  running: false, id: null, kind: null, pct: 0,
  async add(ids, kinds = KINDS) {
    for (const id of ids) {
      const t = await db.get('topics', id);
      if (!t) continue;
      t.jobs = { ...(t.jobs || {}) };
      t.jobIds = { ...(t.jobIds || {}) };
      for (const k of kinds) if (t.jobs[k] !== 'running') { t.jobs[k] = 'queued'; t.jobIds[k] = uid(); }
      t.queuedAt = Date.now();
      await db.put('topics', t);
    }
    this.run();
    route();
  },
  async run() {
    if (this.running) return;
    if (!canGen()) { toast('Coloque sua chave da API (ou conecte o servidor) nos ajustes para gerar o conteúdo.', 4000); return; }
    this.running = true;
    let lock = null;
    try { lock = await navigator.wakeLock?.request('screen'); } catch { /* sem wake lock */ }
    try {
      for (;;) {
        const all = await db.all('topics');
        const t = all.filter((x) => ALL_KINDS.some((k) => jobOf(x, k) === 'queued')).sort((a, b) => (a.queuedAt || 0) - (b.queuedAt || 0) || a.order - b.order)[0];
        if (!t) break;
        const kind = ALL_KINDS.find((k) => jobOf(t, k) === 'queued');
        const c = await db.get('courses', t.courseId);
        const siblings = all.filter((x) => x.courseId === t.courseId);
        this.id = t.id; this.kind = kind; this.pct = 0;
        t.jobIds = { ...(t.jobIds || {}) }; t.jobIds[kind] ||= uid();
        const jobId = t.jobIds[kind];
        t.jobs[kind] = 'running'; await db.put('topics', t); paint();
        const prog = (p) => { this.pct = p; paint(); };
        try {
          const run = { lesson: generateLesson, micros: generateMicros, questions: generateQuestions, faq: generateFaq, sheet: generateSheet, likely: (...a) => generateQuestions(...a, true) }[kind];
          const out = await run(c, t, siblings, prog, jobId);
          const cur = await db.get('topics', t.id);
          if (!cur) continue; // excluído durante a geração
          const now = Date.now();
          if (kind === 'lesson') Object.assign(cur, { lesson: out, readAt: null });
          if (kind === 'faq') cur.faq = out;
          if (kind === 'sheet') cur.sheet = out;
          if (kind === 'likely') {
            await db.delMany('questions', (await db.by('questions', 'topicId', t.id)).filter((q) => q.likely).map((q) => q.id));
            await db.putMany('questions', out.map((q) => ({ id: uid(), courseId: t.courseId, topicId: t.id, likely: true, ...q })));
          }
          if (kind === 'micros') {
            await db.delMany('micros', (await db.by('micros', 'topicId', t.id)).map((m) => m.id));
            await db.putMany('micros', out.map((m, i) => ({ id: uid(), courseId: t.courseId, topicId: t.id, order: i, ...m, ...newState(), due: now })));
          }
          if (kind === 'questions') {
            await db.delMany('questions', (await db.by('questions', 'topicId', t.id)).filter((q) => !q.likely).map((q) => q.id));
            await db.putMany('questions', out.map((q) => ({ id: uid(), courseId: t.courseId, topicId: t.id, ...q })));
          }
          delete cur.jobs[kind]; if (cur.jobIds) delete cur.jobIds[kind];
          await db.put('topics', cur);
          await db.put('log', { type: 'gen', ts: now, courseId: t.courseId, topicId: t.id, kind });
        } catch (e) {
          const cur = await db.get('topics', t.id);
          // Servidor fora de alcance (app saiu da tela, sem internet): a tarefa segue lá; volta para a fila e busca depois.
          if (e instanceof ServerDrop) { if (cur) { cur.jobs = { ...(cur.jobs || {}), [kind]: 'queued' }; await db.put('topics', cur); } break; }
          if (cur) { cur.jobs = { ...(cur.jobs || {}), [kind]: { error: e.message, tries: ((t.jobs?.[kind]?.tries) || 0) + 1 } }; await db.put('topics', cur); }
          if (/chave|Limite|conexão/i.test(e.message)) { toast(e.message, 6000); break; }
        }
      }
    } finally {
      this.running = false; this.id = null; this.kind = null;
      lock?.release?.();
      if (['fontes', 'aula', 'hoje', 'mapa', 'guia', ''].includes(view)) route();
    }
  },
};
const genLabel = () => `${KIND_DOING[gen.kind] || 'Gerando'} · ${gen.pct ? Math.round(gen.pct * 100) + '%' : 'começando…'}`;
function paint() {
  document.querySelectorAll(`[data-gen="${gen.id}"]`).forEach((el) => {
    const t = el.querySelector('.gtxt'); if (t) t.textContent = genLabel();
    const b = el.querySelector('.bar i'); if (b) b.style.width = `${Math.round(gen.pct * 100)}%`;
  });
}
// Ao voltar para o app (ou a internet voltar), retoma o que caiu por conexão (até 3 vezes).
async function resume() {
  if (document.visibilityState !== 'visible' || gen.running) return;
  const all = await db.all('topics');
  let again = false;
  for (const t of all) {
    let changed = false;
    for (const k of ALL_KINDS) {
      const j = jobOf(t, k);
      if (j?.error && /conexão/i.test(j.error) && (j.tries || 0) < 3) { t.jobs[k] = 'queued'; changed = true; }
      if (j === 'queued') again = true;
    }
    if (changed) { again = true; await db.put('topics', t); }
  }
  if (again) gen.run();
}
document.addEventListener('visibilitychange', resume);
addEventListener('online', resume);

// ---------- CURSO: criar / editar ----------
async function oldExams() {
  // App antigo (mesmo endereço): lê as provas sem criar o banco se ele não existir.
  return new Promise((res) => {
    const req = indexedDB.open('cfa-study');
    req.onupgradeneeded = () => req.transaction.abort();
    req.onerror = () => res([]);
    req.onsuccess = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains('exams')) { d.close(); return res([]); }
      const q = d.transaction('exams').objectStore('exams').getAll();
      q.onsuccess = () => { d.close(); res(q.result || []); };
      q.onerror = () => { d.close(); res([]); };
    };
  });
}
async function importOld() {
  const exams = await oldExams();
  let n = 0;
  for (const e of exams) {
    if (courses.some((c) => c.name === e.name)) continue;
    const c = { id: uid(), name: e.name, track: trackOf({ name: e.name }), lang: e.lang || 'pt', options: e.format === 'tf' ? 4 : Math.min(5, Math.max(3, +e.options || 4)), secs: +e.secsPerQ || 90, examDate: e.examDate || '', style: e.style || '', createdAt: Date.now() + n };
    await db.put('courses', c);
    await db.putMany('topics', (e.topics || []).map((t, i) => ({ id: uid(), courseId: c.id, title: t.name, order: i })));
    settings.set({ course: c.id });
    n++;
  }
  return n;
}

async function viewCourse(edit) {
  setTab('');
  const c = edit ? course : { name: '', track: '', lang: 'pt', options: 4, secs: 90, examDate: '', style: '' };
  const tracks = [...new Set([...courses.map(trackOf), 'CFA', 'CFP'].filter(Boolean))];
  const old = !edit ? (await oldExams()).filter((e) => !courses.some((x) => x.name === e.name)) : [];
  render(`
    <h1>${edit ? 'Editar curso' : courses.length ? 'Novo curso' : 'Bem-vindo'}</h1>
    ${!edit && !courses.length ? '<p class="lead">Crie um curso (uma prova, um livro, uma matéria) e liste os tópicos. Para cada tópico, o app escreve a <b>aula completa</b>, as <b>micro-aulas</b> para lembrar e as <b>questões</b> dos simulados.</p>' : ''}
    ${old.length ? `<div class="card soft"><b>Seus cursos do app antigo</b><p class="muted">${old.map((e) => esc(e.name)).join(' · ')}</p><button class="btn" data-act="importold">Importar ${old.length} curso(s) e tópicos</button></div>` : ''}
    ${edit ? '' : `<div class="card"><b>Comece por um modelo</b><div class="tpls">${TEMPLATES.map((t) => `<button class="tpl" data-act="tpl" data-k="${t.key}"><span>${esc(t.track)}</span>${esc(t.name.replace(/^CFA /, ''))}</button>`).join('')}</div><p class="muted small">Ou preencha abaixo um curso seu (um livro, uma matéria, outra prova).</p></div>`}
    <div class="card form">
      <div class="grid2">
        <label>Nome do curso<input id="c-name" value="${esc(c.name)}" placeholder="Ex.: CFA Level II, Trivium e Quadrivium"></label>
        <label>Trilha <span class="muted">(agrupa cursos: CFA, CFP…)</span><input id="c-track" list="tracks" value="${esc(trackOf(c))}" placeholder="Ex.: CFA"><datalist id="tracks">${tracks.map((t) => `<option value="${esc(t)}">`).join('')}</datalist></label>
      </div>
      ${edit ? '' : `<label>Tópicos <span class="muted">(um por linha)</span><textarea id="c-topics" rows="7" placeholder="Ex.:\nTime value of money\nBond valuation\nDerivatives basics"></textarea></label>
      <details class="sub"><summary>Não sabe os tópicos? A IA sugere</summary>
        <p class="muted">Pelo nome do curso, ou cole (ou envie) o edital, a ementa ou o sumário de um livro.</p>
        <textarea id="c-syl" rows="4" placeholder="Opcional: cole aqui o edital, a ementa ou o sumário"></textarea>
        <label class="btn ghost file">Enviar PDF ou TXT<input type="file" id="c-file" accept=".pdf,.txt,.md,.pptx" data-change="sylfile" hidden></label>
        <button class="btn" data-act="suggest">Sugerir tópicos</button>
      </details>`}
      <div class="grid2">
        <label>Idioma do conteúdo<select id="c-lang">${LANG_NAMES.map(([v, l]) => `<option value="${v}" ${v === c.lang ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label>Alternativas por questão<select id="c-opts">${[3, 4, 5].map((n) => `<option ${n === +c.options ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>Data da prova <span class="muted">(opcional)</span><input id="c-date" type="date" value="${esc(c.examDate)}"></label>
        <label>Segundos por questão no simulado<input id="c-secs" type="number" min="20" max="600" value="${+c.secs || 90}"></label>
        <label>Objetivos novos por dia<input id="c-new" type="number" min="0" max="50" value="${c.newPerDay ?? 5}"></label>
      </div>
      <label>Observações para a IA <span class="muted">(opcional)</span><textarea id="c-style" rows="2" placeholder="Ex.: banca FGV; foco em cálculos; nível introdutório">${esc(c.style)}</textarea></label>
      ${edit ? `<label>Adicionar tópicos <span class="muted">(um por linha)</span><textarea id="c-more" rows="3"></textarea></label>` : ''}
      <button class="btn primary" data-act="save">${edit ? 'Salvar' : 'Criar curso'}</button>
      ${edit ? '<button class="btn ghost danger" data-act="delcourse">Excluir curso</button>' : ''}
    </div>`, {
    importold: async () => { const n = await importOld(); toast(`${n} curso(s) importado(s).`); go('#/fontes'); },
    tpl: (el) => {
      const t = TEMPLATES.find((x) => x.key === el.dataset.k);
      $('c-name').value = t.name; $('c-track').value = t.track; $('c-topics').value = t.topics.join('\n');
      $('c-lang').value = t.lang; $('c-opts').value = String(t.options); $('c-secs').value = t.secs; $('c-style').value = t.style || '';
      document.querySelectorAll('.tpl').forEach((b) => b.classList.toggle('on', b === el));
      toast(`Modelo ${t.name} carregado: revise e toque em Criar curso.`);
    },
    sylfile: async (el) => {
      const f = el.files[0]; if (!f) return;
      try { const { pages } = await extract(f, () => {}, 40); $('c-syl').value = pages.map((p) => p.text).join('\n\n').slice(0, 40000); toast('Texto carregado.'); } catch (e) { toast('Não consegui ler: ' + e.message, 5000); }
    },
    suggest: async (el) => {
      const name = $('c-name').value.trim();
      if (!name && !$('c-syl').value.trim()) return toast('Escreva o nome do curso ou cole um sumário.');
      el.disabled = true; el.textContent = 'Pensando…';
      try { $('c-topics').value = (await suggestTopics(name, $('c-syl').value.trim(), $('c-lang').value)).join('\n'); toast('Tópicos sugeridos: revise à vontade.'); } catch (e) { toast(e.message, 6000); }
      el.disabled = false; el.textContent = 'Sugerir tópicos';
    },
    save: async () => {
      const name = $('c-name').value.trim();
      if (!name) return toast('Dê um nome ao curso.');
      const fields = { name, track: $('c-track').value.trim().toUpperCase().slice(0, 20), lang: $('c-lang').value, options: +$('c-opts').value, examDate: $('c-date').value, secs: Math.max(20, +$('c-secs').value || 90), newPerDay: Math.max(0, Math.min(50, +$('c-new').value || 0)), style: $('c-style').value.trim() };
      const lines = (edit ? $('c-more') : $('c-topics')).value.split('\n').map((x) => x.replace(/^\s*[-•\d.)]+\s*/, '').trim()).filter(Boolean);
      if (!edit && !lines.length) return toast('Liste pelo menos um tópico (ou peça sugestões à IA).');
      const cur = edit ? { ...course, ...fields } : { id: uid(), createdAt: Date.now(), ...fields };
      await db.put('courses', cur);
      const start = edit ? topics.length : 0;
      await db.putMany('topics', lines.map((title, i) => ({ id: uid(), courseId: cur.id, title, order: start + i })));
      settings.set({ course: cur.id });
      toast(edit ? 'Curso salvo.' : 'Curso criado. Adicione uma fonte (PDF, texto ou só a IA) em cada módulo.');
      go('#/fontes');
    },
    delcourse: async () => {
      if (!confirm(`Excluir "${course.name}" com todas as aulas, micro-aulas, questões e simulados?`)) return;
      for (const st of ['topics', 'micros', 'questions', 'attempts']) await db.delMany(st, (await db.by(st, 'courseId', course.id)).map((x) => x.id));
      await db.del('courses', course.id);
      settings.set({ course: '' });
      go('#/fontes');
    },
  });
}

// ---------- FONTES: o material vira objetivos, cartas e questões (no servidor, se conectado) ----------
function sourceCard(t, nM, nQ) {
  const running = gen.id === t.id;
  const queued = KINDS.some((k) => ['queued', 'running'].includes(jobOf(t, k)));
  const err = KINDS.map((k) => jobOf(t, k)).find((j) => j?.error);
  const done = !running && !queued && nM && nQ;
  const where = serverOn() ? 'gerando no servidor · pode fechar o app' : 'mantenha o app aberto';
  return `<a class="card src" href="#/aula/${esc(t.id)}">
    <div class="row between"><b>${esc(t.title)}${t.sourceName && t.sourceText ? ` — ${esc(t.sourceName)}` : ''}</b>${done ? '<span class="ok">✓</span>' : ''}</div>
    ${running ? `<p class="muted small gen" data-gen="${esc(t.id)}"><span class="gtxt">${genLabel()}</span> · ${where}</p>${bar(gen.pct, 'dark')}`
    : queued ? `<p class="muted small">Na fila · ${where}</p>`
    : `<p class="muted small">${nM || nQ ? `${nM} objetivo${nM === 1 ? '' : 's'} · ${nQ} quest${nQ === 1 ? 'ão' : 'ões'}${t.lesson ? ' · aula completa' : ''}` : 'Vazio · toque para gerar'}${t.sourceText ? '' : (nM || nQ ? ' · sem material: conteúdo escrito pela IA' : '')}</p>`}
    ${err ? `<p class="st bad small">${esc(err.error)}</p>` : ''}
  </a>`;
}
async function viewFontes() {
  setTab('fontes');
  const [ms, qs] = await Promise.all([db.by('micros', 'courseId', course.id), db.by('questions', 'courseId', course.id)]);
  const count = (arr, id) => arr.filter((x) => x.topicId === id).length;
  const missing = topics.filter((t) => !KINDS.some((k) => jobOf(t, k)) && !count(ms, t.id) && !count(qs, t.id));
  render(`
    <h1>Fontes</h1>
    ${!canGen() ? '<div class="card warn">Para gerar, conecte o servidor ou coloque sua chave da API nos <a href="#/ajustes">ajustes</a>.</div>' : ''}
    <div class="card"><b>Adicionar</b>
      <div class="addrow"><a class="addb" href="#/fonte/pdf"><span>📄</span>PDF</a><a class="addb" href="#/fonte/texto"><span>📋</span>Texto</a><a class="addb" href="#/fonte/ia"><span>✦</span>IA</a></div>
    </div>
    ${missing.length > 1 ? `<button class="btn wide ghost" data-act="bulk">Gerar com IA os ${missing.length} módulos vazios</button>` : ''}
    ${topics.map((t) => sourceCard(t, count(ms, t.id), count(qs, t.id))).join('')}
    <a class="card guidecard" href="#/guia"><b>Guia de estudos do curso</b><p class="muted small">Todos os resumos de 1 página juntos, para revisar ou imprimir.</p></a>
    <p class="center"><a class="link" href="#/notas">Minhas anotações</a> · <a class="link" href="#/curso">Editar curso</a> · <a class="link" href="#/ajustes">Ajustes</a></p>`, {
    bulk: () => gen.add(missing.map((t) => t.id), ['micros', 'questions', 'lesson']),
  });
}

async function viewFonteNova(kind) {
  setTab('fontes');
  if (!['pdf', 'texto', 'ia'].includes(kind)) return go('#/fontes');
  let fileText = '', fileName = '';
  const title = { pdf: 'Adicionar PDF', texto: 'Adicionar texto', ia: 'Gerar com IA' }[kind];
  render(`<button class="back" data-act="back">‹ Fontes</button>
    <h1>${title}</h1>
    <div class="card form">
      <label>Módulo<select id="f-mod" data-change="fmod">${topics.map((t) => `<option value="${esc(t.id)}">${esc(t.title)}</option>`).join('')}<option value="__new" ${topics.length ? '' : 'selected'}>＋ Novo módulo…</option></select></label>
      <label id="f-newl" ${topics.length ? 'hidden' : ''}>Nome do novo módulo<input id="f-new" placeholder="Ex.: Fixed Income — Readings 30-33"></label>
      ${kind === 'pdf' ? '<label class="btn wide file">Escolher arquivo (PDF, PPTX ou TXT)<input type="file" id="f-file" accept=".pdf,.pptx,.txt,.md" data-change="ffile" hidden></label><p class="muted small" id="f-st"></p>' : ''}
      ${kind === 'texto' ? '<label>Nome da fonte<input id="f-name" placeholder="Ex.: Apostila, capítulo 3"></label><label>Texto<textarea id="f-text" rows="8" placeholder="Cole aqui o texto"></textarea></label>' : ''}
      ${kind === 'ia' ? '<p class="muted small">Sem material: a IA escreve os objetivos, as questões e a aula pelo conhecimento consagrado do assunto.</p>' : ''}
      <p class="muted small">Vai gerar objetivos (micro-aulas), questões e a aula completa do módulo${serverOn() ? ', no servidor: pode fechar o app.' : '. Mantenha o app aberto até terminar.'}</p>
      <button class="btn primary wide" data-act="fgo">Gerar</button>
    </div>`, {
    back: () => go('#/fontes'),
    fmod: (el) => { $('f-newl').hidden = el.value !== '__new'; },
    ffile: async (el) => {
      const f = el.files[0]; if (!f) return;
      $('f-st').textContent = 'Lendo…';
      try {
        const { pages } = await extract(f, (p) => { $('f-st').textContent = `Lendo… ${Math.round(p * 100)}%`; });
        fileText = pages.map((p) => p.text).join('\n\n').slice(0, 60000); fileName = f.name.replace(/\.[^.]+$/, '');
        $('f-st').textContent = `${f.name}: ${fileText.split(/\s+/).length} palavras.`;
      } catch (e) { $('f-st').textContent = 'Não consegui ler: ' + e.message; }
    },
    fgo: async () => {
      let text = '', name = '';
      if (kind === 'pdf') { if (!fileText) return toast('Escolha o arquivo primeiro.'); text = fileText; name = fileName; }
      if (kind === 'texto') { text = $('f-text').value.trim(); name = $('f-name').value.trim() || 'texto colado'; if (text.split(/\s+/).length < 30) return toast('Cole um texto maior (pelo menos algumas frases).'); }
      let id = $('f-mod').value;
      if (id === '__new') {
        const nm = $('f-new').value.trim() || name;
        if (!nm) return toast('Dê um nome ao módulo.');
        id = uid();
        await db.put('topics', { id, courseId: course.id, title: nm, order: topics.length });
      } else {
        const has = (await db.by('micros', 'topicId', id)).length + (await db.by('questions', 'topicId', id)).length;
        if (has && !confirm('Este módulo já tem objetivos e questões. Gerar de novo substitui os atuais (e o histórico de revisão deles). Continuar?')) return;
      }
      const t = await db.get('topics', id);
      Object.assign(t, kind === 'ia' ? { sourceText: '', sourceName: '' } : { sourceText: text, sourceName: name });
      await db.put('topics', t);
      await gen.add([id], ['micros', 'questions', 'lesson']);
      go('#/fontes');
    },
  });
}

// Página do tópico: o que já existe, gerar cada parte separadamente, material e anotações.
async function viewAula(id) {
  setTab('mapa');
  const t = await db.get('topics', id);
  if (!t) return go('#/mapa');
  const [ms, qs] = await Promise.all([db.by('micros', 'topicId', id), db.by('questions', 'topicId', id)]);
  const i = topics.findIndex((x) => x.id === id);
  const now = Date.now();
  const due = ms.filter((m) => m.due <= now).length;
  const row = (k, has, info, open) => {
    const j = jobOf(t, k);
    const running = gen.id === id && gen.kind === k;
    return `<div class="part">
      <div class="ptxt"><b>${KIND_LABEL[k]}</b><span class="muted small">${running ? '' : j === 'queued' ? 'na fila…' : j?.error ? '' : info}</span>
        ${running ? `<span class="gen" data-gen="${esc(id)}"><span class="gtxt">${genLabel()}</span>${bar(gen.pct)}</span>` : ''}
        ${j?.error ? `<span class="st bad">${esc(j.error)}</span>` : ''}</div>
      <div class="pact">${has ? open : ''}${running || j === 'queued' ? '' : `<button class="btn small ${has ? 'ghost' : 'primary'}" data-act="gen" data-k="${k}">${has ? 'Gerar de novo' : j?.error ? 'Tentar de novo' : 'Gerar'}</button>`}</div>
    </div>`;
  };
  render(`
    <button class="back" data-act="back">‹ Voltar</button>
    <p class="kicker">Módulo ${i + 1} de ${topics.length}</p>
    <h1>${esc(t.title)}</h1>
    <div class="card parts">
      ${row('lesson', !!t.lesson, t.lesson ? `${minutes(t.lesson)} min de leitura${t.readAt ? ' · ✓ lida' : ''}` : 'texto longo explicando o assunto', `<a class="btn small primary" href="#/ler/${esc(id)}">Ler</a>`)}
      ${row('micros', ms.length, ms.length ? `${ms.length} ideias para lembrar${due ? ` · ${due} para hoje` : ''}` : 'resumos curtos para revisar', `<a class="btn small primary" href="#/micro/${esc(id)}">Revisar</a>`)}
      ${row('questions', qs.length, qs.length ? `${qs.length} questões para os simulados` : 'questões no estilo da prova', `<a class="btn small" href="#/simulados">Simulado</a>`)}
      ${KINDS.some((k) => !jobOf(t, k) && !(k === 'lesson' ? t.lesson : k === 'micros' ? ms.length : qs.length)) ? '<button class="btn wide" data-act="genmissing">Gerar o que falta</button>' : ''}
    </div>
    <h2>Revisão rápida</h2>
    <div class="card parts">
      ${row('faq', !!t.faq?.length, t.faq?.length ? `${t.faq.length} dúvidas respondidas` : 'o que mais confunde e a prova explora', `<a class="btn small primary" href="#/duvidas/${esc(id)}">Ver</a>`)}
      ${row('sheet', !!t.sheet, t.sheet ? 'pronto para revisar ou imprimir' : 'o módulo inteiro numa página', `<a class="btn small primary" href="#/resumo/${esc(id)}">Abrir</a>`)}
      ${row('likely', qs.some((q) => q.likely), qs.some((q) => q.likely) ? `${qs.filter((q) => q.likely).length} questões, entram nos simulados` : 'o que tem mais chance de cair', `<a class="btn small" href="#/simulados">Simulado</a>`)}
    </div>
    <div class="row"><a class="btn hl" href="#/tutor/${esc(id)}">Tutor${t.tutor?.turns?.length && !t.tutor.done ? ' (continuar)' : ''}</a>${ms.length ? `<a class="btn" href="#/micro/${esc(id)}">Revisar os ${ms.length} objetivos</a>` : ''}${qs.length >= 3 ? '<button class="btn" data-act="challenge">Desafio do módulo</button>' : ''}</div>
    <div class="card form">
      <label>Peso na prova (%)<input id="t-w" type="number" inputmode="decimal" min="0" max="100" step="0.5" value="${weightOf(t)}" data-input="weight"></label>
      <p class="muted small">Usado na prontidão e em "onde você mais perde pontos".${trackOf(course) === 'CFA' && !(+t.weight > 0) ? ' Valor inicial: ponto médio da faixa oficial do CFA.' : ''}</p>
    </div>
    <div class="card form">
      <b>Minhas anotações</b>
      <textarea id="t-notes" rows="5" data-input="notes" placeholder="Escreva o que quiser lembrar deste tópico. Salva sozinho.">${esc(t.notes || '')}</textarea>
      <p class="muted small" id="notes-st">${t.notesAt ? `Salvo em ${new Date(t.notesAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : ''}</p>
    </div>
    <details class="card sub" ${t.sourceText ? '' : ''}><summary>Material de apoio ${t.sourceName ? `· ${esc(t.sourceName)}` : '(opcional)'}</summary>
      <p class="muted small">Com material, o conteúdo segue o seu texto. Sem material, a IA usa o conhecimento consagrado do assunto.</p>
      <textarea id="t-src" rows="5" placeholder="Cole aqui um trecho da apostila ou do livro">${esc(t.sourceText || '')}</textarea>
      <div class="row"><button class="btn small" data-act="savesrc">Salvar texto</button><label class="btn small ghost file">Enviar PDF, PPTX ou TXT<input type="file" accept=".pdf,.pptx,.txt,.md" data-change="srcfile" hidden></label></div>
      <p class="muted small" id="src-st"></p>
    </details>
    <button class="btn ghost danger small" data-act="deltopic">Excluir tópico</button>`, {
    back: () => history.length > 1 ? history.back() : go('#/mapa'),
    weight: (el) => {
      clearTimeout(notesT);
      notesT = setTimeout(async () => { const cur = await db.get('topics', id); if (!cur) return; const w = +String(el.value).replace(',', '.'); cur.weight = w > 0 ? w : undefined; await db.put('topics', cur); }, 500);
    },
    challenge: () => startChallenge(id),
    gen: async (el) => {
      const k = el.dataset.k;
      const has = { lesson: t.lesson, micros: ms.length, questions: qs.filter((q) => !q.likely).length, faq: t.faq?.length, sheet: t.sheet, likely: qs.some((q) => q.likely) }[k];
      if (has && !confirm(k === 'micros' ? 'Gerar de novo substitui os objetivos deste módulo (e o histórico de revisão deles). Continuar?' : `Gerar de novo substitui: ${KIND_LABEL[k].toLowerCase()} deste módulo. Continuar?`)) return;
      await saveSrc(); gen.add([id], [k]);
    },
    genmissing: async () => { await saveSrc(); gen.add([id], KINDS.filter((k) => !(k === 'lesson' ? t.lesson : k === 'micros' ? ms.length : qs.length))); },
    savesrc: async () => { await saveSrc(); toast('Material salvo.'); },
    notes: (el) => {
      clearTimeout(notesT);
      notesT = setTimeout(async () => { const cur = await db.get('topics', id); if (!cur) return; cur.notes = el.value; cur.notesAt = Date.now(); await db.put('topics', cur); const st = $('notes-st'); if (st) st.textContent = 'Salvo agora'; }, 600);
    },
    srcfile: async (el) => {
      const f = el.files[0]; if (!f) return;
      $('src-st').textContent = 'Lendo…';
      try {
        const { pages } = await extract(f, (p) => { $('src-st').textContent = `Lendo… ${Math.round(p * 100)}%`; });
        const cur = await db.get('topics', id);
        cur.sourceText = pages.map((p) => p.text).join('\n\n').slice(0, 60000); cur.sourceName = f.name;
        await db.put('topics', cur);
        $('t-src').value = cur.sourceText;
        $('src-st').textContent = `${f.name}: ${cur.sourceText.split(/\s+/).length} palavras.`;
      } catch (e) { $('src-st').textContent = 'Não consegui ler: ' + e.message; }
    },
    deltopic: async () => {
      if (!confirm(`Excluir o tópico "${t.title}" com a aula, as micro-aulas, as questões e as anotações?`)) return;
      await db.delMany('micros', ms.map((m) => m.id));
      await db.delMany('questions', qs.map((q) => q.id));
      await db.del('topics', id);
      go('#/fontes');
    },
  });
  async function saveSrc() {
    const el = $('t-src'); if (!el) return;
    const cur = await db.get('topics', id);
    if (cur && el.value.trim() !== (cur.sourceText || '')) { cur.sourceText = el.value.trim(); cur.sourceName = cur.sourceName || 'texto colado'; await db.put('topics', cur); }
  }
}
let notesT = 0;

// Leitura da aula completa.
async function viewLer(id) {
  setTab('mapa');
  const t = await db.get('topics', id);
  if (!t?.lesson) return go('#/aula/' + id);
  const ms = await db.by('micros', 'topicId', id);
  const i = topics.findIndex((x) => x.id === id);
  const prev = topics[i - 1], next = topics[i + 1];
  render(`<button class="back" data-act="back">‹ ${esc(t.title)}</button>
    <article class="lesson">
      <p class="kicker">Tópico ${i + 1} de ${topics.length} · ${minutes(t.lesson)} min de leitura</p>
      <h1>${esc(t.title)}</h1>
      ${lessonHtml(t.lesson)}
    </article>
    <div class="card done">
      ${t.readAt ? `<p>✓ Lida em ${new Date(t.readAt).toLocaleDateString('pt-BR')}.</p>` : '<button class="btn primary wide" data-act="read">Terminei de ler</button>'}
      ${ms.length ? `<a class="btn wide" href="#/micro/${esc(id)}">Revisar as ${ms.length} micro-aulas deste tópico</a>` : ''}
      <a class="btn wide ghost" href="#/aula/${esc(id)}">Minhas anotações</a>
      <div class="row between">${prev ? `<a class="link" href="#/ler/${esc(prev.id)}">‹ ${esc(prev.title)}</a>` : '<span></span>'}${next ? `<a class="link" href="#/ler/${esc(next.id)}">${esc(next.title)} ›</a>` : ''}</div>
    </div>`, {
    back: () => go('#/aula/' + id),
    toc: (el) => document.getElementById(el.dataset.id)?.scrollIntoView({ behavior: 'smooth' }),
    read: async () => { t.readAt = Date.now(); await db.put('topics', t); await db.put('log', { type: 'read', ts: Date.now(), courseId: t.courseId, topicId: id, min: minutes(t.lesson) }); toast('Aula marcada como lida.'); viewLer(id); },
  });
}

// Todas as anotações do curso.
async function viewNotas() {
  setTab('fontes');
  const withNotes = topics.filter((t) => t.notes?.trim());
  render(`<button class="back" data-act="back">‹ ${esc(course.name)}</button>
    <h1>Minhas anotações</h1>
    ${withNotes.length ? withNotes.map((t) => `<a class="card note" href="#/aula/${esc(t.id)}"><b>${esc(t.title)}</b><p>${esc(t.notes).replace(/\n/g, '<br>')}</p></a>`).join('') : '<p class="muted">Nenhuma anotação ainda. Abra um tópico e escreva em "Minhas anotações".</p>'}`, {
    back: () => go('#/fontes'),
  });
}

// ---------- OBJETIVOS DE UM MÓDULO ----------
async function viewMicro(topicId) {
  if (!topicId) return go('#/hoje');
  setTab('mapa');
  const ms = (await db.by('micros', 'topicId', topicId)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const t = topics.find((x) => x.id === topicId);
  const now = Date.now();
  render(`
    <button class="back" data-act="back">‹ Voltar</button>
    <p class="kicker">Objetivos</p>
    <h1>${esc(t?.title || '')}</h1>
    ${ms.length ? `<button class="btn primary wide" data-act="start">Testar minha memória (${ms.length})</button>` : '<p class="muted">Sem objetivos ainda.</p>'}
    <div class="micros">${ms.map((m) => `<div class="card micro"><div class="row between"><b>${esc(m.title)}</b><span class="tile t-${tileOf(m, now)}"></span></div><ul>${(m.points || []).map((p) => `<li>${inline(p)}</li>`).join('')}</ul>${m.source ? `<span class="srcchip">fonte: ${esc(m.source)}</span>` : ''}${datedChip(m)}${reportBox('m', m)}</div>`).join('')}</div>`, {
    back: () => history.length > 1 ? history.back() : go('#/mapa'),
    start: () => review(shuffle(ms)),
  });
}

// Sessão de revisão: mostra a pergunta; o aluno tenta lembrar; revela a micro-aula e dá a nota.
async function gameSnapshot() {
  const [log, ms] = await Promise.all([db.all('log'), db.all('micros')]);
  const now = Date.now();
  const modules = topics.map((t) => { const mm = ms.filter((m) => m.topicId === t.id); return { full: mm.length > 0 && mm.every((m) => tileOf(m, now) === 'd') }; });
  return { log, achievements: achievements({ log, micros: ms, modules }) };
}
function review(deck) {
  setTab('mapa');
  let shown = false, done = 0, t0 = Date.now(), combo = 0, maxCombo = 0, remembered = 0;
  const ups = [];
  const before = gameSnapshot();
  const tName = Object.fromEntries(topics.map((t) => [t.id, t.title]));
  const tIdx = Object.fromEntries(topics.map((t, i) => [t.id, i]));
  const finish = async () => {
    const [b, a] = await Promise.all([before, gameSnapshot()]);
    const had = new Set(b.achievements.filter((x) => x.ok).map((x) => x.id));
    const fresh = a.achievements.filter((x) => x.ok && !had.has(x.id));
    const day = daily(a.log);
    render(`<div class="card hero end">
        ${ring(day.today / GOAL, 96, 10, day.done ? '✓' : String(day.today))}
        <p><b>${done} revisão(ões)</b> · lembrou de ${remembered}${maxCombo >= 3 ? ` · melhor combo ${maxCombo}` : ''}</p>
        <p class="muted small">${day.done ? 'Meta do dia cumprida.' : `Faltam ${GOAL - day.today} para a meta do dia.`}${day.streak ? ` 🔥 ${day.streak} dia(s) seguido(s).` : ''}</p>
        ${ups.length ? `<p class="small">${ups.length} carta(s) subiram de nível: ${['ouro', 'prata', 'bronze'].filter((k) => ups.includes(k)).map((k) => `${ups.filter((u) => u === k).length} × ${k}`).join(' · ')}</p>` : ''}
      </div>
      ${fresh.map((x) => `<div class="card badge new"><span class="medal">🏅</span><div><b>Conquista: ${esc(x.name)}</b><p class="muted small">${esc(x.how)}</p></div></div>`).join('')}
      <button class="btn primary wide" data-act="tomapa">Ver o mapa</button>
      <button class="btn wide ghost" data-act="tohoje">Voltar ao início</button>`, { tomapa: () => go('#/mapa'), tohoje: () => go('#/hoje') });
  };
  const draw = () => {
    const m = deck[0];
    if (!m) { finish(); return; }
    render(`
      <div class="row between"><button class="back" data-act="quit">‹ Sair</button>${combo >= 3 ? `<span class="combo">combo ${combo}</span>` : ''}<span class="muted small">${deck.length} restante(s)</span></div>
      <div class="card flash playcard" style="--mc:${colorOf(tIdx[m.topicId] ?? 0)}">
        <p class="kicker">${esc(tName[m.topicId] || '')}</p>
        <p class="q">${inline(m.question)}</p>
        ${shown ? `<div class="ans"><p><b>${inline(m.answer)}</b></p><div class="mini"><span class="tag">Micro-aula · ${esc(m.title)}</span><ul>${(m.points || []).map((p) => `<li>${inline(p)}</li>`).join('')}</ul></div>${datedChip(m)}</div>${explainBox('m', m)}${reportBox('m', m)}`
        : '<p class="muted">Tente lembrar a resposta antes de ver.</p>'}
      </div>
      ${shown ? `<div class="grades">
        <button class="g g1" data-act="grade" data-g="1">Não lembrei</button>
        <button class="g g2" data-act="grade" data-g="2">Com esforço</button>
        <button class="g g3" data-act="grade" data-g="3">Lembrei</button>
      </div>` : '<button class="btn primary wide" data-act="show">Mostrar resposta</button>'}`, {
      quit: () => go('#/mapa'),
      show: () => { shown = true; draw(); },
      grade: async (el) => {
        const now = Date.now();
        const g = +el.dataset.g;
        const upd = schedule(m, g, now);
        await db.put('micros', upd);
        if (tierUp(m, upd)) ups.push(tier(upd));
        combo = g === 3 ? combo + 1 : 0; maxCombo = Math.max(maxCombo, combo);
        if (g >= 2) remembered++;
        await db.put('log', { type: 'micro', ts: now, courseId: m.courseId, topicId: m.topicId, grade: +el.dataset.g, ms: now - t0 });
        deck.shift();
        if (upd.due - now < 20 * 60000) deck.push(upd); // não lembrou: volta nesta sessão
        done++; shown = false; t0 = Date.now();
        draw();
      },
    });
  };
  draw();
}

// ---------- Pesos da prova e estimativas ----------
// CFA: ponto médio das faixas oficiais de peso por nível. Outros cursos: pesos iguais (editáveis no módulo).
const CFA_W = {
  1: [['ethic', 17.5], ['quant', 7.5], ['econ', 7.5], ['financial statement', 12.5], ['corporate', 7.5], ['equity', 12.5], ['fixed income', 12.5], ['derivative', 6.5], ['alternative', 8.5], ['portfolio', 10]],
  2: [['ethic', 12.5], ['quant', 7.5], ['econ', 7.5], ['financial statement', 12.5], ['corporate', 7.5], ['equity', 12.5], ['fixed income', 12.5], ['derivative', 7.5], ['alternative', 7.5], ['portfolio', 12.5]],
  3: [['ethic', 12.5], ['asset allocation', 17.5], ['portfolio construction', 17.5], ['performance', 7.5], ['derivative', 12.5], ['pathway', 32.5]],
};
function weightOf(t) {
  if (+t.weight > 0) return +t.weight;
  if (trackOf(course) === 'CFA') {
    const lvl = /\bIII\b|\b3\b/.test(course.name) ? 3 : /\bII\b|\b2\b/.test(course.name) ? 2 : 1;
    const hit = CFA_W[lvl].find(([k]) => t.title.toLowerCase().includes(k));
    if (hit) return hit[1];
  }
  return Math.round(1000 / Math.max(1, topics.length)) / 10;
}
const fmtW = (w) => String(Math.round(w * 10) / 10).replace('.', ',');

// Tudo o que a tela Hoje e o Mapa precisam: acerto por módulo (simulados + sessões), memória e prontidão.
async function courseStats(now = Date.now()) {
  const [ms, qs, at, log] = await Promise.all([db.by('micros', 'courseId', course.id), db.by('questions', 'courseId', course.id), db.by('attempts', 'courseId', course.id), db.all('log')]);
  const qlog = log.filter((l) => l.type === 'q' && l.courseId === course.id);
  const pass = course.pass || 0.7;
  const mods = topics.map((t, i) => {
    const mm = ms.filter((m) => m.topicId === t.id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const seen = mm.filter((m) => m.state !== 'new');
    const mem = seen.length ? seen.reduce((a, m) => a + retrievability(m, now), 0) / seen.length : null;
    let r = 0, n = 0;
    for (const a of at) { const b = a.byTopic?.[t.id]; if (b) { r += b.r; n += b.n; } }
    for (const l of qlog) if (l.topicId === t.id) { n++; if (l.ok) r++; }
    // Acerto estimado: as respostas puxam a estimativa; sem respostas, vale uma estimativa pela memória.
    const prior = mem != null ? 0.35 + 0.45 * mem : 0.4;
    const acc = (r + 4 * prior) / (n + 4);
    return { t, i, w: weightOf(t), mm, seen, mem, r, n, acc, raw: n ? r / n : null, nq: qs.filter((q) => q.topicId === t.id).length };
  });
  const W = mods.reduce((a, x) => a + x.w, 0) || 1;
  const score = mods.reduce((a, x) => a + x.w * x.acc, 0) / W;
  const N = mods.reduce((a, x) => a + x.n, 0);
  const sd = Math.sqrt(score * (1 - score) / Math.max(N, 1)) + 0.03;
  const chance = N >= 10 ? 1 / (1 + Math.exp(-1.702 * (score - pass) / sd)) : null;
  return { ms, qs, at, log, qlog, mods, score, chance, N, pass };
}

// Sessão do dia: revisões vencidas + objetivos novos + questões misturadas dos módulos que mais tiram pontos.
function buildPlan(st, now = Date.now()) {
  const prio = Object.fromEntries(st.mods.map((x) => [x.t.id, x.w * (1 - x.acc)]));
  const due = st.ms.filter((m) => m.state !== 'new' && m.due <= now).sort((a, b) => a.due - b.due).slice(0, 40);
  const newToday = st.log.filter((l) => l.type === 'new' && l.courseId === course.id && dayKey(l.ts) === dayKey(now)).length;
  const fresh = st.ms.filter((m) => m.state === 'new').sort((a, b) => (prio[b.topicId] - prio[a.topicId]) || ((a.order ?? 0) - (b.order ?? 0))).slice(0, Math.max(0, (course.newPerDay ?? 5) - newToday));
  const recentOk = new Set(st.qlog.filter((l) => l.ok && now - l.ts < 7 * DAY).map((l) => l.qid));
  const everWrong = new Set(st.qlog.filter((l) => !l.ok).map((l) => l.qid));
  for (const a of st.at) for (const it of a.items || []) { if (it.pick === it.q.correct) { if (now - a.ts < 7 * DAY) recentOk.add(it.q.id); } else everWrong.add(it.q.id); }
  const qN = course.qPerSession ?? 6;
  const perMod = {};
  const qs = st.qs.filter((q) => !recentOk.has(q.id)).map((q) => ({ q, s: (prio[q.topicId] || 0.01) * (0.5 + Math.random()) * (everWrong.has(q.id) ? 1.5 : 1) })).sort((a, b) => b.s - a.s)
    .filter(({ q }) => { perMod[q.topicId] = (perMod[q.topicId] || 0) + 1; return perMod[q.topicId] <= Math.ceil(qN / 2); }).slice(0, qN).map(({ q }) => q);
  // Mistura: um objetivo novo a cada 3 revisões; questões espalhadas pela sessão.
  const base = [];
  const R = due.map((m) => ({ k: 'r', id: m.id })), Nw = fresh.map((m) => ({ k: 'n', id: m.id }));
  while (R.length || Nw.length) { base.push(...R.splice(0, 3)); if (Nw.length) base.push(Nw.shift()); }
  const items = [...base];
  const step = Math.max(1, Math.floor((base.length + 1) / (qs.length + 1)));
  qs.forEach((q, k) => items.splice(Math.min(items.length, (k + 1) * step + k), 0, { k: 'q', id: q.id }));
  return { items, reviews: due.length, news: fresh.length, qs: qs.length, min: Math.max(1, Math.round(due.length * 0.4 + fresh.length * 1.5 + qs.length * 1.5)) };
}

// Sessão pausada fica guardada neste aparelho.
const SESS = 'estudos2-sessao';
let sess = null;
function savedSession() {
  if (!sess) { try { sess = JSON.parse(localStorage.getItem(SESS) || 'null'); } catch { sess = null; } }
  return sess && sess.courseId === course?.id && sess.i < sess.items.length ? sess : null;
}
function saveSession() { try { if (sess) localStorage.setItem(SESS, JSON.stringify(sess)); else localStorage.removeItem(SESS); } catch { /* sem armazenamento */ } }
async function startSession(items) {
  const snap = await gameSnapshot();
  sess = { courseId: course.id, items, i: 0, had: snap.achievements.filter((a) => a.ok).map((a) => a.id), st: { rev: 0, rem: 0, qn: 0, qok: 0, over: 0, news: 0, combo: 0, maxCombo: 0, ups: [] } };
  saveSession();
  go('#/sessao');
}

// ---------- HOJE ----------
async function viewHoje() {
  setTab('hoje');
  const now = Date.now();
  const st = await courseStats(now);
  const day = daily(st.log, now);
  const plan = buildPlan(st, now);
  const saved = savedSession();
  const d = new Date(now);
  const wd = d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
  const mo = d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
  const dte = course.examDate ? Math.ceil((new Date(course.examDate + 'T12:00:00') - now) / DAY) : null;
  const h = d.getHours();
  const loss = st.mods.filter((x) => x.n > 0).sort((a, b) => b.w * (1 - b.acc) - a.w * (1 - a.acc)).slice(0, 3);
  const ach = (await gameSnapshot()).achievements;
  const hasContent = st.ms.length || st.qs.length;
  const doneToday = st.log.some((l) => l.type === 'session' && l.courseId === course.id && dayKey(l.ts) === dayKey(now));
  const onlyExtra = doneToday && !plan.reviews && !plan.news;
  render(`
    <div class="dateline"><p>${wd[0].toUpperCase() + wd.slice(1)}, ${d.getDate()} ${mo} · <span class="inpickw">${courseSelect('inpick')}</span>${dte != null ? ` · ${dte > 0 ? `prova em ${dte} dia${dte > 1 ? 's' : ''}` : dte === 0 ? 'prova hoje' : 'prova já passou'}` : ''}</p><a class="gear" href="#/ajustes" aria-label="Ajustes">${GEAR}</a></div>
    <h1>${h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'}</h1>
    <div class="card readiness">
      ${ring(st.chance ?? 0, 52, 6, st.chance != null ? Math.round(st.chance * 100) + '%' : '–')}
      <div><b>Prontidão</b><p class="muted">${st.chance != null ? `chance estimada de aprovação hoje, calibrada pelos simulados (${st.N} respostas)` : `responda ${10 - st.N} questão(ões), na sessão ou num simulado, para calibrar a chance de aprovação`}</p></div>
    </div>
    <div class="card sess">
      <div class="row between"><b>Sessão de hoje</b>${plan.items.length && !saved && !onlyExtra ? `<span class="muted">~${plan.min} min</span>` : ''}</div>
      ${saved ? `<p class="muted">Sessão pausada: faltam ${saved.items.length - saved.i} itens.</p><button class="btn hl wide" data-act="resume">Continuar</button>${plan.items.length ? '<button class="btn ghost wide small" data-act="fresh">Montar outra sessão</button>' : ''}`
      : onlyExtra ? `<p class="muted">Sessão de hoje feita ✓ Volte amanhã para as próximas revisões.</p>${plan.qs ? `<button class="btn ghost wide" data-act="start">Mais uma rodada (${plan.qs} questões)</button>` : ''}`
      : plan.items.length ? `<p class="muted">${plan.reviews} revis${plan.reviews === 1 ? 'ão' : 'ões'} · ${plan.news} objetivo${plan.news === 1 ? '' : 's'} novo${plan.news === 1 ? '' : 's'} · ${plan.qs} quest${plan.qs === 1 ? 'ão' : 'ões'} mista${plan.qs === 1 ? '' : 's'}</p><button class="btn hl wide" data-act="start">Começar</button>`
      : hasContent ? '<p class="muted">Tudo em dia ✓ Volte amanhã, ou faça um simulado.</p><a class="btn wide ghost" href="#/simulados">Fazer um simulado</a>'
      : '<p class="muted">Ainda não há objetivos nem questões. Adicione uma fonte (PDF, texto ou só a IA) para começar.</p><a class="btn hl wide" href="#/fontes">Adicionar fonte</a>'}
    </div>
    ${loss.length ? `<div class="card loss"><b>Onde você mais perde pontos</b>${loss.map((x) => `<a class="lrow" href="#/aula/${esc(x.t.id)}"><div class="row between"><span>${esc(x.t.title)}</span><span>${pct(x.raw)}</span></div>${bar(x.raw, x.raw < 0.6 ? 'coral' : 'dark')}</a>`).join('')}</div>` : ''}
    <p class="muted small center foot">Meta do dia ${day.today}/${GOAL} · 🔥 ${day.streak} dia${day.streak === 1 ? '' : 's'} · 🏅 <a class="link" href="#/progresso">${ach.filter((a) => a.ok).length}/${ach.length} conquistas</a></p>`, {
    start: () => startSession(plan.items),
    resume: () => go('#/sessao'),
    fresh: () => { sess = null; saveSession(); startSession(plan.items); },
  });
}

// ---------- SESSÃO: revisões, objetivos novos e questões numa fila só ----------
const KLABEL = { r: 'Revisão', n: 'Objetivo novo', q: 'Questão' };
async function viewSessao() {
  const s = savedSession();
  if (!s) return go('#/hoje');
  setTab('');
  const tName = Object.fromEntries(topics.map((t) => [t.id, t.title]));
  const tSrc = Object.fromEntries(topics.map((t) => [t.id, t.sourceName]));
  const tIdx = Object.fromEntries(topics.map((t, i) => [t.id, i]));
  const srcChip = (x) => `<span class="srcchip">fonte: ${esc(x.source || tSrc[x.topicId] || 'conhecimento geral (IA)')}</span>${datedChip(x)}`;
  let ui = {};
  const next = () => { s.i++; ui = {}; saveSession(); draw(); };
  async function draw() {
    if (s.i >= s.items.length) return finish();
    const it = s.items[s.i];
    const x = await db.get(it.k === 'q' ? 'questions' : 'micros', it.id);
    if (!x) return next(); // apagado em outro aparelho
    const head = `<div class="row between sesshead"><span class="muted">${KLABEL[it.k]} ${s.i + 1} de ${s.items.length}</span><span class="muted">${esc(tName[x.topicId] || '')}</span></div>${bar((s.i + 1) / s.items.length, 'thin dark')}`;
    const foot = `<div class="sessbar"><b>Sessão</b><span>${s.items.length} itens</span><button class="link" data-act="pause">pausar</button></div>`;
    const H0 = { pause: () => { saveSession(); go('#/hoje'); } };
    if (it.k === 'q') {
      if (!it.perm) { it.perm = shuffle(x.options.map((_, j) => j)); saveSession(); }
      const ok = ui.done && ui.pick === x.correct;
      render(`${head}
        <p class="stem big2">${inline(x.stem)}</p>
        ${ui.done ? '' : `<p class="muted">Antes de responder: quão seguro você está?</p>
        <div class="conf">${['Chute', 'Acho que sei', 'Certeza'].map((c, k) => `<button class="${ui.conf === k ? 'on' : ''}" data-act="conf" data-c="${k}">${c}</button>`).join('')}</div>`}
        ${it.perm.map((j, k) => `<button class="opt ${ui.done ? (j === x.correct ? 'right' : j === ui.pick ? 'wrong' : '') : ui.pick === j ? 'sel' : ''}" data-act="pick" data-j="${j}" ${ui.done ? 'disabled' : ''}><b>${LETTERS[k]}</b><span>${inline(x.options[j])}</span></button>`).join('')}
        ${srcChip(x)}
        ${ui.done ? `<div class="card fb ${ok ? 'okb' : 'badb'}"><b>${ok ? 'Certo' : 'Errado'}${!ok && ui.conf === 2 ? ' · você tinha certeza' : ''}</b>${!ok && ui.conf === 2 ? '<p class="small">Erro com certeza é o mais perigoso na prova: vale anotar este ponto.</p>' : ''}<div class="expl">${inline(x.explanation)}</div></div>
          ${explainBox('q', x, ok ? null : ui.pick)}${reportBox('q', x)}
          <button class="btn primary wide" data-act="next">Continuar</button>`
        : `<button class="btn primary wide" data-act="confirm" ${ui.pick == null ? 'disabled' : ''}>Confirmar</button>`}
        ${foot}`, {
        ...H0,
        conf: (el) => { ui.conf = +el.dataset.c; draw(); },
        pick: (el) => { ui.pick = +el.dataset.j; draw(); },
        confirm: async () => {
          if (ui.pick == null) return;
          ui.done = true;
          const right = ui.pick === x.correct;
          s.st.qn++; if (right) s.st.qok++; if (!right && ui.conf === 2) s.st.over++;
          await db.put('log', { type: 'q', ts: Date.now(), courseId: x.courseId, topicId: x.topicId, qid: x.id, ok: right, conf: ui.conf ?? null });
          saveSession(); draw();
        },
        next,
      }, ui.conf != null || ui.pick != null);
      return;
    }
    if (it.k === 'n') {
      render(`${head}
        <div class="card flash playcard newobj" style="--mc:${colorOf(tIdx[x.topicId] ?? 0)}">
          <p class="kicker">Objetivo novo</p>
          <h2>${esc(x.title)}</h2>
          <ul>${(x.points || []).map((p) => `<li>${inline(p)}</li>`).join('')}</ul>
          ${srcChip(x)}
        </div>
        <p class="muted small">Leia com calma. Ele volta no fim da sessão como pergunta.</p>
        <button class="btn primary wide" data-act="got">Entendi</button>${foot}`, {
        ...H0,
        got: async () => {
          s.st.news++;
          s.items.push({ k: 'r', id: x.id });
          await db.put('log', { type: 'new', ts: Date.now(), courseId: x.courseId, topicId: x.topicId, mid: x.id });
          next();
        },
      });
      return;
    }
    // Revisão: pergunta → tentar lembrar → resposta → nota.
    render(`${head}
      <div class="card flash playcard" style="--mc:${colorOf(tIdx[x.topicId] ?? 0)}">
        <p class="q">${inline(x.question)}</p>
        ${ui.shown ? `<div class="ans"><p><b>${inline(x.answer)}</b></p><div class="mini"><span class="tag">${esc(x.title)}</span><ul>${(x.points || []).map((p) => `<li>${inline(p)}</li>`).join('')}</ul></div>${srcChip(x)}</div>` : '<p class="muted">Tente lembrar a resposta antes de ver.</p>'}
      </div>
      ${ui.shown ? explainBox('m', x) + reportBox('m', x) : ''}
      ${ui.shown ? `<div class="grades"><button class="g g1" data-act="grade" data-g="1">Não lembrei</button><button class="g g2" data-act="grade" data-g="2">Com esforço</button><button class="g g3" data-act="grade" data-g="3">Lembrei</button></div>`
      : '<button class="btn primary wide" data-act="show">Mostrar resposta</button>'}
      ${s.st.combo >= 3 ? `<p class="combo center">combo ${s.st.combo}</p>` : ''}${foot}`, {
      ...H0,
      show: () => { ui.shown = true; draw(); },
      grade: async (el) => {
        const g = +el.dataset.g, now = Date.now();
        const upd = schedule(x, g, now);
        await db.put('micros', upd);
        await db.put('log', { type: 'micro', ts: now, courseId: x.courseId, topicId: x.topicId, grade: g });
        if (tierUp(x, upd)) s.st.ups.push(tier(upd));
        s.st.rev++; if (g >= 2) s.st.rem++;
        s.st.combo = g === 3 ? s.st.combo + 1 : 0; s.st.maxCombo = Math.max(s.st.maxCombo, s.st.combo);
        if (upd.due - now < 20 * 60000 && s.items.slice(s.i + 1).filter((y) => y.id === x.id).length < 2) s.items.push({ k: 'r', id: x.id });
        next();
      },
    });
  }
  async function finish() {
    const snap = await gameSnapshot();
    const fresh = snap.achievements.filter((a) => a.ok && !s.had.includes(a.id));
    const day = daily(snap.log);
    const st = s.st;
    sess = null; saveSession();
    await db.put('log', { type: 'session', ts: Date.now(), courseId: course.id });
    render(`<div class="card hero end">
        ${ring(day.today / GOAL, 96, 10, day.done ? '✓' : String(day.today))}
        <p><b>Sessão concluída</b></p>
        <p>${st.rev} revis${st.rev === 1 ? 'ão' : 'ões'} · lembrou de ${st.rem}${st.qn ? ` · ${st.qok}/${st.qn} questões certas` : ''}${st.news ? ` · ${st.news} objetivo(s) novo(s)` : ''}</p>
        ${st.over ? `<p class="small coraltxt">${st.over} erro(s) com "certeza": os pontos mais perigosos para a prova.</p>` : ''}
        <p class="muted small">${day.done ? 'Meta do dia cumprida.' : `Faltam ${GOAL - day.today} revisões para a meta do dia.`}${day.streak ? ` 🔥 ${day.streak} dia(s) seguido(s).` : ''}</p>
      </div>
      ${fresh.map((a) => `<div class="card badge new"><span class="medal">🏅</span><div><b>Conquista: ${esc(a.name)}</b><p class="muted small">${esc(a.how)}</p></div></div>`).join('')}
      <a class="btn primary wide" href="#/hoje">Voltar ao início</a>
      <a class="btn wide ghost" href="#/mapa">Ver o mapa</a>`);
  }
  draw();
}

// ---------- MAPA DE DOMÍNIO ----------
async function viewMapa() {
  setTab('mapa');
  const now = Date.now();
  const st = await courseStats(now);
  render(`
    <h1>Mapa de domínio</h1>
    <p class="muted">Cada quadrado é um objetivo de aprendizagem. <span class="lg t-d"></span> domina · <span class="lg t-l"></span> aprendendo · <span class="lg t-f"></span> esquecendo · <span class="lg t-n"></span> novo</p>
    ${st.mods.map((x) => {
      const c = { d: 0, l: 0, f: 0, n: 0 }; for (const m of x.mm) c[tileOf(m, now)]++;
      return `<div class="card mod">
        <a class="row between modh" href="#/aula/${esc(x.t.id)}"><b>${esc(x.t.title)}</b><span class="muted">peso ${fmtW(x.w)}%</span></a>
        ${x.mm.length ? `<div class="tiles">${x.mm.map((m) => `<button class="tile t-${tileOf(m, now)}" data-act="obj" data-id="${esc(m.id)}" title="${esc(m.title)}" aria-label="${esc(m.title)}"></button>`).join('')}</div>
          <p class="muted small">${c.d} domina · ${c.l} aprendendo · ${c.f} esquecendo · ${c.n} novo${c.n === 1 ? '' : 's'}${x.n ? ` · acerto ${pct(x.raw)}` : ''}</p>`
        : `<p class="muted small">Sem objetivos ainda. <a class="link" href="#/aula/${esc(x.t.id)}">Gerar</a></p>`}
      </div>`;
    }).join('') || '<p class="muted">Sem módulos. <a class="link" href="#/fontes">Adicione uma fonte.</a></p>'}
    <p class="muted">Toque num quadrado: revisar só aquele objetivo.</p>
    <a class="btn wide ghost" href="#/progresso">Progresso detalhado e conquistas</a>`, {
    obj: async (el) => { const m = await db.get('micros', el.dataset.id); if (m) review([m]); },
  });
}

// ---------- SIMULADOS ----------
let sim = null; // simulado em andamento
async function viewSimulados() {
  setTab('sim');
  const qs = course ? await db.by('questions', 'courseId', course.id) : [];
  const attempts = course ? (await db.by('attempts', 'courseId', course.id)).sort((a, b) => b.ts - a.ts) : [];
  const withQ = topics.filter((t) => qs.some((q) => q.topicId === t.id));
  // Questões cuja última resposta foi errada (ou em branco): revisão do que ainda não fixou.
  const last = {};
  for (const a of [...attempts].reverse()) for (const it of a.items || []) last[it.q.id] = it.pick === it.q.correct;
  const wrongIds = new Set(qs.filter((q) => last[q.id] === false).map((q) => q.id));
  render(`
    <h1>Simulados</h1>
    ${qs.length ? `<div class="card form">
      <p class="muted">${qs.length} questões de ${withQ.length} tópico(s). As questões são sorteadas entre os tópicos escolhidos.</p>
      <div class="grid2">
        <label>Questões<select id="s-n">${[5, 10, 20, 30, 50].filter((n, i) => i === 0 || n <= Math.max(qs.length, 10)).map((n) => `<option ${n === Math.min(20, qs.length >= 20 ? 20 : 10) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>Cronômetro<select id="s-time"><option value="1">${course.secs} s por questão</option><option value="0">Sem cronômetro</option></select></label>
      </div>
      <details class="sub"><summary>Tópicos (${withQ.length})</summary>${withQ.map((t) => `<label class="check"><input type="checkbox" class="s-top" value="${esc(t.id)}" checked> ${esc(t.title)}</label>`).join('')}</details>
      <label>Distribuição<select id="s-dist"><option value="eq">Equilibrada entre os módulos</option><option value="w">Como a prova (pelos pesos)</option></select></label>
      ${wrongIds.size ? `<label class="check"><input type="checkbox" id="s-wrong"> Só as que errei da última vez (${wrongIds.size})</label>` : ''}
      ${qs.some((q) => q.likely) ? `<label class="check"><input type="checkbox" id="s-likely"> Só as mais prováveis de cair (${qs.filter((q) => q.likely).length})</label>` : ''}
      <button class="btn primary wide" data-act="start">Começar simulado</button>
    </div>` : '<div class="card"><p>Os simulados usam as questões de cada módulo. Adicione uma fonte para gerar as questões.</p><a class="btn primary" href="#/fontes">Ir para Fontes</a></div>'}
    ${attempts.length ? `<h2>Histórico</h2><ul class="list">${attempts.slice(0, 20).map((a) => `<li><a class="trow" href="#/resultado/${esc(a.id)}"><span class="tt"><b>${a.challenge ? 'Desafio · ' : ''}${Math.round(100 * a.right / a.total)}% · ${a.right}/${a.total}</b><span class="st">${new Date(a.ts).toLocaleDateString('pt-BR')} · ${Math.round(a.secs / 60)} min</span></span><span class="chev">›</span></a></li>`).join('')}</ul>` : ''}`, {
    start: () => {
      const chosen = new Set([...document.querySelectorAll('.s-top:checked')].map((x) => x.value));
      const onlyWrong = $('s-wrong')?.checked;
      const onlyLikely = $('s-likely')?.checked;
      const pool = qs.filter((q) => chosen.has(q.topicId) && (!onlyWrong || wrongIds.has(q.id)) && (!onlyLikely || q.likely));
      if (!pool.length) return toast(onlyWrong || onlyLikely ? 'Nenhuma questão com esse filtro nos módulos escolhidos.' : 'Escolha pelo menos um módulo.');
      const n = Math.min(+$('s-n').value, pool.length);
      const byT = {}; for (const q of shuffle(pool)) (byT[q.topicId] ||= []).push(q);
      const pick = []; const keys = Object.keys(byT);
      if ($('s-dist').value === 'w') {
        // Como a prova: cada questão vem de um módulo sorteado pelo peso.
        const wt = Object.fromEntries(topics.map((t) => [t.id, weightOf(t)]));
        while (pick.length < n) {
          const live = keys.filter((k) => byT[k].length); if (!live.length) break;
          let r = Math.random() * live.reduce((a, k) => a + wt[k], 0);
          const k = live.find((x) => (r -= wt[x]) <= 0) || live[live.length - 1];
          pick.push(byT[k].pop());
        }
      } else {
        // Equilibrada entre os módulos.
        for (let k = 0; pick.length < n; k++) { const l = byT[keys[k % keys.length]]; if (l.length) pick.push(l.pop()); if (keys.every((x) => !byT[x].length)) break; }
      }
      sim = { qs: shuffle(pick).map(shuffleQ), answers: {}, i: 0, start: Date.now(), timed: $('s-time').value === '1', limit: n * course.secs };
      go('#/sim');
    },
  });
}

function viewSim() {
  setTab('sim');
  if (!sim) return go('#/simulados');
  const s = sim;
  const tName = Object.fromEntries(topics.map((t) => [t.id, t.title]));
  let tick;
  const clock = () => {
    const el = $('clock'); if (!el) return;
    const left = s.limit - Math.floor((Date.now() - s.start) / 1000);
    el.textContent = `${left < 0 ? '-' : ''}${Math.floor(Math.abs(left) / 60)}:${String(Math.abs(left) % 60).padStart(2, '0')}`;
    el.classList.toggle('late', left < 0);
  };
  const draw = () => {
    const q = s.qs[s.i];
    render(`
      <div class="row between"><button class="back" data-act="quit">‹ Sair</button><span class="muted small">${s.challenge ? 'Desafio · ' : ''}${s.i + 1} de ${s.qs.length}</span>${s.timed ? '<span class="clock" id="clock"></span>' : ''}</div>
      ${bar((s.i + 1) / s.qs.length, 'thin')}
      <div class="card q">
        <p class="kicker">${esc(tName[q.topicId] || '')}</p>
        <p class="stem">${inline(q.stem)}</p>
        ${q.options.map((o, j) => `<button class="opt ${s.answers[q.id] === j ? 'sel' : ''}" data-act="ans" data-j="${j}"><b>${LETTERS[j]}</b><span>${inline(o)}</span></button>`).join('')}
      </div>
      <div class="row between">
        <button class="btn" data-act="prev" ${s.i ? '' : 'disabled'}>‹ Anterior</button>
        ${s.i < s.qs.length - 1 ? '<button class="btn primary" data-act="next">Próxima ›</button>' : '<button class="btn primary" data-act="finish">Finalizar</button>'}
      </div>`, {
      quit: () => { if (confirm('Sair do simulado? As respostas não serão salvas.')) { const back = s.challenge ? '#/aula/' + s.challenge : '#/simulados'; sim = null; go(back); } },
      ans: (el) => { s.answers[q.id] = +el.dataset.j; draw(); },
      prev: () => { s.i--; draw(); },
      next: () => { s.i++; draw(); },
      finish: async () => {
        const blank = s.qs.filter((x) => s.answers[x.id] === undefined).length;
        if (blank && !confirm(`${blank} questão(ões) em branco. Finalizar mesmo assim?`)) return;
        clearInterval(tick);
        const byTopic = {};
        for (const x of s.qs) { const b = (byTopic[x.topicId] ||= { r: 0, n: 0 }); b.n++; if (s.answers[x.id] === x.correct) b.r++; }
        const a = { id: uid(), courseId: course.id, ...(s.challenge ? { challenge: s.challenge } : {}), ts: Date.now(), total: s.qs.length, right: s.qs.filter((x) => s.answers[x.id] === x.correct).length, secs: Math.round((Date.now() - s.start) / 1000), byTopic, items: s.qs.map((x) => ({ q: x, pick: s.answers[x.id] ?? null })) };
        await db.put('attempts', a);
        await db.put('log', { type: 'sim', ts: a.ts, courseId: course.id, n: a.total });
        sim = null;
        go('#/resultado/' + a.id);
      },
    }, true);
    if (s.timed) clock();
  };
  if (s.timed) tick = setInterval(clock, 1000);
  cleanup = () => clearInterval(tick);
  draw();
}

async function viewResult(id) {
  setTab('sim');
  const a = await db.get('attempts', id);
  if (!a) return go('#/simulados');
  const tName = Object.fromEntries(topics.map((t) => [t.id, t.title]));
  render(`
    <button class="back" data-act="back">‹ Simulados</button>
    <div class="card hero">${a.challenge ? `<p class="kicker">Desafio · ${esc(tName[a.challenge] || '')}</p>` : ''}<p class="big">${Math.round(100 * a.right / a.total)}%</p><p>${a.right} de ${a.total} certas · ${Math.floor(a.secs / 60)} min ${a.secs % 60} s</p>
      ${a.challenge ? (a.right / a.total >= 0.7 ? '<p class="win">✓ Desafio superado (70% ou mais)</p>' : '<p class="muted small">Meta do desafio: 70% ou mais. Revise os objetivos do módulo e tente de novo.</p>') : ''}</div>
    <h2>Por tópico</h2>
    <div class="card">${Object.entries(a.byTopic).sort((x, y) => x[1].r / x[1].n - y[1].r / y[1].n).map(([t, v]) => `<div class="row between small"><span>${esc(tName[t] || 'Tópico excluído')}</span><b>${v.r}/${v.n}</b></div>${bar(v.r / v.n, v.r / v.n < 0.6 ? 'low' : '')}`).join('')}</div>
    <h2>Correção</h2>
    ${a.items.map(({ q, pick }, k) => `<details class="card corr"><summary>${pick === q.correct ? '<span class="okc">✓</span>' : '<span class="badc">✗</span>'} ${k + 1}. ${esc(q.stem.replace(/\\\(|\\\)/g, '').slice(0, 90))}${q.stem.length > 90 ? '…' : ''}</summary>
      <p class="stem">${inline(q.stem)}</p>
      ${q.options.map((o, j) => `<div class="opt ${j === q.correct ? 'right' : j === pick ? 'wrong' : ''}"><b>${LETTERS[j]}</b><span>${inline(o)}</span></div>`).join('')}
      <div class="expl">${inline(q.explanation)}</div>${datedChip(q)}${explainBox('q', q)}${reportBox('q', q)}</details>`).join('')}`, {
    back: () => go('#/simulados'),
  });
}

// ---------- REVISÃO RÁPIDA: dúvidas comuns, resumo de 1 página e guia de estudos ----------
function sheetHtml(sh) {
  return `${sh.summary ? `<p class="lead">${inline(sh.summary)}</p>` : ''}
    <div class="sgrid">${(sh.sections || []).map((x) => `<div class="sbox"><b>${esc(x.heading)}</b><ul>${(x.bullets || []).map((b) => `<li>${inline(b)}</li>`).join('')}</ul></div>`).join('')}</div>
    ${sh.formulas?.length ? `<div class="sbox"><b>Fórmulas</b>${sh.formulas.map((f) => `<div class="fml">${inline('\\(' + f.latex + '\\)')}<span class="muted small">${inline(f.meaning)}</span></div>`).join('')}</div>` : ''}
    ${sh.traps?.length ? `<div class="sbox traps"><b>Pegadinhas</b><ul>${sh.traps.map((x) => `<li>${inline(x)}</li>`).join('')}</ul></div>` : ''}
    ${sh.example ? `<div class="sbox"><b>Exemplo</b><p>${inline(sh.example)}</p></div>` : ''}`;
}
async function viewDuvidas(id) {
  setTab('mapa');
  const t = await db.get('topics', id);
  if (!t?.faq?.length) return go('#/aula/' + id);
  render(`<button class="back noprint" data-act="back">‹ ${esc(t.title)}</button>
    <p class="kicker">Dúvidas mais comuns</p><h1>${esc(t.title)}</h1>
    ${t.faq.map((f, i) => `<details class="card faq" ${i < 2 ? 'open' : ''}><summary>${inline(f.q)}</summary><p>${inline(f.a)}</p></details>`).join('')}`, {
    back: () => go('#/aula/' + id),
  });
}
async function viewResumo(id) {
  setTab('mapa');
  const t = await db.get('topics', id);
  if (!t?.sheet) return go('#/aula/' + id);
  render(`<div class="row between noprint"><button class="back" data-act="back">‹ ${esc(t.title)}</button><button class="btn small" data-act="print">Imprimir / PDF</button></div>
    <article class="sheet"><p class="kicker">${esc(course.name)} · resumo de 1 página</p><h1>${esc(t.title)}</h1>${sheetHtml(t.sheet)}</article>`, {
    back: () => go('#/aula/' + id),
    print: () => print(),
  });
}
async function viewGuia() {
  setTab('fontes');
  const missing = topics.filter((t) => !t.sheet && !jobOf(t, 'sheet'));
  const pending = topics.filter((t) => ['queued', 'running'].includes(jobOf(t, 'sheet')));
  render(`<div class="row between noprint"><button class="back" data-act="back">‹ Fontes</button>${topics.some((t) => t.sheet) ? '<button class="btn small" data-act="print">Imprimir / PDF</button>' : ''}</div>
    <article class="sheet guide">
      <p class="kicker">Guia de estudos · ${new Date().toLocaleDateString('pt-BR')}</p>
      <h1>${esc(course.name)}</h1>
      <p class="muted noprint">Junta o resumo de 1 página de cada módulo, na ordem do curso, com o peso na prova.${pending.length ? ` ${pending.length} resumo(s) sendo gerado(s)…` : ''}</p>
      ${missing.length ? `<button class="btn primary wide noprint" data-act="genmiss">Gerar os ${missing.length} resumo(s) que faltam</button>` : ''}
      <ol class="toc">${topics.map((t) => `<li>${esc(t.title)} <span class="muted">· peso ${fmtW(weightOf(t))}%</span></li>`).join('')}</ol>
      ${topics.map((t, i) => `<section class="gmod"><h2>${i + 1}. ${esc(t.title)} <span class="muted small">peso ${fmtW(weightOf(t))}%</span></h2>
        ${t.sheet ? sheetHtml(t.sheet) : t.lesson?.key_points?.length ? `<ul>${t.lesson.key_points.map((k) => `<li>${inline(k)}</li>`).join('')}</ul><p class="muted small">(pontos-chave da aula; o resumo de 1 página ainda não foi gerado)</p>` : '<p class="muted">Resumo ainda não gerado.</p>'}
      </section>`).join('')}
    </article>`, {
    back: () => go('#/fontes'),
    print: () => print(),
    genmiss: () => gen.add(missing.map((t) => t.id), ['sheet']),
  });
}

// ---------- TUTOR SOCRÁTICO (por módulo) ----------
const VERDICT = { correct: '✓ Certo', partial: '◐ Quase', wrong: '✗ Ainda não' };
async function viewTutor(id) {
  setTab('mapa');
  const t = await db.get('topics', id);
  if (!t) return go('#/mapa');
  let busy = false, err = '';
  const turns = () => t.tutor?.turns || [];
  const save = async () => { const cur = await db.get('topics', id); if (!cur) return; cur.tutor = t.tutor; await db.put('topics', cur); };
  async function step(answer, finish = false) {
    if (busy) return;
    if (!canGen()) { err = 'Conecte o servidor ou coloque a chave da API nos ajustes.'; return draw(); }
    t.tutor ||= { turns: [], startedAt: Date.now() };
    if (answer) t.tutor.turns.push({ role: 'me', text: answer });
    busy = true; err = ''; draw();
    try {
      const c = await db.get('courses', t.courseId);
      const ms = (await db.by('micros', 'topicId', id)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const now = Date.now();
      const objs = [...ms].sort((a, b) => ({ f: 0, n: 1, l: 2, d: 3 })[tileOf(a, now)] - ({ f: 0, n: 1, l: 2, d: 3 })[tileOf(b, now)]).map((m) => m.title);
      const r = await tutorTurn(c, t, topics, objs, turns(), finish);
      const turn = { role: 'tutor', text: [r.feedback, r.done ? '' : r.question].filter(Boolean).join('\n\n'), verdict: r.verdict !== 'none' ? r.verdict : undefined, q: !r.done && !!r.question };
      if (r.gap?.has && r.gap.question && r.gap.answer) {
        const order = ms.reduce((a, m) => Math.max(a, m.order ?? 0), 0) + 1;
        await db.put('micros', { id: uid(), courseId: t.courseId, topicId: id, order, title: r.gap.title || 'Ponto do tutor', points: r.gap.points || [], question: r.gap.question, answer: r.gap.answer, source: 'tutor', ...newState(), due: now });
        turn.gap = r.gap.title || r.gap.question;
      }
      t.tutor.turns.push(turn);
      if (r.done) Object.assign(t.tutor, { done: true, summary: r.summary, endedAt: Date.now() });
      await db.put('log', { type: 'tutor', ts: Date.now(), courseId: t.courseId, topicId: id, verdict: r.verdict });
      await save();
    } catch (e) {
      err = e.message;
      if (answer) t.tutor.turns.pop(); // devolve a resposta para a caixa
      busy = false; draw(answer); return;
    }
    busy = false; draw();
  }
  function draw(keep = '') {
    const tt = turns();
    const done = t.tutor?.done;
    const nq = tt.filter((x) => x.role === 'tutor' && x.verdict).length;
    const ok = tt.filter((x) => x.verdict === 'correct').length;
    render(`<div class="row between tophead"><button class="back" data-act="back">‹ ${esc(t.title)}</button>${tt.length && !done ? '<button class="link small" data-act="finish">Encerrar</button>' : ''}</div>
      <p class="kicker">Tutor${nq ? ` · ${ok} de ${nq} certas` : ''}</p>
      ${!tt.length && !busy ? `<h1>${esc(t.title)}</h1><div class="card"><p>O tutor faz <b>uma pergunta por vez</b>. Se você errar, ele dá uma dica e pergunta de novo; o que você não souber vira objetivo no Mapa. Ele encerra quando você dominar o módulo, ou quando você pedir.</p></div>
        <button class="btn hl wide" data-act="start">Começar</button>` : ''}
      <div class="chat">${tt.map((x) => x.role === 'me'
        ? `<div class="bub me">${inline(x.text)}</div>`
        : `<div class="bub tutor">${x.verdict ? `<span class="vd v-${x.verdict}">${VERDICT[x.verdict]}</span>` : ''}${paras(x.text)}${x.gap ? `<p class="gapnote">＋ "${esc(x.gap)}" virou objetivo no Mapa</p>` : ''}</div>`).join('')}
        ${busy ? '<div class="bub tutor typing">Tutor pensando…</div>' : ''}
      </div>
      ${err ? `<p class="st bad small">${esc(err)}</p>` : ''}
      ${done ? `<div class="card exbox"><b>Resumo da conversa</b><p>${inline(t.tutor.summary || '')}</p></div><button class="btn wide" data-act="restart">Nova conversa</button><a class="btn wide ghost" href="#/mapa">Ver o mapa</a>`
      : tt.length ? `<div class="chatin"><textarea id="tu-a" rows="3" placeholder="Sua resposta" ${busy ? 'disabled' : ''}>${esc(keep)}</textarea>
        <div class="row"><button class="btn primary" data-act="send" ${busy ? 'disabled' : ''}>Responder</button><button class="btn ghost" data-act="dunno" ${busy ? 'disabled' : ''}>Não sei</button></div></div>` : ''}`, {
      back: () => go('#/aula/' + id),
      start: () => step(''),
      send: () => { const a = $('tu-a').value.trim(); if (!a) return toast('Escreva sua resposta (ou toque em "Não sei").'); step(a); },
      dunno: () => step('Não sei.'),
      finish: () => step('', true),
      restart: async () => { if (!confirm('Começar uma nova conversa? A anterior será apagada (os objetivos criados ficam).')) return; t.tutor = null; await save(); draw(); },
    });
    if (tt.length) window.scrollTo(0, document.body.scrollHeight);
  }
  draw();
}

// ---------- PROGRESSO DETALHADO (aberto pelo Mapa) ----------
function shuffleQ(q) { const perm = shuffle(q.options.map((_, j) => j)); return { ...q, options: perm.map((j) => q.options[j]), correct: perm.indexOf(q.correct) }; }
async function startChallenge(id) {
  const pool = shuffle(await db.by('questions', 'topicId', id)).slice(0, 10).map(shuffleQ);
  if (!pool.length) return toast('Este módulo ainda não tem questões.');
  sim = { qs: pool, answers: {}, i: 0, start: Date.now(), timed: true, limit: pool.length * course.secs, challenge: id };
  go('#/sim');
}
async function viewProgress() {
  setTab('mapa');
  const now = Date.now();
  const st = await courseStats(now);
  const at = [...st.at].sort((a, b) => a.ts - b.ts);
  const day = daily(st.log, now);
  const ach = (await gameSnapshot()).achievements;
  const last = at.slice(-3);
  render(`<button class="back" data-act="back">‹ Mapa</button>
    <h1>Progresso</h1>
    <div class="stats">
      <div><b>${st.chance != null ? Math.round(st.chance * 100) + '%' : '–'}</b><span>prontidão</span></div>
      <div><b>${pct(st.score)}</b><span>acerto estimado (ponderado pelos pesos)</span></div>
      <div><b>${last.length ? pct(last.reduce((a, x) => a + x.right / x.total, 0) / last.length) : '–'}</b><span>últimos simulados</span></div>
      <div><b>${day.streak}</b><span>dia(s) seguidos</span></div>
      <div><b>${topics.filter((t) => t.readAt).length}/${topics.length}</b><span>aulas lidas</span></div>
    </div>
    <p class="muted small">A prontidão compara o acerto estimado de cada módulo, ponderado pelo peso na prova, com a nota de corte (${Math.round(st.pass * 100)}%), levando em conta quantas respostas já existem. É uma estimativa: fica mais confiável com mais simulados.</p>
    ${at.length >= 2 ? `<h2>Simulados ao longo do tempo</h2><div class="card">${simChart(at)}</div>` : ''}
    <h2>Por módulo</h2>
    <div class="card">
      ${st.mods.map((x) => `<a class="prow" href="#/aula/${esc(x.t.id)}"><div class="row between"><b>${esc(x.t.title)}</b><span class="muted small">peso ${fmtW(x.w)}%</span></div>${bar(x.acc, x.acc < 0.6 ? 'coral' : 'dark')}
        <div class="row between muted small"><span>acerto ${pct(x.raw)}${x.n ? ` (${x.n})` : ''}</span><span>memória ${pct(x.mem)}</span><span>${x.t.readAt ? '✓ aula lida' : x.t.lesson ? 'aula não lida' : 'sem aula'}</span></div></a>`).join('') || '<p class="muted">Sem módulos.</p>'}
    </div>
    <h2>Conquistas <span class="muted small">${ach.filter((a) => a.ok).length}/${ach.length}</span></h2>
    <div class="badges">${ach.map((a) => `<div class="badge ${a.ok ? 'ok' : ''}" title="${esc(a.how)}"><span class="medal">${a.ok ? '🏅' : '○'}</span><b>${esc(a.name)}</b><span>${esc(a.how)}</span></div>`).join('')}</div>`, {
    back: () => go('#/mapa'),
  });
}
function simChart(at) {
  const W = 320, Hh = 120, pad = 22;
  const xs = at.map((_, i) => pad + (i * (W - 2 * pad)) / Math.max(1, at.length - 1));
  const ys = at.map((a) => Hh - pad - (a.right / a.total) * (Hh - 2 * pad));
  return `<svg viewBox="0 0 ${W} ${Hh}" class="chart" role="img" aria-label="Notas dos simulados">
    <line x1="${pad}" x2="${W - pad}" y1="${Hh - pad - 0.7 * (Hh - 2 * pad)}" y2="${Hh - pad - 0.7 * (Hh - 2 * pad)}" class="ref"/><text x="${W - pad}" y="${Hh - pad - 0.7 * (Hh - 2 * pad) - 4}" text-anchor="end" class="lbl">70%</text>
    <polyline points="${xs.map((x, i) => `${x},${ys[i]}`).join(' ')}" class="ln"/>
    ${xs.map((x, i) => `<circle cx="${x}" cy="${ys[i]}" r="3.5" class="dot"/>`).join('')}
    <text x="${xs.at(-1)}" y="${ys.at(-1) - 8}" text-anchor="end" class="lbl">${Math.round(100 * at.at(-1).right / at.at(-1).total)}%</text>
  </svg>`;
}

// ---------- AJUSTES ----------
async function viewSettings() {
  setTab('');
  const s = settings.get();
  const old = await oldExams();
  render(`
    <h1>Ajustes</h1>
    <div class="card form">
      <b>IA (Claude)</b>
      <label>Chave da API<input id="k" type="password" autocomplete="off" placeholder="sk-ant-…" value="${esc(s.apiKey)}"></label>
      <p class="muted small">${serverOn() ? 'Com o servidor conectado, a IA usa a chave guardada no servidor; esta fica sem uso.' : 'Crie em console.anthropic.com → API Keys. Fica só neste aparelho.'}</p>
      <label>Modelo<select id="m">${MODELS.map(([v, l]) => `<option value="${v}" ${v === s.model ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <div class="row"><button class="btn primary" data-act="save">Salvar</button><button class="btn" data-act="test">Testar chave</button></div>
    </div>
    <div class="card form" id="srv">
      <b>Servidor (sincronizar e gerar com o app fechado)</b>
      ${serverOn() ? `<p class="small"><span class="st ok">● Conectado</span> · ${esc(s.server)}</p>
        <p class="muted small" id="sv-st">${syncInfo().at ? 'Sincronizado em ' + new Date(syncInfo().at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : ''}</p>
        <div id="sv-key"></div>
        <div class="row"><button class="btn" data-act="svsync">Sincronizar agora</button><button class="btn ghost" data-act="svoff">Desconectar</button></div>`
      : `<p class="muted small">Opcional. Com o servidor, o iPhone e o Mac ficam com os mesmos dados e a IA continua gerando mesmo com o app fechado.</p>
        <label>Endereço<input id="sv-url" type="url" inputmode="url" autocomplete="off" placeholder="https://…" value="${esc(s.server)}"></label>
        <label>Código de acesso<input id="sv-tk" type="password" autocomplete="off" placeholder="o código mostrado no servidor"></label>
        <button class="btn primary" data-act="svon">Conectar</button>`}
    </div>
    <div class="card form">
      <b>Seus dados</b>
      <p class="muted small">Ficam neste aparelho. Faça backup de vez em quando (por exemplo, no iCloud Drive) e importe no outro aparelho.</p>
      <div class="row"><button class="btn" data-act="export">Exportar backup</button><label class="btn file">Importar backup<input type="file" accept=".json,application/json" data-change="import" hidden></label></div>
      ${old.length ? `<button class="btn ghost" data-act="importold">Importar cursos do app antigo (${old.length})</button>` : ''}
      <a class="link" href="legado/">Abrir o app antigo</a>
    </div>
    <details class="card sub"><summary>Apagar tudo</summary><button class="btn danger" data-act="wipe">Apagar todos os cursos deste aparelho</button></details>
    <p class="muted small center" id="ver"></p>`, {
    save: () => { settings.set({ apiKey: $('k').value.trim(), model: $('m').value }); toast('Salvo.'); },
    test: async (el) => {
      H.save(); el.disabled = true; el.textContent = 'Testando…';
      try { await testKey(); toast('Chave OK ✓'); } catch (e) { toast(e.message, 6000); }
      el.disabled = false; el.textContent = 'Testar chave';
    },
    export: exportBackup,
    import: (el) => importBackup(el.files[0]),
    svon: async (el) => {
      const server = $('sv-url').value.trim().replace(/\/+$/, ''), token = $('sv-tk').value.trim();
      if (!/^https:\/\/|^http:\/\/localhost/.test(server) || !token) return toast('Informe o endereço (https://…) e o código de acesso.');
      el.disabled = true; el.textContent = 'Conectando…';
      try {
        await api('/me', { server, token });
        resetSync();
        settings.set({ server, token });
        await syncNow({ quiet: false });
        toast('Servidor conectado ✓');
      } catch (e) { toast(e.message, 6000); }
      viewSettings();
    },
    svoff: () => { if (!confirm('Desconectar este aparelho do servidor? Os dados continuam aqui e no servidor.')) return; settings.set({ server: '', token: '' }); resetSync(); viewSettings(); },
    svsync: async (el) => {
      el.disabled = true;
      try { await syncNow({ quiet: false }); toast('Sincronizado ✓'); } catch (e) { toast(e.message, 6000); }
      viewSettings();
    },
    svkey: async () => {
      const k = $('sv-k').value.trim();
      try { await api('/key', { method: 'POST', body: { anthropicKey: k } }); toast('Chave salva no servidor ✓'); viewSettings(); } catch (e) { toast(e.message, 6000); }
    },
    importold: async () => { const n = await importOld(); toast(`${n} curso(s) importado(s).`); go('#/fontes'); },
    wipe: async () => {
      if (!confirm('Apagar todos os cursos, aulas e progresso deste aparelho?' + (serverOn() ? ' (Este aparelho será desconectado do servidor antes; a cópia do servidor fica intacta.)' : ''))) return;
      settings.set({ server: '', token: '' }); resetSync();
      for (const st of db.stores) await db.clear(st); settings.set({ course: '' }); go('#/novo');
    },
  });
  if (serverOn()) {
    api('/me').then((me) => {
      const box = $('sv-key'); if (!box) return;
      box.innerHTML = me.hasKey ? '<p class="muted small">Chave da API: guardada no servidor ✓ <a class="link" href="#" data-act="svkeyform">trocar</a></p>'
        : '<div class="card warn small">O servidor ainda não tem a chave da API. Coloque-a aqui (vai só para o servidor).</div>';
      if (!me.hasKey) H.svkeyform();
    }).catch((e) => { const st = $('sv-st'); if (st) st.textContent = e.message; });
  }
  H.svkeyform = (el, ev) => {
    ev?.preventDefault();
    const box = $('sv-key'); if (!box) return;
    box.insertAdjacentHTML('beforeend', '<label>Chave da API para o servidor<input id="sv-k" type="password" autocomplete="off" placeholder="sk-ant-…"></label><button class="btn small primary" data-act="svkey">Salvar no servidor</button>');
  };
  const keys = (await globalThis.caches?.keys?.().catch(() => [])) || [];
  const v = keys.filter((k) => k.startsWith('estudos2-')).sort().at(-1);
  if (v && $('ver')) $('ver').textContent = 'Versão ' + v.replace('estudos2-', '');
}

async function exportBackup() {
  const data = { app: 'estudos2', version: 1, exportedAt: new Date().toISOString(), course: settings.get().course };
  for (const st of db.stores) data[st] = await db.all(st);
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const file = new File([blob], `estudos-${dayKey(Date.now())}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: 'Backup Estudos' }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function importBackup(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== 'estudos2') throw new Error(data.app === 'cfa-study' ? 'Este backup é do app antigo: abra o app antigo para importá-lo, ou use "Importar cursos do app antigo".' : 'Arquivo não é um backup deste app.');
    if (!confirm('Importar substitui todos os dados deste aparelho. Continuar?')) return;
    for (const st of db.stores) { await db.clear(st); await db.putMany(st, data[st] || []); }
    settings.set({ course: data.course || '' });
    toast('Backup importado.');
    go('#/fontes');
  } catch (e) { toast('Erro ao importar: ' + e.message, 6000); }
}

// ---------- Rotas ----------
let view = '';
let cleanup = null;
async function route() {
  cleanup?.(); cleanup = null;
  const [, name = '', arg] = (location.hash || '#/').split('/');
  view = name;
  document.body.classList.toggle('insession', name === 'sessao' || name === 'tutor');
  await load();
  document.body.dataset.view = course ? (name || 'hoje') : 'novo';
  header();
  try {
    if (name === 'ajustes') return await viewSettings();
    if (!course || name === 'novo') return await viewCourse(false);
    if (name === 'curso') return await viewCourse(true);
    if (name === 'fontes' || name === 'aulas') return await viewFontes();
    if (name === 'fonte') return await viewFonteNova(arg);
    if (name === 'mapa') return await viewMapa();
    if (name === 'sessao') return await viewSessao();
    if (name === 'aula') return await viewAula(arg);
    if (name === 'duvidas') return await viewDuvidas(arg);
    if (name === 'tutor') return await viewTutor(arg);
    if (name === 'resumo') return await viewResumo(arg);
    if (name === 'guia') return await viewGuia();
    if (name === 'ler') return await viewLer(arg);
    if (name === 'notas') return await viewNotas();
    if (name === 'simulados') return await viewSimulados();
    if (name === 'sim') return viewSim();
    if (name === 'resultado') return await viewResult(arg);
    if (name === 'progresso') return await viewProgress();
    if (name === 'micro' && arg) return await viewMicro(arg);
    return await viewHoje();
  } catch (e) {
    console.error(e);
    render(`<div class="card warn">Erro: ${esc(e.message)}</div><a class="btn" href="#/">Início</a>`);
  }
}
window.addEventListener('hashchange', route);

(async function init() {
  // Gerações interrompidas quando o app fechou voltam para a fila.
  for (const t of await db.all('topics')) {
    let ch = false;
    if (t.gen) { if (['queued', 'running'].includes(t.gen.state)) t.jobs = { lesson: 'queued', micros: 'queued', questions: 'queued' }; delete t.gen; ch = true; }
    for (const k of ALL_KINDS) if (t.jobs?.[k] === 'running') { t.jobs[k] = 'queued'; ch = true; }
    if (ch) await db.put('topics', t);
  }
  navigator.storage?.persist?.();
  // Dados vindos do outro aparelho: tarefas que lá estavam rodando seguem pelo servidor (mesmo id, sem gerar duas vezes).
  onRemoteData(async () => {
    for (const t of await db.all('topics')) {
      let ch = false;
      for (const k of ALL_KINDS) if (t.jobs?.[k] === 'running' && !(gen.id === t.id && gen.kind === k)) { t.jobs[k] = 'queued'; ch = true; }
      if (ch) await db.put('topics', t);
    }
    await route();
    gen.run();
  });
  await route();
  if (serverOn()) await syncNow();
  if ((await db.all('topics')).some((t) => Object.values(t.jobs || {}).includes('queued'))) gen.run();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    });
    // Versão nova: recarrega, mas não no meio de uma revisão ou simulado.
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !sim && !document.querySelector('.flash')) location.reload(); });
  }
})();
