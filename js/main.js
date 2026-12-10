// Estudos: cursos → tópicos. Cada tópico tem aula completa, micro-aulas (para lembrar) e questões (para os simulados).
import { db, uid, settings } from './store.js';
import { generateLesson, generateDrill, suggestTopics, testKey, MODELS } from './ai.js';
import { esc, inline, lessonHtml, words } from './render.js';
import { newState, schedule, retrievability } from './fsrs.js';
import { extract } from './ingest.js';

const DAY = 86400000;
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

// ---------- Fila de geração (aula + micro-aulas + questões, um tópico por vez) ----------
const gen = {
  running: false, id: null, step: 0, pct: 0,
  async add(ids) {
    for (const id of ids) {
      const t = await db.get('topics', id);
      if (t && t.gen?.state !== 'running') { t.gen = { state: 'queued' }; await db.put('topics', t); }
    }
    this.run();
    route();
  },
  async run() {
    if (this.running) return;
    if (!settings.get().apiKey) { toast('Coloque sua chave da API nos ajustes para gerar o conteúdo.', 4000); return; }
    this.running = true;
    let lock = null;
    try { lock = await navigator.wakeLock?.request('screen'); } catch { /* sem wake lock */ }
    try {
      for (;;) {
        const all = await db.all('topics');
        const t = all.filter((x) => x.gen?.state === 'queued').sort((a, b) => (a.gen.at || 0) - (b.gen.at || 0) || a.order - b.order)[0];
        if (!t) break;
        const c = await db.get('courses', t.courseId);
        const siblings = all.filter((x) => x.courseId === t.courseId);
        this.id = t.id; this.step = 1; this.pct = 0;
        t.gen = { state: 'running' }; await db.put('topics', t); paint();
        try {
          const lesson = await generateLesson(c, t, siblings, (p) => { this.pct = p; paint(); });
          this.step = 2; this.pct = 0; paint();
          const drill = await generateDrill(c, t, siblings, (p) => { this.pct = p; paint(); });
          if (!(await db.get('topics', t.id))) continue; // excluído durante a geração
          const oldM = await db.by('micros', 'topicId', t.id);
          const oldQ = await db.by('questions', 'topicId', t.id);
          await db.delMany('micros', oldM.map((m) => m.id));
          await db.delMany('questions', oldQ.map((q) => q.id));
          const now = Date.now();
          await db.putMany('micros', drill.micros.map((m) => ({ id: uid(), courseId: t.courseId, topicId: t.id, ...m, ...newState(), due: now })));
          await db.putMany('questions', drill.questions.map((q) => ({ id: uid(), courseId: t.courseId, topicId: t.id, ...q })));
          Object.assign(t, { lesson, generatedAt: now, gen: null, readAt: null });
          await db.put('topics', t);
          await db.put('log', { type: 'gen', ts: now, courseId: t.courseId, topicId: t.id });
        } catch (e) {
          const cur = await db.get('topics', t.id);
          if (cur) { cur.gen = { state: 'error', error: e.message, tries: (t.gen?.tries || 0) + 1 }; await db.put('topics', cur); }
          if (/chave|Limite|conexão/i.test(e.message)) { toast(e.message, 6000); break; }
        }
      }
    } finally {
      this.running = false; this.id = null;
      lock?.release?.();
      if (['aulas', 'aula', 'micro', ''].includes(view)) route();
    }
  },
};
const genLabel = () => `${gen.step === 1 ? 'Escrevendo a aula' : 'Criando micro-aulas e questões'} · ${gen.pct ? Math.round(gen.pct * 100) + '%' : 'começando…'} (etapa ${gen.step} de 2)`;
function paint() {
  document.querySelectorAll(`[data-gen="${gen.id}"]`).forEach((el) => {
    const t = el.querySelector('.gtxt'); if (t) t.textContent = genLabel();
    const b = el.querySelector('.bar i'); if (b) b.style.width = `${Math.round(((gen.step - 1) + gen.pct) * 50)}%`;
  });
}
// Ao voltar para o app (ou a internet voltar), retoma o que caiu por conexão.
async function resume() {
  if (document.visibilityState !== 'visible' || gen.running) return;
  const all = await db.all('topics');
  const back = all.filter((t) => t.gen?.state === 'error' && /conexão/i.test(t.gen.error || '') && (t.gen.tries || 0) < 3);
  for (const t of back) { t.gen = { state: 'queued', tries: t.gen.tries }; await db.put('topics', t); }
  if (all.some((t) => t.gen?.state === 'queued') || back.length) gen.run();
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
      toast(edit ? 'Curso salvo.' : 'Curso criado. Gere a primeira aula!');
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

// ---------- AULAS ----------
function topicStatus(t) {
  if (gen.id === t.id) return `<div class="gen" data-gen="${esc(t.id)}"><span class="gtxt">${genLabel()}</span>${bar(((gen.step - 1) + gen.pct) / 2)}</div>`;
  if (t.gen?.state === 'queued') return '<span class="st">Na fila…</span>';
  if (t.gen?.state === 'error') return '<span class="st bad">Erro ao gerar · toque para ver</span>';
  if (!t.lesson) return '<span class="st">Aula ainda não gerada</span>';
  return `<span class="st ok">${t.readAt ? '✓ Lida' : 'Pronta para ler'} · ${minutes(t.lesson)} min</span>`;
}
async function viewAulas() {
  setTab('aulas');
  const pend = topics.filter((t) => !t.lesson && !t.gen);
  const read = topics.filter((t) => t.readAt).length;
  render(`
    <p class="kicker">${esc(trackOf(course) || 'Curso')}</p>
    <h1>${esc(course.name)}</h1>
    <p class="muted">${topics.length} tópico(s) · ${topics.filter((t) => t.lesson).length} aula(s) pronta(s) · ${read} lida(s)</p>
    ${!settings.get().apiKey ? '<div class="card warn">Para gerar as aulas, coloque sua chave da API nos <a href="#/ajustes">ajustes</a>.</div>' : ''}
    ${pend.length ? `<button class="btn primary wide" data-act="genall">Gerar ${pend.length === 1 ? 'a aula pendente' : `as ${pend.length} aulas pendentes`}</button>` : ''}
    <ol class="topics">${topics.map((t, i) => `<li><a class="trow" href="#/aula/${esc(t.id)}"><span class="num">${i + 1}</span><span class="tt"><b>${esc(t.title)}</b>${topicStatus(t)}</span><span class="chev">›</span></a></li>`).join('')}</ol>
    <div class="row add"><input id="t-new" placeholder="Novo tópico"><button class="btn" data-act="addtopic">Adicionar</button></div>
    <p class="center"><a class="link" href="#/curso">Editar curso</a></p>`, {
    genall: () => gen.add(pend.map((t) => t.id)),
    addtopic: async () => {
      const title = $('t-new').value.trim();
      if (!title) return;
      await db.put('topics', { id: uid(), courseId: course.id, title, order: topics.length });
      route();
    },
  });
}

async function viewAula(id) {
  setTab('aulas');
  const t = await db.get('topics', id);
  if (!t) return go('#/aulas');
  const [ms, qs] = await Promise.all([db.by('micros', 'topicId', id), db.by('questions', 'topicId', id)]);
  const i = topics.findIndex((x) => x.id === id);
  const prev = topics[i - 1], next = topics[i + 1];
  const common = {
    back: () => go('#/aulas'),
    gen: async () => {
      const src = $('t-src')?.value.trim();
      if (src !== undefined && src !== (t.sourceText || '')) { t.sourceText = src; t.sourceName = t.sourceName || 'texto colado'; await db.put('topics', t); }
      gen.add([id]);
    },
    srcfile: async (el) => {
      const f = el.files[0]; if (!f) return;
      $('src-st').textContent = 'Lendo…';
      try {
        const { pages } = await extract(f, (p) => { $('src-st').textContent = `Lendo… ${Math.round(p * 100)}%`; });
        t.sourceText = pages.map((p) => p.text).join('\n\n').slice(0, 60000); t.sourceName = f.name;
        await db.put('topics', t);
        $('t-src').value = t.sourceText;
        $('src-st').textContent = `${f.name}: ${t.sourceText.split(/\s+/).length} palavras.`;
      } catch (e) { $('src-st').textContent = 'Não consegui ler: ' + e.message; }
    },
    deltopic: async () => {
      if (!confirm(`Excluir o tópico "${t.title}" com a aula, as micro-aulas e as questões?`)) return;
      await db.delMany('micros', ms.map((m) => m.id));
      await db.delMany('questions', qs.map((q) => q.id));
      await db.del('topics', id);
      go('#/aulas');
    },
  };
  const top = `<button class="back" data-act="back">‹ Aulas</button>`;
  if (!t.lesson || gen.id === id || t.gen) {
    render(`${top}
      <h1>${esc(t.title)}</h1>
      ${gen.id === id ? `<div class="card">${topicStatus(t)}<p class="muted">Mantenha o app aberto. Se sair, a geração recomeça quando você voltar.</p></div>`
      : t.gen?.state === 'queued' ? '<div class="card"><p>Na fila de geração…</p></div>'
      : `${t.gen?.state === 'error' ? `<div class="card warn">${esc(t.gen.error)}</div>` : ''}
        <div class="card form">
          <b>Material de apoio <span class="muted">(opcional)</span></b>
          <p class="muted">Com material, a aula segue o seu conteúdo. Sem material, a IA ensina pelo conhecimento consagrado do assunto.</p>
          <textarea id="t-src" rows="5" placeholder="Cole aqui um trecho da apostila ou do livro">${esc(t.sourceText || '')}</textarea>
          <label class="btn ghost file">Enviar PDF, PPTX ou TXT<input type="file" accept=".pdf,.pptx,.txt,.md" data-change="srcfile" hidden></label>
          <p class="muted small" id="src-st">${t.sourceName ? esc(t.sourceName) : ''}</p>
          <button class="btn primary" data-act="gen">${t.gen?.state === 'error' ? 'Tentar de novo' : 'Gerar aula, micro-aulas e questões'}</button>
        </div>`}
      <button class="btn ghost danger small" data-act="deltopic">Excluir tópico</button>`, common);
    return;
  }
  const L = t.lesson;
  render(`${top}
    <article class="lesson">
      <p class="kicker">Tópico ${i + 1} de ${topics.length} · ${minutes(L)} min de leitura</p>
      <h1>${esc(t.title)}</h1>
      ${lessonHtml(L)}
    </article>
    <div class="card done">
      ${t.readAt ? `<p>✓ Lida em ${new Date(t.readAt).toLocaleDateString('pt-BR')}.</p>` : '<button class="btn primary wide" data-act="read">Terminei de ler</button>'}
      <button class="btn wide" data-act="practice">Revisar as ${ms.length} micro-aulas deste tópico</button>
      <div class="row between">${prev ? `<a class="link" href="#/aula/${esc(prev.id)}">‹ ${esc(prev.title)}</a>` : '<span></span>'}${next ? `<a class="link" href="#/aula/${esc(next.id)}">${esc(next.title)} ›</a>` : ''}</div>
    </div>
    <details class="card sub"><summary>Mais opções</summary>
      <p class="muted">${ms.length} micro-aulas · ${qs.length} questões${t.sourceName ? ` · material: ${esc(t.sourceName)}` : ' · sem material (conhecimento geral da IA)'}</p>
      <button class="btn small" data-act="regen">Gerar de novo</button>
      <button class="btn small ghost danger" data-act="deltopic">Excluir tópico</button>
    </details>`, {
    ...common,
    toc: (el) => document.getElementById(el.dataset.id)?.scrollIntoView({ behavior: 'smooth' }),
    read: async () => { t.readAt = Date.now(); await db.put('topics', t); await db.put('log', { type: 'read', ts: Date.now(), courseId: t.courseId, topicId: id, min: minutes(L) }); toast('Boa! As micro-aulas deste tópico já estão na sua revisão.'); viewAula(id); },
    practice: () => go('#/micro/' + id),
    regen: () => { if (confirm('Gerar de novo substitui a aula, as micro-aulas e as questões deste tópico (e o histórico de revisão delas). Continuar?')) gen.add([id]); },
  }, false);
}

// ---------- MICRO-AULAS (lembrar: pergunta → resposta → nota) ----------
async function viewMicro(topicId) {
  setTab('micro');
  const all = course ? await db.by('micros', 'courseId', course.id) : [];
  const now = Date.now();
  const tName = Object.fromEntries(topics.map((t) => [t.id, t.title]));
  if (!topicId) {
    const due = all.filter((m) => m.due <= now);
    const reviewed = all.filter((m) => m.state !== 'new');
    const ret = reviewed.length ? reviewed.reduce((a, m) => a + retrievability(m, now), 0) / reviewed.length : null;
    const byT = topics.map((t) => ({ t, n: all.filter((m) => m.topicId === t.id).length, d: due.filter((m) => m.topicId === t.id).length })).filter((x) => x.n);
    render(`
      <h1>Micro-aulas</h1>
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
    <div class="micros">${ms.map((m) => `<div class="card micro"><b>${esc(m.title)}</b><ul>${(m.points || []).map((p) => `<li>${inline(p)}</li>`).join('')}</ul></div>`).join('')}</div>`, {
    back: () => go('#/micro'),
    start: () => review(shuffle(ms)),
  });

}

// Sessão de revisão: mostra a pergunta; o aluno tenta lembrar; revela a micro-aula e dá a nota.
function review(deck) {
  setTab('micro');
  let shown = false, done = 0, t0 = Date.now();
  const tName = Object.fromEntries(topics.map((t) => [t.id, t.title]));
  const draw = () => {
    const m = deck[0];
    if (!m) {
      render(`<div class="card hero"><p class="big">✓</p><p>${done} micro-aula(s) revisada(s).</p><a class="btn primary wide" href="#/micro">Voltar</a></div>`);
      return;
    }
    render(`
      <div class="row between"><button class="back" data-act="quit">‹ Sair</button><span class="muted small">${deck.length} restante(s)</span></div>
      <div class="card flash">
        <p class="kicker">${esc(tName[m.topicId] || '')}</p>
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
        const upd = schedule(m, +el.dataset.g, now);
        await db.put('micros', upd);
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
  render(`
    <h1>Simulados</h1>
    ${qs.length ? `<div class="card form">
      <p class="muted">${qs.length} questões de ${withQ.length} tópico(s). As questões são sorteadas entre os tópicos escolhidos.</p>
      <div class="grid2">
        <label>Questões<select id="s-n">${[5, 10, 20, 30, 50].filter((n, i) => i === 0 || n <= Math.max(qs.length, 10)).map((n) => `<option ${n === Math.min(20, qs.length >= 20 ? 20 : 10) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>Cronômetro<select id="s-time"><option value="1">${course.secs} s por questão</option><option value="0">Sem cronômetro</option></select></label>
      </div>
      <details class="sub"><summary>Tópicos (${withQ.length})</summary>${withQ.map((t) => `<label class="check"><input type="checkbox" class="s-top" value="${esc(t.id)}" checked> ${esc(t.title)}</label>`).join('')}</details>
      <button class="btn primary wide" data-act="start">Começar simulado</button>
    </div>` : '<div class="card"><p>Os simulados usam as questões geradas com as aulas. Gere a primeira aula para começar.</p><a class="btn primary" href="#/aulas">Ir para as aulas</a></div>'}
    ${attempts.length ? `<h2>Histórico</h2><ul class="list">${attempts.slice(0, 20).map((a) => `<li><a class="trow" href="#/resultado/${esc(a.id)}"><span class="tt"><b>${Math.round(100 * a.right / a.total)}% · ${a.right}/${a.total}</b><span class="st">${new Date(a.ts).toLocaleDateString('pt-BR')} · ${Math.round(a.secs / 60)} min</span></span><span class="chev">›</span></a></li>`).join('')}</ul>` : ''}`, {
    start: () => {
      const chosen = new Set([...document.querySelectorAll('.s-top:checked')].map((x) => x.value));
      const pool = qs.filter((q) => chosen.has(q.topicId));
      if (!pool.length) return toast('Escolha pelo menos um tópico.');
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
      <div class="row between"><button class="back" data-act="quit">‹ Sair</button><span class="muted small">${s.i + 1} de ${s.qs.length}</span>${s.timed ? '<span class="clock" id="clock"></span>' : ''}</div>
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
      quit: () => { if (confirm('Sair do simulado? As respostas não serão salvas.')) { sim = null; go('#/simulados'); } },
      ans: (el) => { s.answers[q.id] = +el.dataset.j; draw(); },
      prev: () => { s.i--; draw(); },
      next: () => { s.i++; draw(); },
      finish: async () => {
        const blank = s.qs.filter((x) => s.answers[x.id] === undefined).length;
        if (blank && !confirm(`${blank} questão(ões) em branco. Finalizar mesmo assim?`)) return;
        clearInterval(tick);
        const byTopic = {};
        for (const x of s.qs) { const b = (byTopic[x.topicId] ||= { r: 0, n: 0 }); b.n++; if (s.answers[x.id] === x.correct) b.r++; }
        const a = { id: uid(), courseId: course.id, ts: Date.now(), total: s.qs.length, right: s.qs.filter((x) => s.answers[x.id] === x.correct).length, secs: Math.round((Date.now() - s.start) / 1000), byTopic, items: s.qs.map((x) => ({ q: x, pick: s.answers[x.id] ?? null })) };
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
    <div class="card hero"><p class="big">${Math.round(100 * a.right / a.total)}%</p><p>${a.right} de ${a.total} certas · ${Math.floor(a.secs / 60)} min ${a.secs % 60} s</p></div>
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
  render(`
    <h1>Progresso</h1>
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
    </div>`);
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
      <p class="muted small">Crie em console.anthropic.com → API Keys. Fica só neste aparelho.</p>
      <label>Modelo<select id="m">${MODELS.map(([v, l]) => `<option value="${v}" ${v === s.model ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <div class="row"><button class="btn primary" data-act="save">Salvar</button><button class="btn" data-act="test">Testar chave</button></div>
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
    importold: async () => { const n = await importOld(); toast(`${n} curso(s) importado(s).`); go('#/aulas'); },
    wipe: async () => { if (!confirm('Apagar todos os cursos, aulas e progresso deste aparelho?')) return; for (const st of db.stores) await db.clear(st); settings.set({ course: '' }); go('#/novo'); },
  });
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
    if (name === 'simulados') return await viewSimulados();
    if (name === 'sim') return viewSim();
    if (name === 'resultado') return await viewResult(arg);
    if (name === 'progresso') return await viewProgress();
    return await viewMicro(name === 'micro' ? arg : undefined);
  } catch (e) {
    console.error(e);
    render(`<div class="card warn">Erro: ${esc(e.message)}</div><a class="btn" href="#/">Início</a>`);
  }
}
window.addEventListener('hashchange', route);

(async function init() {
  // Gerações interrompidas quando o app fechou voltam para a fila.
  const stuck = (await db.all('topics')).filter((t) => t.gen?.state === 'running');
  for (const t of stuck) { t.gen = { state: 'queued' }; await db.put('topics', t); }
  navigator.storage?.persist?.();
  await route();
  if ((await db.all('topics')).some((t) => t.gen?.state === 'queued')) gen.run();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    });
    // Versão nova: recarrega, mas não no meio de uma revisão ou simulado.
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !sim && !document.querySelector('.flash')) location.reload(); });
  }
})();
