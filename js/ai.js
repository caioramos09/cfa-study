// IA (Claude): aula completa, micro-aulas, questões e sugestão de tópicos.
import Anthropic from '../vendor/anthropic.mjs';
import { settings, uid } from './store.js';
import { serverOn, serverGenerate, ServerDrop } from './server.js';

export const MODELS = [
  ['claude-opus-5-5', 'Opus 5.5 · melhor qualidade'],
  ['claude-sonnet-5-5', 'Sonnet 5.5 · mais rápido e barato'],
  ['claude-haiku-5-5', 'Haiku 5.5 · o mais barato'],
];
const LANGS = { pt: 'Brazilian Portuguese', en: 'English', es: 'Spanish' };

function client() {
  return new Anthropic({ apiKey: settings.get().apiKey, dangerouslyAllowBrowser: true, maxRetries: 3, timeout: 10 * 60 * 1000 });
}

function friendly(e, got, t0) {
  const when = ` (caiu após ${Math.round((Date.now() - t0) / 1000)} s, ${got} caracteres recebidos)`;
  if (e instanceof Anthropic.AuthenticationError) return 'Chave da API inválida. Confira nos ajustes.';
  if (e instanceof Anthropic.PermissionDeniedError) return 'Sua chave não tem acesso a este modelo.';
  if (e instanceof Anthropic.RateLimitError) return 'Limite de uso da API atingido. Tente de novo em alguns minutos.';
  if (e instanceof Anthropic.BadRequestError) return 'A API recusou o pedido: ' + (e.message || '').slice(0, 200);
  if (e instanceof Anthropic.APIConnectionError || e instanceof TypeError || /load failed|failed to fetch|network/i.test(e.message || '')) {
    return 'Sem conexão com a IA' + when + '. Acontece se o app sai da tela durante a geração; ela recomeça quando você voltar.';
  }
  if (e instanceof Anthropic.APIError) return `Erro da API (${e.status}): ${(e.message || '').slice(0, 200)}`;
  return e.message || String(e);
}

// Chamada com resposta estruturada (JSON), em streaming, com troca automática de modelo (exceto Haiku).
// Com o servidor conectado, o pedido roda lá (continua mesmo com o app fechado); jobId evita gerar duas vezes.
async function call({ system, user, schema, maxTokens = 24000, effort = 'medium', onText, jobId, model }) {
  const s = { ...settings.get() };
  if (model) s.model = model;
  const body = { model: s.model, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }], output_config: { effort, format: { type: 'json_schema', schema } } };
  const haiku = s.model.startsWith('claude-haiku');
  if (serverOn()) {
    let out;
    try {
      out = await serverGenerate(jobId || uid(), haiku ? body : { ...body, fallbacks: 'default' }, haiku ? [] : ['server-side-fallback-2026-07-01'], onText);
    } catch (e) {
      if (e instanceof ServerDrop) throw e;
      throw new Error(e.message);
    }
    if (out.stop === 'refusal') throw new Error('O modelo recusou este pedido.');
    if (out.stop === 'max_tokens') throw new Error('A resposta ficou longa demais e foi cortada. Tente de novo.');
    return JSON.parse(out.text);
  }
  if (!s.apiKey) throw new Error('Coloque sua chave da API nos ajustes (engrenagem no topo).');
  const t0 = Date.now();
  let got = 0;
  try {
    const c = client();
    const stream = haiku
      ? c.messages.stream(body)
      : c.beta.messages.stream({ ...body, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
    stream.on('text', (_, snap) => { got = snap.length; onText?.(got); });
    const msg = await stream.finalMessage();
    if (msg.stop_reason === 'refusal') throw new Error('O modelo recusou este pedido.');
    if (msg.stop_reason === 'max_tokens') throw new Error('A resposta ficou longa demais e foi cortada. Tente de novo.');
    return JSON.parse(msg.content.filter((b) => b.type === 'text').map((b) => b.text).join(''));
  } catch (e) {
    throw new Error(friendly(e, got, t0));
  }
}

const DATED_RULE = 'true when the item depends on figures or rules that change over time (rates, brackets, limits, thresholds, recent regulation); false otherwise.';
const SOURCE_RULE = 'where this comes from in the source material, as precisely as the material allows (e.g. "Reading 31, p. 214" or the section heading); an empty string when there is no source material. Never invent page numbers.';
const S = (props, extra = {}) => ({ type: 'object', additionalProperties: false, required: Object.keys(props), properties: props, ...extra });
const str = { type: 'string' };
const strs = { type: 'array', items: str };

const BLOCK = S({ kind: { type: 'string', enum: ['p', 'list', 'example', 'formula', 'note'] }, text: str, items: strs, latex: str });
const LESSON_SCHEMA = S({
  summary: str,
  sections: { type: 'array', items: S({ heading: str, blocks: { type: 'array', items: BLOCK } }) },
  key_points: strs,
  common_mistakes: strs,
});

function context(course, topic, all) {
  const src = topic.sourceText?.trim()
    ? `Base everything on this source material (you may add standard knowledge only to clarify, never to contradict it):\n<source name="${topic.sourceName || 'material'}">\n${topic.sourceText.slice(0, 60000)}\n</source>`
    : 'There is no source material: write from well-established, mainstream knowledge of the subject. Prefer consensus views; when something is debated, say so and name the school or author. Do not invent quotations, page numbers or references.';
  const lessonHint = topic.lesson?.key_points?.length ? `\nKey points of this topic's lesson (stay consistent with them): ${topic.lesson.key_points.join(' | ')}` : '';
  return `Course: "${course.name}".${course.style ? ` Notes from the learner: ${course.style}.` : ''}${lessonHint}
Topic of this unit: "${topic.title}".
Other topics of the course (for scope; do not cover them here): ${all.filter((t) => t.id !== topic.id).map((t) => t.title).join('; ') || 'none'}.
${src}

Figures and rules that change over time (tax rates and brackets, contribution limits, legal thresholds, regulatory rules — above all Brazilian legislation such as IR, come-cotas, PGBL/VGBL, fund taxation and the tax reform): write the reference year explicitly ("vigente em 2025") and never present an uncertain number as certain; if unsure of the current value, teach the rule and say the value must be checked.
Write everything in ${LANGS[course.lang] || LANGS.pt}. Use **bold** for key terms. Write math inline as \\( ... \\) (LaTeX), never as plain text formulas.`;
}

// Aula completa: ensina do zero ao nível de prova.
export async function generateLesson(course, topic, all, onProgress, jobId) {
  return call({
    system: `You are an outstanding teacher writing the complete lesson of one topic of a course, for a learner preparing for an exam. Teach from the foundations to exam level, as a great textbook chapter would, but tighter. Rules:
- "summary": 2-3 sentences: what this topic is and why it matters.
- "sections": 4-8 sections in a logical teaching order. Each has a clear "heading" and "blocks":
  - "p": a paragraph (3-6 sentences) in "text";
  - "list": bullet points in "items" (short), with an optional lead-in in "text";
  - "example": a worked example or concrete case in "text", step by step;
  - "formula": a key formula in "latex" (LaTeX, no $ delimiters), with what each symbol means in "text";
  - "note": a warning, intuition or exam tip in "text".
  Unused fields are empty strings or empty arrays.
- Aim for 1,500 to 2,500 words in total. Prefer explanation, intuition and examples over lists.
- "key_points": 5-8 one-sentence takeaways. "common_mistakes": 3-6 mistakes learners and exams exploit.`,
    user: context(course, topic, all),
    schema: LESSON_SCHEMA,
    onText: onProgress && ((n) => onProgress(Math.min(0.97, n / 16000))),
    jobId,
  });
}

// Micro-aulas: ideias curtas para lembrar (revisão de quem já estudou). Não precisam da aula completa.
export async function generateMicros(course, topic, all, onProgress, jobId) {
  const data = await call({
    system: `You create micro-lessons for REVIEW: the learner has already studied this topic and needs to remember it for the exam.
- Each micro-lesson is one learning objective of the exam.
- "micros": 8-14 micro-lessons covering the most testable ideas of the topic, from the most important to the least. Each is about ONE idea: "title" (short); "points": 2-4 bullets of at most 25 words each, dense and exam-oriented (definitions, rules, numbers, exceptions, formulas); "question": a recall question that makes the learner retrieve that idea from memory (not yes/no); "answer": a precise answer in 1-3 sentences; "source": ${SOURCE_RULE} "dated": ${DATED_RULE}`,
    user: context(course, topic, all),
    schema: S({ micros: { type: 'array', items: S({ title: str, points: strs, question: str, answer: str, source: str, dated: { type: 'boolean' } }) } }),
    maxTokens: 12000,
    onText: onProgress && ((k) => onProgress(Math.min(0.97, k / 8000))),
    jobId,
  });
  return (data.micros || []).filter((m) => m.question && m.answer);
}

// Questões no estilo da prova, para os simulados.
export async function generateQuestions(course, topic, all, onProgress, jobId, likely = false) {
  const n = Math.min(5, Math.max(3, +course.options || 4));
  const data = await call({
    system: `You write exam-style multiple-choice questions on one topic.${likely ? `
FOCUS: the questions MOST LIKELY to appear on this exam for this topic. Pick the high-yield concepts this exam tests every time (core definitions, the most-used formulas, classic case situations, frequent traps), in the way this exam usually asks them. Avoid trivia and rare edge cases. Also fill "why": one sentence on why this is likely to be tested.` : ''}
- "questions": ${likely ? '8-10' : '10-15'} questions: "stem" (a short client case or scenario when useful), exactly ${n} "options" without letter prefixes, "correct" = 0-based index, "explanation" of why the right answer is right and each distractor is wrong, "difficulty". Distractors must reflect real mistakes. Vary the position of the correct answer. Mix easy, medium and hard. Include calculations when the topic has formulas. "source": ${SOURCE_RULE} "dated": ${DATED_RULE}`,
    user: context(course, topic, all),
    schema: S({ questions: { type: 'array', items: S({ stem: str, options: strs, correct: { type: 'integer' }, explanation: str, difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] }, source: str, dated: { type: 'boolean' }, ...(likely ? { why: str } : {}) }) } }),
    maxTokens: 16000,
    onText: onProgress && ((k) => onProgress(Math.min(0.97, k / 11000))),
    jobId,
  });
  return (data.questions || []).filter((q) => Array.isArray(q.options) && q.options.length >= 2 && q.correct >= 0 && q.correct < q.options.length);
}

export async function testKey() {
  await call({ system: 'Return ok = true.', user: 'ok?', schema: S({ ok: { type: 'boolean' } }), maxTokens: 300, effort: 'low' });
}

// Tópicos sugeridos para um curso (a partir do nome e, se houver, de um edital, ementa ou sumário).
export async function suggestTopics(name, text, lang) {
  const data = await call({
    system: `You design the study plan of a course. Return "topics": 6-20 topics in a sensible learning order, each a short title (max 60 characters) that could be one chapter. If a syllabus, table of contents or exam notice is given, follow it (chapters → topics; skip preface, index, appendices). Write the titles in ${LANGS[lang] || LANGS.pt}.`,
    user: `Course: "${name}".${text ? `\n\n<syllabus>\n${text.slice(0, 40000)}\n</syllabus>` : ''}`,
    schema: S({ topics: strs }),
    maxTokens: 4000,
    effort: 'low',
  });
  return (data.topics || []).map((t) => String(t).trim()).filter(Boolean).slice(0, 30);
}

// "Explicar de outro jeito": explicação curta de um item (questão ou objetivo), em 5 estilos.
export const EXPLAIN_MODES = [
  ['simples', 'Simples'],
  ['analogia', 'Com analogia'],
  ['zero', 'Do zero'],
  ['prova', 'Nível prova'],
  ['historia', 'Em história'],
];
const MODE_RULES = {
  simples: 'Explain it as simply as possible for a smart adult with no background: plain words, no jargon (or define it in passing), short sentences. 80-150 words.',
  analogia: 'Explain it with ONE concrete everyday analogy for adults (money at home, work, shopping, traffic...). Then map the analogy back to the concept precisely, saying where the analogy stops working. 100-170 words.',
  zero: 'Explain it from first principles: start from the most basic definitions and build step by step (numbered steps) until the answer follows logically. Show any calculation. 120-220 words.',
  prova: 'Explain it at expert, exam level: precise terms, the rule and its exceptions, how the exam tests it, the trap in the distractors and how to recognize it next time. 120-200 words.',
  historia: 'Turn it into a short, memorable story or scene with a character facing a real decision, where the concept is what decides the outcome. End with one line starting with "Para lembrar:" (translated to the output language). 120-200 words.',
};
export async function explainItem(course, topic, kind, item, mode, pick) {
  const s = settings.get();
  const lang = LANGS[course.lang] || LANGS.pt;
  const what = kind === 'q'
    ? `Exam question: ${item.stem}\nOptions:\n${item.options.map((o, i) => `${'ABCDE'[i]}) ${o}`).join('\n')}\nCorrect answer: ${'ABCDE'[item.correct]}) ${item.options[item.correct]}${pick != null && pick !== item.correct ? `\nThe learner chose: ${'ABCDE'[pick]}) ${item.options[pick]} (wrong; address why that choice is tempting and wrong)` : ''}\nOfficial explanation: ${item.explanation}`
    : `Learning objective: ${item.title}\nKey points: ${(item.points || []).join(' | ')}\nRecall question: ${item.question}\nAnswer: ${item.answer}`;
  const data = await call({
    system: `You are a great tutor helping a learner who did not get this item. ${MODE_RULES[mode] || MODE_RULES.simples}
Write in ${lang}. Plain paragraphs separated by blank lines (or a short numbered list when steps help). Use **bold** for the key term. Math inline as \\( ... \\). Do not repeat the question. Be accurate; do not invent facts or rules.`,
    user: `Course: "${course.name}". Topic: "${topic?.title || ''}".\n${what}`,
    schema: S({ text: str }),
    maxTokens: 1500,
    effort: 'low',
    model: s.model.startsWith('claude-haiku') ? s.model : 'claude-sonnet-5-5',
  });
  return String(data.text || '').trim();
}

// Dúvidas mais comuns do módulo (o que confunde quem estuda e o que a prova explora).
export async function generateFaq(course, topic, all, onProgress, jobId) {
  const data = await call({
    system: `You anticipate and resolve the most common doubts learners have about one exam topic, before they get stuck.
- "faq": 6-10 items, from the most frequent to the least. "q": the doubt as a learner would actually phrase it (confusions between similar concepts, "when do I use X vs Y", counter-intuitive rules, frequent calculation errors). "a": a clear, correct answer in 2-5 sentences, with a short example or formula when it helps.`,
    user: context(course, topic, all),
    schema: S({ faq: { type: 'array', items: S({ q: str, a: str }) } }),
    maxTokens: 8000,
    onText: onProgress && ((k) => onProgress(Math.min(0.97, k / 5000))),
    jobId,
  });
  return (data.faq || []).filter((x) => x.q && x.a);
}

// Resumo de 1 página do módulo, para revisar na véspera ou imprimir.
export async function generateSheet(course, topic, all, onProgress, jobId) {
  return call({
    system: `You write a ONE-PAGE revision sheet of one exam topic (the page a top student would bring to read on the eve of the exam).
- "summary": 1-2 sentences.
- "sections": 3-6 blocks, each with a short "heading" and 2-5 dense "bullets" (max 22 words each): definitions, rules, numbers, exceptions.
- "formulas": the essential formulas ("latex" without $ delimiters, "meaning" of the symbols in one line); empty array if the topic has none.
- "traps": 3-5 classic exam traps, one line each.
- "example": one compact worked example or mini-case (3-6 lines).
Total about 350-600 words. No filler.`,
    user: context(course, topic, all),
    schema: S({ summary: str, sections: { type: 'array', items: S({ heading: str, bullets: strs }) }, formulas: { type: 'array', items: S({ latex: str, meaning: str }) }, traps: strs, example: str }),
    maxTokens: 8000,
    onText: onProgress && ((k) => onProgress(Math.min(0.97, k / 4500))),
    jobId,
  });
}

// "Reportar erro": o aluno diz o que está errado; a IA confere e devolve o item corrigido (ou explica por que já estava certo).
export async function fixItem(course, topic, kind, item, complaint) {
  const lang = LANGS[course.lang] || LANGS.pt;
  const q = kind === 'q';
  const n = q ? item.options.length : 0;
  const shown = q
    ? JSON.stringify({ stem: item.stem, options: item.options, correct: item.correct, explanation: item.explanation, source: item.source || '' })
    : JSON.stringify({ title: item.title, points: item.points, question: item.question, answer: item.answer, source: item.source || '' });
  const fields = q
    ? { stem: str, options: strs, correct: { type: 'integer' }, explanation: str }
    : { title: str, points: strs, question: str, answer: str };
  const data = await call({
    system: `You review one study item (${q ? 'an exam multiple-choice question' : 'a learning objective / flashcard'}) that a learner reported as wrong. Check it carefully against well-established knowledge of the subject${topic?.sourceText ? ' and the source material' : ''}.
- If the item has an error (fact, number, outdated rule, wrong answer key, ambiguous wording), fix it: "changed" = true and return the full corrected item.
- If the item is correct and the report is a misunderstanding, "changed" = false and return the item unchanged.
- "note": 1-3 sentences to the learner, in ${lang}: what was wrong and what changed, or why the item was already right.
- For figures or rules that change over time, state the reference year ("vigente em 2025"); if you cannot be sure of the current value, say so in "note" and phrase the item so it teaches the rule without asserting an uncertain number. "dated": ${DATED_RULE}
${q ? `- Keep exactly ${n} "options" without letter prefixes; "correct" is the 0-based index.` : ''}
- Write in ${lang}. **bold** for key terms; math inline as \\( ... \\).`,
    user: `Course: "${course.name}". Topic: "${topic?.title || ''}".${topic?.sourceText ? `\n<source name="${topic.sourceName || 'material'}">\n${topic.sourceText.slice(0, 30000)}\n</source>` : ''}\nItem: ${shown}\nLearner's report: ${complaint}`,
    schema: S({ changed: { type: 'boolean' }, note: str, ...fields, source: str, dated: { type: 'boolean' } }),
    maxTokens: 4000,
    effort: 'medium',
  });
  if (q && !(Array.isArray(data.options) && data.options.length >= 2 && data.correct >= 0 && data.correct < data.options.length)) throw new Error('A correção veio incompleta. Tente de novo.');
  if (!q && !(data.question && data.answer)) throw new Error('A correção veio incompleta. Tente de novo.');
  return data;
}

// Tutor socrático: uma pergunta por vez; erro → dica e nova pergunta; lacuna confirmada → objetivo novo.
export async function tutorTurn(course, topic, all, objectives, turns, finish = false) {
  const lang = LANGS[course.lang] || LANGS.pt;
  const transcript = turns.map((t) => `${t.role === 'tutor' ? 'TUTOR' : 'LEARNER'}: ${t.text}`).join('\n') || '(no turns yet: open the session)';
  const asked = turns.filter((t) => t.role === 'tutor' && t.q).length;
  return call({
    system: `You are a Socratic private tutor for ONE exam topic. You teach by asking, one question at a time, until the learner masters the topic.
Rules:
- Ask exactly ONE question per turn, short and concrete (concept, application, mini-case or calculation). Start from the most important ideas; go deeper as the learner gets things right; return to points they missed.
- Evaluate the learner's last answer: "verdict" = correct | partial | wrong ("none" only on the opening turn). "feedback": 1-3 sentences: confirm what was right and correct what was wrong. On a wrong or partial answer, do NOT give the full answer at once: give a hint and ask a simpler or guiding question about the same point. If the learner fails the same point twice (or says they don't know), explain it briefly in "feedback" and move on.
- When the learner shows a real gap (wrong twice, or "don't know"), fill "gap" (has = true) with a review card for that point: "title", 2-4 "points", a recall "question" and its "answer". Otherwise has = false and the other gap fields are empty.
- Finish ("done" = true, "question" empty) when the learner has answered well the main ideas (usually after 6-12 questions), or when asked to finish. Then "summary": 2-4 sentences on what they master and what to review.
- Figures that change over time: state the reference year. Never invent rules.
- Write in ${lang}, warm and direct, adult to adult. **bold** for key terms; math inline as \\( ... \\).`,
    user: `${context(course, topic, all)}

Objectives of this topic (to probe): ${objectives.slice(0, 30).join(' | ') || '(none yet: use the core ideas of the topic)'}
Questions asked so far: ${asked}.
Transcript:
${transcript}
${finish ? '\nThe learner asked to FINISH NOW: evaluate the last answer if any, set done = true and write the summary.' : '\nWrite the next tutor turn.'}`,
    schema: S({ feedback: str, verdict: { type: 'string', enum: ['none', 'correct', 'partial', 'wrong'] }, question: str, done: { type: 'boolean' }, summary: str, gap: S({ has: { type: 'boolean' }, title: str, points: strs, question: str, answer: str }) }),
    maxTokens: 2500,
    effort: 'low',
    model: settings.get().model.startsWith('claude-haiku') ? settings.get().model : 'claude-sonnet-5-5',
  });
}
