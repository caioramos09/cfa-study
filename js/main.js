// Estudos: cursos → tópicos. Cada tópico tem aula completa, micro-aulas (para lembrar) e questões (para os simulados).
import { db, uid, settings } from './store.js';
import { generateLesson, generateMicros, generateQuestions, suggestTopics, testKey, MODELS } from './ai.js';
import { esc, inline, lessonHtml, words } from './render.js';
import { newState, schedule, retrievability } from './fsrs.js';
import { extract } from './ingest.js';
import { GOAL, daily, moduleState, achievements, tier, tierUp, TIERS, colorOf, ring, starsHtml } from './game.js';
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
  if (!el || !H[el.dataset.act]) return;
  e.preventDefault();
  H[el.dataset.act](el, e);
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
const GLOBAL = {
  pickcourse: (el) => {
    if (el.value === '__new') return go('#/novo');
    settings.set({ course: el.value });
    route();
  },
};
function header() {
  hdr.innerHTML = course ? `
    <select class="pick" data-change="pickcourse" aria-label="Curso">
      ${[...new Set(courses.map(trackOf))].map((tr) => `<optgroup label="${esc(tr || 'Outros cursos')}">${courses.filter((c) => trackOf(c) === tr).map((c) => `<option value="${esc(c.id)}" ${c.id === course.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</optgroup>`).join('')}
      <option value="__new">＋ Novo curso…</option>
    </select>
    <a class="gear" href="#/ajustes" aria-label="Ajustes"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg></a>`
    : '<span class="brand">Estudos</span><a class="gear" href="#/ajustes" aria-label="Ajustes"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg></a>';
}
function setTab(name) { document.querySelectorAll('#tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === name)); }

// ---------- Fila de geração: cada tópico tem 3 tarefas independentes (aula, micro-aulas, questões) ----------
const KINDS = ['lesson', 'micros', 'questions'];
const KIND_LABEL = { lesson: 'Aula completa', micros: 'Micro-aulas', questions: 'Questões' };
const KIND_DOING = { lesson: 'Escrevendo a aula', micros: 'Criando micro-aulas', questions: 'Criando questões' };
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
        const t = all.filter((x) => KINDS.some((k) => jobOf(x, k) === 'queued')).sort((a, b) => (a.queuedAt || 0) - (b.queuedAt || 0) || a.order - b.order)[0];
        if (!t) break;
        const kind = KINDS.find((k) => jobOf(t, k) === 'queued');
        const c = await db.get('courses', t.courseId);
        const siblings = all.filter((x) => x.courseId === t.courseId);
        this.id = t.id; this.kind = kind; this.pct = 0;
        t.jobIds = { ...(t.jobIds || {}) }; t.jobIds[kind] ||= uid();
        const jobId = t.jobIds[kind];
        t.jobs[kind] = 'running'; await db.put('topics', t); paint();
        const prog = (p) => { this.pct = p; paint(); };
        try {
          const out = kind === 'lesson' ? await generateLesson(c, t, siblings, prog, jobId) : kind === 'micros' ? await generateMicros(c, t, siblings, prog, jobId) : await generateQuestions(c, t, siblings, prog, jobId);
          const cur = await db.get('topics', t.id);
          if (!cur) continue; // excluído durante a geração
          const now = Date.now();
          if (kind === 'lesson') Object.assign(cur, { lesson: out, readAt: null });
          if (kind === 'micros') {
            await db.delMany('micros', (await db.by('micros', 'topicId', t.id)).map((m) => m.id));
            await db.putMany('micros', out.map((m, i) => ({ id: uid(), courseId: t.courseId, topicId: t.id, order: i, ...m, ...newState(), due: now })));
          }
          if (kind === 'questions') {
            await db.delMany('questions', (await db.by('questions', 'topicId', t.id)).map((q) => q.id));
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
      if (['aulas', 'aula', 'micro', ''].includes(view)) route();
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
    for (const k of KINDS) {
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
      </div>
      <label>Observações para a IA <span class="muted">(opcional)</span><textarea id="c-style" rows="2" placeholder="Ex.: banca FGV; foco em cálculos; nível introdutório">${esc(c.style)}</textarea></label>
      ${edit ? `<label>Adicionar tópicos <span class="muted">(um por linha)</span><textarea id="c-more" rows="3"></textarea></label>` : ''}
      <button class="btn primary" data-act="save">${edit ? 'Salvar' : 'Criar curso'}</button>
      ${edit ? '<button class="btn ghost danger" data-act="delcourse">Excluir curso</button>' : ''}
    </div>`, {
    importold: async () => { const n = await importOld(); toast(`${n} curso(s) importado(s).`); go('#/aulas'); },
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
      const fields = { name, track: $('c-track').value.trim().toUpperCase().slice(0, 20), lang: $('c-lang').value, options: +$('c-opts').value, examDate: $('c-date').value, secs: Math.max(20, +$('c-secs').value || 90), style: $('c-style').value.trim() };
      const lines = (edit ? $('c-more') : $('c-topics')).value.split('\n').map((x) => x.replace(/^\s*[-•\d.)]+\s*/, '').trim()).filter(Boolean);
      if (!edit && !lines.length) return toast('Liste pelo menos um tópico (ou peça sugestões à IA).');
      const cur = edit ? { ...course, ...fields } : { id: uid(), createdAt: Date.now(), ...fields };
      await db.put('courses', cur);
      const start = edit ? topics.length : 0;
      await db.putMany('topics', lines.map((title, i) => ({ id: uid(), courseId: cur.id, title, order: start + i })));
      settings.set({ course: cur.id });
      toast(edit ? 'Curso salvo.' : 'Curso criado. Gere as micro-aulas, as aulas ou as questões de cada tópico.');
      go('#/aulas');
    },
    delcourse: async () => {
      if (!confirm(`Excluir "${course.name}" com todas as aulas, micro-aulas, questões e simulados?`)) return;
      for (const st of ['topics', 'micros', 'questions', 'attempts']) await db.delMany(st, (await db.by(st, 'courseId', course.id)).map((x) => x.id));
      await db.del('courses', course.id);
      settings.set({ course: '' });
      go('#/aulas');
    },
  });
}

// ---------- AULAS (tópicos/módulos) ----------
function chips(t, nM, nQ) {
  const one = (k, done, txt) => {
    if (gen.id === t.id && gen.kind === k) return `<span class="chip run">${KIND_LABEL[k]}…</span>`;
    const j = jobOf(t, k);
    if (j === 'queued' || j === 'running') return `<span class="chip">${KIND_LABEL[k]}: na fila</span>`;
    if (j?.error) return `<span class="chip bad">${KIND_LABEL[k]}: erro</span>`;
    return done ? `<span class="chip ok">${txt}</span>` : `<span class="chip off">${KIND_LABEL[k]}</span>`;
  };
  return `<span class="chips">${one('lesson', !!t.lesson, t.readAt ? '✓ Aula lida' : 'Aula')}${one('micros', nM, `${nM} micro-aulas`)}${one('questions', nQ, `${nQ} questões`)}${t.notes?.trim() ? '<span class="chip">✎ notas</span>' : ''}</span>`;
}
async function viewAulas() {
  setTab('aulas');
  const [ms, qs] = await Promise.all([db.by('micros', 'courseId', course.id), db.by('questions', 'courseId', course.id)]);
  const count = (arr, id) => arr.filter((x) => x.topicId === id).length;
  const missing = (k) => topics.filter((t) => !jobOf(t, k) && !(k === 'lesson' ? t.lesson : count(k === 'micros' ? ms : qs, t.id)));
  const ml = missing('lesson'), mm = missing('micros'), mq = missing('questions');
  render(`
    <p class="kicker">${esc(trackOf(course) || 'Curso')}</p>
    <h1>${esc(course.name)}</h1>
    <p class="muted">${topics.length} tópico(s) · ${topics.filter((t) => t.lesson).length} aula(s) · ${ms.length} micro-aulas · ${qs.length} questões</p>
    ${!canGen() ? '<div class="card warn">Para gerar o conteúdo, coloque sua chave da API (ou conecte o servidor) nos <a href="#/ajustes">ajustes</a>.</div>' : ''}
    ${ml.length || mm.length || mq.length ? `<div class="card">
      <b>Gerar para todos os tópicos que faltam</b>
      <div class="row">${mm.length ? `<button class="btn primary" data-act="bulk" data-k="micros">Micro-aulas (${mm.length})</button>` : ''}${mq.length ? `<button class="btn" data-act="bulk" data-k="questions">Questões (${mq.length})</button>` : ''}${ml.length ? `<button class="btn" data-act="bulk" data-k="lesson">Aulas completas (${ml.length})</button>` : ''}</div>
      <p class="muted small">Já estudou e só quer revisar? Gere só as micro-aulas (e as questões, para os simulados).</p>
    </div>` : ''}
    <ol class="topics">${topics.map((t, i) => `<li><a class="trow" href="#/aula/${esc(t.id)}"><span class="num">${i + 1}</span><span class="tt"><b>${esc(t.title)}</b>${gen.id === t.id ? `<span class="gen" data-gen="${esc(t.id)}"><span class="gtxt">${genLabel()}</span>${bar(gen.pct)}</span>` : chips(t, count(ms, t.id), count(qs, t.id))}</span><span class="chev">›</span></a></li>`).join('')}</ol>
    <div class="row add"><input id="t-new" placeholder="Novo tópico"><button class="btn" data-act="addtopic">Adicionar</button></div>
    <p class="center"><a class="link" href="#/notas">Minhas anotações</a> · <a class="link" href="#/curso">Editar curso</a></p>`, {
    bulk: (el) => { const k = el.dataset.k; gen.add((k === 'lesson' ? ml : k === 'micros' ? mm : mq).map((t) => t.id), [k]); },
    addtopic: async () => {
      const title = $('t-new').value.trim();
      if (!title) return;
      await db.put('topics', { id: uid(), courseId: course.id, title, order: topics.length });
      route();
    },
  });
}

// Página do tópico: o que já existe, gerar cada parte separadamente, material e anotações.
async function viewAula(id) {
  setTab('aulas');
  const t = await db.get('topics', id);
  if (!t) return go('#/aulas');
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
    <button class="back" data-act="back">‹ ${esc(course.name)}</button>
    <p class="kicker">Tópico ${i + 1} de ${topics.length}</p>
    <h1>${esc(t.title)}</h1>
    <div class="card parts">
      ${row('lesson', !!t.lesson, t.lesson ? `${minutes(t.lesson)} min de leitura${t.readAt ? ' · ✓ lida' : ''}` : 'texto longo explicando o assunto', `<a class="btn small primary" href="#/ler/${esc(id)}">Ler</a>`)}
      ${row('micros', ms.length, ms.length ? `${ms.length} ideias para lembrar${due ? ` · ${due} para hoje` : ''}` : 'resumos curtos para revisar', `<a class="btn small primary" href="#/micro/${esc(id)}">Revisar</a>`)}
      ${row('questions', qs.length, qs.length ? `${qs.length} questões para os simulados` : 'questões no estilo da prova', `<a class="btn small" href="#/simulados">Simulado</a>`)}
      ${KINDS.some((k) => !jobOf(t, k) && !(k === 'lesson' ? t.lesson : k === 'micros' ? ms.length : qs.length)) ? '<button class="btn wide" data-act="genmissing">Gerar o que falta</button>' : ''}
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
    back: () => go('#/aulas'),
    gen: async (el) => {
      const k = el.dataset.k;
      const has = k === 'lesson' ? t.lesson : k === 'micros' ? ms.length : qs.length;
      if (has && !confirm(k === 'micros' ? 'Gerar de novo substitui as micro-aulas deste tópico (e o histórico de revisão delas). Continuar?' : `Gerar de novo substitui ${k === 'lesson' ? 'a aula' : 'as questões'} deste tópico. Continuar?`)) return;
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
      go('#/aulas');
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
  setTab('aulas');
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
  setTab('aulas');
  const withNotes = topics.filter((t) => t.notes?.trim());
  render(`<button class="back" data-act="back">‹ ${esc(course.name)}</button>
    <h1>Minhas anotações</h1>
    ${withNotes.length ? withNotes.map((t) => `<a class="card note" href="#/aula/${esc(t.id)}"><b>${esc(t.title)}</b><p>${esc(t.notes).replace(/\n/g, '<br>')}</p></a>`).join('') : '<p class="muted">Nenhuma anotação ainda. Abra um tópico e escreva em "Minhas anotações".</p>'}`, {
    back: () => go('#/aulas'),
  });
}

// ---------- MICRO-AULAS (lembrar: pergunta → resposta → nota) ----------
async function viewMicro(topicId) {
  setTab('micro');
  const all = course ? await db.by('micros', 'courseId', course.id) : [];
  const now = Date.now();
  const tName = Object.fromEntries(topics.map((t) => [t.id, t.title]));
  if (!topicId) {
    const day = daily(await db.all('log'), now);
    const due = all.filter((m) => m.due <= now);
    const reviewed = all.filter((m) => m.state !== 'new');
    const ret = reviewed.length ? reviewed.reduce((a, m) => a + retrievability(m, now), 0) / reviewed.length : null;
    const byT = topics.map((t) => ({ t, n: all.filter((m) => m.topicId === t.id).length, d: due.filter((m) => m.topicId === t.id).length })).filter((x) => x.n);
    render(`
      <h1>Micro-aulas</h1>
      <div class="card goal">
        ${ring(day.today / GOAL, 64, 8, day.done ? '✓' : String(day.today))}
        <div><b>${day.done ? 'Meta do dia cumprida' : `Meta do dia: ${day.today} de ${GOAL} revisões`}</b>
          <p class="muted small">${day.streak ? `🔥 ${day.streak} dia${day.streak > 1 ? 's' : ''} seguido${day.streak > 1 ? 's' : ''}${day.studiedToday ? '' : ' · estude hoje para manter'}` : 'Comece hoje a sua sequência de dias.'}</p></div>
      </div>
      <div class="card hero">
        <p class="big">${due.length}</p>
        <p>${due.length ? `micro-aula(s) para lembrar hoje · ~${Math.max(1, Math.round(due.length * 0.5))} min` : all.length ? 'Tudo em dia. Volte amanhã!' : 'As micro-aulas aparecem quando você gera a primeira aula.'}</p>
        ${due.length ? '<button class="btn primary wide" data-act="start">Começar</button>' : all.length ? '' : '<a class="btn primary wide" href="#/aulas">Ir para as aulas</a>'}
        ${ret != null ? `<p class="muted small">Memória estimada agora: ${pct(ret)}</p>` : ''}
      </div>
      ${byT.length ? `<h2>Por tópico</h2><ul class="list">${byT.map((x) => `<li><a class="trow" href="#/micro/${esc(x.t.id)}"><span class="tt"><b>${esc(x.t.title)}</b><span class="st">${x.n} micro-aulas${x.d ? ` · ${x.d} para hoje` : ''}</span></span><span class="chev">›</span></a></li>`).join('')}</ul>` : ''}`, {
      start: () => review(shuffle(due)),
    });
    return;
  }
  const ms = all.filter((m) => m.topicId === topicId);
  render(`
    <button class="back" data-act="back">‹ Micro-aulas</button>
    <h1>${esc(tName[topicId] || '')}</h1>
    <button class="btn primary wide" data-act="start">Testar minha memória (${ms.length})</button>
    <a class="btn wide ghost" href="#/album/${esc(topicId)}">Ver o álbum de cartas</a>
    <div class="micros">${ms.map((m) => `<div class="card micro"><b>${esc(m.title)}</b><ul>${(m.points || []).map((p) => `<li>${inline(p)}</li>`).join('')}</ul></div>`).join('')}</div>`, {
    back: () => go('#/micro'),
    start: () => review(shuffle(ms)),
  });

}

// Sessão de revisão: mostra a pergunta; o aluno tenta lembrar; revela a micro-aula e dá a nota.
async function gameSnapshot() {
  const [log, ms, at] = await Promise.all([db.all('log'), db.all('micros'), course ? db.by('attempts', 'courseId', course.id) : []]);
  const modules = topics.map((t) => moduleState(t, ms, at));
  return { log, achievements: achievements({ log, micros: ms, modules }) };
}
function review(deck) {
  setTab('micro');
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
        ${ups.length ? `<p class="small">${ups.length} carta(s) subiram de nível: ${['ouro', 'prata', 'bronze'].filter((k) => ups.includes(k)).map((k) => `${ups.filter((u) => u === k).length} × <span class="tier t-${k}">${TIERS[k]}</span>`).join(' ')}</p>` : ''}
      </div>
      ${fresh.map((x) => `<div class="card badge new"><span class="medal">🏅</span><div><b>Conquista: ${esc(x.name)}</b><p class="muted small">${esc(x.how)}</p></div></div>`).join('')}
      <a class="btn primary wide" href="#/micro">Voltar</a>
      <a class="btn wide ghost" href="#/progresso">Ver a trilha</a>`);
  };
  const draw = () => {
    const m = deck[0];
    if (!m) { finish(); return; }
    render(`
      <div class="row between"><button class="back" data-act="quit">‹ Sair</button>${combo >= 3 ? `<span class="combo">combo ${combo}</span>` : ''}<span class="muted small">${deck.length} restante(s)</span></div>
      <div class="card flash playcard" style="--mc:${colorOf(tIdx[m.topicId] ?? 0)}">
        <div class="row between"><p class="kicker">${esc(tName[m.topicId] || '')}</p><span class="tier t-${tier(m)}">${TIERS[tier(m)]}</span></div>
        <p class="q">${inline(m.question)}</p>
        ${shown ? `<div class="ans"><p><b>${inline(m.answer)}</b></p><div class="mini"><span class="tag">Micro-aula · ${esc(m.title)}</span><ul>${(m.points || []).map((p) => `<li>${inline(p)}</li>`).join('')}</ul></div></div>`
        : '<p class="muted">Tente lembrar a resposta antes de ver.</p>'}
      </div>
      ${shown ? `<div class="grades">
        <button class="g g1" data-act="grade" data-g="1">Não lembrei</button>
        <button class="g g2" data-act="grade" data-g="2">Com esforço</button>
        <button class="g g3" data-act="grade" data-g="3">Lembrei</button>
      </div>` : '<button class="btn primary wide" data-act="show">Mostrar resposta</button>'}`, {
      quit: () => go('#/micro'),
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
      ${wrongIds.size ? `<label class="check"><input type="checkbox" id="s-wrong"> Só as que errei da última vez (${wrongIds.size})</label>` : ''}
      <button class="btn primary wide" data-act="start">Começar simulado</button>
    </div>` : '<div class="card"><p>Os simulados usam as questões de cada tópico. Gere as questões na aba Aulas para começar.</p><a class="btn primary" href="#/aulas">Ir para as aulas</a></div>'}
    ${attempts.length ? `<h2>Histórico</h2><ul class="list">${attempts.slice(0, 20).map((a) => `<li><a class="trow" href="#/resultado/${esc(a.id)}"><span class="tt"><b>${a.challenge ? 'Desafio · ' : ''}${Math.round(100 * a.right / a.total)}% · ${a.right}/${a.total}</b><span class="st">${new Date(a.ts).toLocaleDateString('pt-BR')} · ${Math.round(a.secs / 60)} min</span></span><span class="chev">›</span></a></li>`).join('')}</ul>` : ''}`, {
    start: () => {
      const chosen = new Set([...document.querySelectorAll('.s-top:checked')].map((x) => x.value));
      const onlyWrong = $('s-wrong')?.checked;
      const pool = qs.filter((q) => chosen.has(q.topicId) && (!onlyWrong || wrongIds.has(q.id)));
      if (!pool.length) return toast(onlyWrong ? 'Nenhuma questão errada nesses tópicos.' : 'Escolha pelo menos um tópico.');
      const n = Math.min(+$('s-n').value, pool.length);
      // Sorteio equilibrado entre tópicos.
      const byT = {}; for (const q of shuffle(pool)) (byT[q.topicId] ||= []).push(q);
      const pick = []; const keys = Object.keys(byT);
      for (let k = 0; pick.length < n; k++) { const l = byT[keys[k % keys.length]]; if (l.length) pick.push(l.pop()); if (keys.every((x) => !byT[x].length)) break; }
      sim = { qs: shuffle(pick), answers: {}, i: 0, start: Date.now(), timed: $('s-time').value === '1', limit: n * course.secs };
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
      quit: () => { if (confirm('Sair do simulado? As respostas não serão salvas.')) { const back = s.challenge ? '#/progresso' : '#/simulados'; sim = null; go(back); } },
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
      ${a.challenge ? (a.right / a.total >= 0.7 ? '<p class="win">★ Estrela do desafio conquistada</p>' : '<p class="muted small">A estrela do desafio sai com 70% ou mais. Revise as micro-aulas e tente de novo.</p>') : ''}</div>
    <h2>Por tópico</h2>
    <div class="card">${Object.entries(a.byTopic).sort((x, y) => x[1].r / x[1].n - y[1].r / y[1].n).map(([t, v]) => `<div class="row between small"><span>${esc(tName[t] || 'Tópico excluído')}</span><b>${v.r}/${v.n}</b></div>${bar(v.r / v.n, v.r / v.n < 0.6 ? 'low' : '')}`).join('')}</div>
    <h2>Correção</h2>
    ${a.items.map(({ q, pick }, k) => `<details class="card corr"><summary>${pick === q.correct ? '<span class="okc">✓</span>' : '<span class="badc">✗</span>'} ${k + 1}. ${esc(q.stem.replace(/\\\(|\\\)/g, '').slice(0, 90))}${q.stem.length > 90 ? '…' : ''}</summary>
      <p class="stem">${inline(q.stem)}</p>
      ${q.options.map((o, j) => `<div class="opt ${j === q.correct ? 'right' : j === pick ? 'wrong' : ''}"><b>${LETTERS[j]}</b><span>${inline(o)}</span></div>`).join('')}
      <div class="expl">${inline(q.explanation)}</div></details>`).join('')}`, {
    back: () => go('#/simulados'),
  });
}

// ---------- ÁLBUM: as micro-aulas do módulo como cartas que evoluem com a memória ----------
async function viewAlbum(id) {
  setTab('prog');
  const i = topics.findIndex((t) => t.id === id);
  if (i < 0) return go('#/progresso');
  const ms = (await db.by('micros', 'topicId', id)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const order = { ouro: 0, prata: 1, bronze: 2, new: 3 };
  const cnt = { new: 0, bronze: 0, prata: 0, ouro: 0 }; for (const m of ms) cnt[tier(m)]++;
  render(`<button class="back" data-act="back">‹ Trilha</button>
    <p class="kicker">Álbum · módulo ${i + 1}</p>
    <h1>${esc(topics[i].title)}</h1>
    <p class="muted small">A carta sobe de nível conforme a memória dura: <span class="tier t-bronze">Bronze</span> revisada · <span class="tier t-prata">Prata</span> 7+ dias · <span class="tier t-ouro">Ouro</span> 30+ dias.</p>
    <p><b>${cnt.ouro}</b> ouro · <b>${cnt.prata}</b> prata · <b>${cnt.bronze}</b> bronze · <b>${cnt.new}</b> novas</p>
    <div class="album" style="--mc:${colorOf(i)}">${[...ms].sort((a, b) => order[tier(a)] - order[tier(b)]).map((m) => `<details class="pcard t-${tier(m)}"><summary><span class="tier t-${tier(m)}">${TIERS[tier(m)]}</span><b>${esc(m.title)}</b></summary><ul>${(m.points || []).map((p) => `<li>${inline(p)}</li>`).join('')}</ul></details>`).join('') || '<p class="muted">Sem micro-aulas ainda.</p>'}</div>
    ${ms.length ? `<a class="btn primary wide" href="#/micro/${esc(id)}">Revisar este módulo</a>` : ''}`, {
    back: () => go('#/progresso'),
  });
}

// ---------- PROGRESSO ----------
async function viewProgress() {
  setTab('prog');
  const now = Date.now();
  const [ms, attempts, log] = course ? await Promise.all([db.by('micros', 'courseId', course.id), db.by('attempts', 'courseId', course.id), db.all('log')]) : [[], [], []];
  const at = attempts.sort((a, b) => a.ts - b.ts);
  const rows = topics.map((t) => {
    const mm = ms.filter((m) => m.topicId === t.id && m.state !== 'new');
    const mem = mm.length ? mm.reduce((a, m) => a + retrievability(m, now), 0) / mm.length : null;
    let r = 0, n = 0; for (const a of at) { const b = a.byTopic[t.id]; if (b) { r += b.r; n += b.n; } }
    const simAcc = n ? r / n : null;
    const mastery = (t.readAt ? 0.2 : 0) + 0.4 * (mem ?? 0) + 0.4 * (simAcc ?? 0);
    return { t, mem, simAcc, mastery };
  });
  const ready = rows.length ? rows.reduce((a, x) => a + x.mastery, 0) / rows.length : 0;
  const days = new Set(log.filter((l) => ['micro', 'read', 'sim'].includes(l.type)).map((l) => dayKey(l.ts)));
  let streak = 0; let d = new Date(); if (!days.has(dayKey(d))) d = new Date(now - DAY);
  while (days.has(dayKey(d))) { streak++; d = new Date(d.getTime() - DAY); }
  const last = at.slice(-3);
  const dte = course?.examDate ? Math.ceil((new Date(course.examDate + 'T12:00:00') - now) / DAY) : null;
  const mods = topics.map((t, i) => ({ t, i, ...moduleState(t, ms, at, now), nq: 0 }));
  const allQ = course ? await db.by('questions', 'courseId', course.id) : [];
  for (const x of mods) x.nq = allQ.filter((q) => q.topicId === x.t.id).length;
  const ach = achievements({ log, micros: await db.all('micros'), modules: mods });
  const totalStars = mods.reduce((a, x) => a + x.count, 0);
  const day = daily(log, now);
  render(`
    <h1>Trilha</h1>
    <p class="muted">${totalStars} de ${mods.length * 3} estrelas · 🔥 ${day.streak} dia(s) seguido(s) · hoje ${day.today}/${GOAL}</p>
    <ol class="trail">${mods.map((x) => `<li class="station ${x.count === 3 ? 'full' : x.count ? 'some' : ''}" style="--mc:${colorOf(x.i)}">
      <span class="dot">${x.count === 3 ? '★' : x.i + 1}</span>
      <div class="sbody">
        <div class="row between"><b>${esc(x.t.title)}</b>${starsHtml(x.stars)}</div>
        <p class="muted small">${x.n ? `${x.seen}/${x.n} revisadas · memória ${pct(x.mem)}${x.best != null ? ` · desafio ${pct(x.best)}` : ''}` : 'Sem micro-aulas ainda'}</p>
        ${x.n ? `<p class="small coll"><span class="tier t-ouro">${x.tiers.ouro}</span><span class="tier t-prata">${x.tiers.prata}</span><span class="tier t-bronze">${x.tiers.bronze}</span><span class="tier t-new">${x.tiers.new}</span></p>` : ''}
        <div class="row">${x.n ? `<a class="btn small" href="#/micro/${esc(x.t.id)}">Revisar</a><a class="btn small ghost" href="#/album/${esc(x.t.id)}">Álbum</a>` : `<a class="btn small" href="#/aula/${esc(x.t.id)}">Gerar micro-aulas</a>`}${x.nq >= 3 ? `<button class="btn small ${x.stars[2] ? 'ghost' : 'primary'}" data-act="challenge" data-id="${esc(x.t.id)}">Desafio</button>` : ''}</div>
      </div></li>`).join('')}</ol>
    <h2>Conquistas <span class="muted small">${ach.filter((a) => a.ok).length}/${ach.length}</span></h2>
    <div class="badges">${ach.map((a) => `<div class="badge ${a.ok ? 'ok' : ''}" title="${esc(a.how)}"><span class="medal">${a.ok ? '🏅' : '○'}</span><b>${esc(a.name)}</b><span>${esc(a.how)}</span></div>`).join('')}</div>
    <h2>Progresso</h2>
    <div class="card hero ready">
      <svg viewBox="0 0 120 120" width="120" height="120" aria-hidden="true"><circle cx="60" cy="60" r="50" fill="none" stroke="var(--line)" stroke-width="12"/><circle cx="60" cy="60" r="50" fill="none" stroke="var(--accent)" stroke-width="12" stroke-linecap="round" stroke-dasharray="${(314 * ready).toFixed(1)} 314" transform="rotate(-90 60 60)"/></svg>
      <div><p class="big">${Math.round(ready * 100)}%</p><p>domínio estimado do curso</p><p class="muted small">Aula lida (20%) + memória das micro-aulas (40%) + acerto nos simulados (40%), média dos tópicos.</p></div>
    </div>
    <div class="stats">
      <div><b>${topics.filter((t) => t.readAt).length}/${topics.length}</b><span>aulas lidas</span></div>
      <div><b>${last.length ? pct(last.reduce((a, x) => a + x.right / x.total, 0) / last.length) : '–'}</b><span>últimos simulados</span></div>
      <div><b>${streak}</b><span>dia(s) seguidos</span></div>
      ${dte != null ? `<div><b>${Math.max(0, dte)}</b><span>dias até a prova</span></div>` : ''}
    </div>
    ${at.length >= 2 ? `<h2>Simulados ao longo do tempo</h2><div class="card">${simChart(at)}</div>` : ''}
    <h2>Por tópico</h2>
    <div class="card">
      ${rows.map((x) => `<a class="prow" href="#/aula/${esc(x.t.id)}"><div class="row between"><b>${esc(x.t.title)}</b><span class="muted small">${Math.round(x.mastery * 100)}%</span></div>${bar(x.mastery, x.mastery < 0.5 ? 'low' : '')}
        <div class="row between muted small"><span>${x.t.readAt ? '✓ aula lida' : x.t.lesson ? 'aula não lida' : 'sem aula'}</span><span>memória ${pct(x.mem)}</span><span>simulados ${pct(x.simAcc)}</span></div></a>`).join('') || '<p class="muted">Sem tópicos.</p>'}
    </div>`, {
    challenge: (el) => {
      const id = el.dataset.id;
      const pool = shuffle(allQ.filter((q) => q.topicId === id)).slice(0, 10);
      sim = { qs: pool, answers: {}, i: 0, start: Date.now(), timed: true, limit: pool.length * course.secs, challenge: id };
      go('#/sim');
    },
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
    importold: async () => { const n = await importOld(); toast(`${n} curso(s) importado(s).`); go('#/aulas'); },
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
    go('#/aulas');
  } catch (e) { toast('Erro ao importar: ' + e.message, 6000); }
}

// ---------- Rotas ----------
let view = '';
let cleanup = null;
async function route() {
  cleanup?.(); cleanup = null;
  const [, name = '', arg] = (location.hash || '#/').split('/');
  view = name;
  await load();
  header();
  try {
    if (name === 'ajustes') return await viewSettings();
    if (!course || name === 'novo') return await viewCourse(false);
    if (name === 'curso') return await viewCourse(true);
    if (name === 'aulas') return await viewAulas();
    if (name === 'aula') return await viewAula(arg);
    if (name === 'ler') return await viewLer(arg);
    if (name === 'notas') return await viewNotas();
    if (name === 'simulados') return await viewSimulados();
    if (name === 'sim') return viewSim();
    if (name === 'resultado') return await viewResult(arg);
    if (name === 'progresso') return await viewProgress();
    if (name === 'album') return await viewAlbum(arg);
    return await viewMicro(name === 'micro' ? arg : undefined);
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
    for (const k of ['lesson', 'micros', 'questions']) if (t.jobs?.[k] === 'running') { t.jobs[k] = 'queued'; ch = true; }
    if (ch) await db.put('topics', t);
  }
  navigator.storage?.persist?.();
  // Dados vindos do outro aparelho: tarefas que lá estavam rodando seguem pelo servidor (mesmo id, sem gerar duas vezes).
  onRemoteData(async () => {
    for (const t of await db.all('topics')) {
      let ch = false;
      for (const k of ['lesson', 'micros', 'questions']) if (t.jobs?.[k] === 'running' && !(gen.id === t.id && gen.kind === k)) { t.jobs[k] = 'queued'; ch = true; }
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
