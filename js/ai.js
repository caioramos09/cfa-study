// Geração da micro-aula, flashcards e questões de cada bloco via API do Claude.
import Anthropic from '../vendor/anthropic.mjs';
import { settings } from './db.js';
import { topicName, LANGS } from './topics.js';

export const MODELS = [
  ['claude-opus-5-5', 'Opus 5.5: melhor qualidade (~US$ 0,08/bloco)'],
  ['claude-sonnet-5-5', 'Sonnet 5.5: equilíbrio (~US$ 0,04/bloco)'],
  ['claude-haiku-5-5', 'Haiku 5.5: mais barato (~US$ 0,003/bloco)'],
];

const MCQ_ITEM = {
  type: 'object', additionalProperties: false, required: ['stem', 'options', 'correct', 'explanation', 'difficulty', 'lo'],
  properties: {
    lo: { type: 'integer' },
    stem: { type: 'string' },
    options: { type: 'array', items: { type: 'string' } },
    correct: { type: 'integer' },
    explanation: { type: 'string' },
    difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
  },
};
// Certo/errado: uma afirmação por item; vira options ['Certo', 'Errado'] ao salvar.
const TF_ITEM = {
  type: 'object', additionalProperties: false, required: ['stem', 'answer', 'explanation', 'difficulty', 'lo'],
  properties: {
    lo: { type: 'integer' },
    stem: { type: 'string' },
    answer: { type: 'boolean' },
    explanation: { type: 'string' },
    difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
  },
};

const ESSAY_ITEM = {
  type: 'object', additionalProperties: false, required: ['prompt', 'model_answer', 'rubric'],
  properties: {
    prompt: { type: 'string' },
    model_answer: { type: 'string' },
    rubric: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['criterion', 'points'], properties: { criterion: { type: 'string' }, points: { type: 'number' } } } },
  },
};
const SET_ITEM = {
  type: 'object', additionalProperties: false, required: ['vignette', 'questions'],
  properties: { vignette: { type: 'string' }, questions: { type: 'array', items: MCQ_ITEM } },
};
// Campos de questões conforme o formato da prova.
function questionProps(exam) {
  if (exam.format === 'tf') return { mcqs: { type: 'array', items: TF_ITEM } };
  if (exam.format === 'itemset') return { item_sets: { type: 'array', items: SET_ITEM } };
  if (exam.format === 'essay') return { mcqs: { type: 'array', items: MCQ_ITEM }, essays: { type: 'array', items: ESSAY_ITEM } };
  return { mcqs: { type: 'array', items: MCQ_ITEM } };
}

const schemaFor = (exam) => ({
  type: 'object',
  additionalProperties: false,
  required: ['title', 'intro', 'los', 'summary', 'key_concepts', 'formulas', 'exam_traps', 'mnemonic', 'recall_prompt', 'cards', ...Object.keys(questionProps(exam))],
  properties: {
    title: { type: 'string' },
    intro: { type: 'string' },
    los: { type: 'array', items: { type: 'string' } },
    summary: { type: 'array', items: { type: 'string' } },
    key_concepts: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['term', 'explanation'], properties: { term: { type: 'string' }, explanation: { type: 'string' } } },
    },
    formulas: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['name', 'formula', 'latex', 'variables'], properties: { name: { type: 'string' }, formula: { type: 'string' }, latex: { type: 'string' }, variables: { type: 'string' } } },
    },
    exam_traps: { type: 'array', items: { type: 'string' } },
    mnemonic: { type: 'string' },
    recall_prompt: { type: 'string' },
    cards: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['type', 'front', 'back', 'lo'],
        properties: { type: { type: 'string', enum: ['qa', 'cloze', 'formula'] }, front: { type: 'string' }, back: { type: 'string' }, lo: { type: 'integer' } },
      },
    },
    ...questionProps(exam),
  },
});

const CFA_HEAD = `You are a senior CFA charterholder and instructor who also applies evidence-based learning science (retrieval practice, spaced repetition, the minimum information principle, elaboration).

You turn one chunk of CFA curriculum material into a compact study unit. Rules:
- Ground everything in the provided source text. You may add standard CFA curriculum knowledge only to clarify, never to contradict the source.
- "title": a short descriptive title for this chunk.
- "intro": a 2-4 sentence plain-language introduction to the chunk's subject and why it matters, shown before the pre-test questions. Give context and motivation, not the answers to the mcqs.
- "los": the Learning Outcome Statements covered (quote them if present in the text, otherwise infer them in CFA style: "describe...", "calculate...", "compare...").
- "summary": 5-10 dense bullet points a candidate must know. No filler.
- "key_concepts": the essential terms with precise one- or two-sentence explanations.
- "formulas": every formula in the chunk, written in plain text (e.g. "Modified duration = Macaulay duration / (1 + r/m)"), with variable definitions. Also give each formula in LaTeX in "latex" (math only, no $ delimiters, e.g. "D_{mod} = \\frac{D_{mac}}{1 + r/m}"). Empty array if none.
- "exam_traps": the specific mistakes and confusions the exam exploits for this content.
- "mnemonic": one memorable hook (acronym, analogy or story) for the hardest idea. Empty string if nothing fits.
- "recall_prompt": one open question asking the learner to explain the chunk's core idea from memory.
- "cards": 6-15 atomic flashcards. One fact per card. Prefer "why/how/compare" over trivia. Type "cloze" puts "____" in the front where the hidden answer goes; type "formula" asks for a formula or a quick calculation; type "qa" is a plain question.`;

const CFA_TAIL = '- Skip copyright notices, tables of contents and practice-problem answer keys as study content, but you may use practice problems as inspiration for mcqs.';
const GENERIC_TAIL = '- Skip copyright notices, tables of contents and answer keys as study content, but you may use practice problems as inspiration for mcqs.';

const styleNote = (exam) => (exam.style?.trim() ? `\n\nExam style, examining board and notes from the learner (follow them):\n${exam.style.trim()}` : '');

// Regras das questões conforme o formato. No CFA de 3 alternativas, a regra "mcqs" é o texto original.
function questionRules(exam, cfa) {
  const n = Math.min(5, Math.max(2, +exam.options || 4));
  const letters = ['A', 'B', 'C', 'D', 'E'].slice(0, n).join(', ');
  const options = `exactly ${n} options (${letters}) written WITHOUT letter prefixes, "correct" = 0-based index of the right option, and an explanation of why the correct answer is right AND why each distractor is wrong. Distractors must reflect real candidate errors (wrong sign, wrong formula, confusing similar concepts). Vary the position of the correct answer. Include calculation questions whenever the chunk has formulas.`;
  const mcq = cfa
    ? `- "mcqs": 4-8 questions in the exact CFA exam style: a stem (a short vignette when the content allows calculations), ${options}`
    : `- "mcqs": 4-8 questions in the style of this exam: a stem (a short scenario when the content allows calculations or application), ${options}`;
  if (exam.format === 'tf') return `- "mcqs": 4-8 items in the "true/false" (certo/errado) style of this exam: "stem" is one assertive statement (optionally preceded by a short context), "answer" = true if the statement is correct and false if it is wrong, and an explanation of why. Wrong statements must reflect real candidate errors (a changed word, number, exception or scope). Mix true and false statements roughly half and half.`;
  if (exam.format === 'itemset') return `- "item_sets": 1-2 item sets in the ${cfa ? 'exact CFA Level II' : 'case-based (item set) style of this exam'} style: "vignette" is a realistic case text of about 150-400 words built from this chunk's content (figures and small tables written as plain text when useful); "questions" are 3-6 questions answered from that vignette, each with a stem, ${options}`;
  if (exam.format === 'essay') return `${mcq}
- "essays": 1-2 constructed-response questions in the ${cfa ? 'CFA Level III' : 'open-answer style of this exam'} style: "prompt" is a short case followed by a direct task ("Determine...", "Justify...", "Calculate...", "Recommend..."); "model_answer" is what a top-scoring answer contains, concise; "rubric" lists 2-5 gradable criteria with their points (total usually 4-12).`;
  return mcq;
}

// Cada card e questão aponta o objetivo de aprendizagem que testa (mapa de domínio por objetivo).
const LO_RULE = '- Every card and every question has "lo": the 0-based index, in "los", of the learning outcome it tests. Cover every learning outcome with at least one card or question.';

// Prompt de sistema montado a partir da prova. CFA Level I (3 alternativas) gera o mesmo texto de antes.
function systemFor(exam) {
  const cfa = exam.kind === 'cfa';
  const head = cfa ? CFA_HEAD : `You are a senior instructor and exam-preparation specialist for the exam "${exam.name}", who also applies evidence-based learning science (retrieval practice, spaced repetition, the minimum information principle, elaboration).

You turn one chunk of study material for this exam into a compact study unit. Rules:
- Ground everything in the provided source text. You may add standard knowledge of the subject only to clarify, never to contradict the source.
- "title": a short descriptive title for this chunk.
- "intro": a 2-4 sentence plain-language introduction to the chunk's subject and why it matters, shown before the pre-test questions. Give context and motivation, not the answers to the mcqs.
- "los": the learning objectives covered (quote them if present in the text, otherwise infer them: "describe...", "calculate...", "compare...").
- "summary": 5-10 dense bullet points a candidate must know. No filler.
- "key_concepts": the essential terms with precise one- or two-sentence explanations.
- "formulas": every formula in the chunk, written in plain text, with variable definitions. Also give each formula in LaTeX in "latex" (math only, no $ delimiters, e.g. "D_{mod} = \\frac{D_{mac}}{1 + r/m}"). Empty array if none.
- "exam_traps": the specific mistakes and confusions the exam exploits for this content.
- "mnemonic": one memorable hook (acronym, analogy or story) for the hardest idea. Empty string if nothing fits.
- "recall_prompt": one open question asking the learner to explain the chunk's core idea from memory.
- "cards": 6-15 atomic flashcards. One fact per card. Prefer "why/how/compare" over trivia. Type "cloze" puts "____" in the front where the hidden answer goes; type "formula" asks for a formula or a quick calculation; type "qa" is a plain question.`;
  return `${head}\n${questionRules(exam, cfa)}\n${LO_RULE}\n${cfa ? CFA_TAIL : GENERIC_TAIL}${styleNote(exam)}`;
}

const LANG_NAMES = { en: 'English', pt: 'Brazilian Portuguese', es: 'Spanish' };
function langInstruction(exam) {
  if (exam.kind === 'cfa') {
    return exam.lang === 'pt'
      ? 'Write all output in Brazilian Portuguese, keeping CFA technical terms in English in parentheses on first use, e.g. "duração modificada (modified duration)".'
      : 'Write all output in English (the exam language).';
  }
  return `Write all output in ${LANG_NAMES[exam.lang] || LANG_NAMES.pt}.`;
}

// Com conta, a IA passa pelo servidor (a chave da Anthropic fica lá); sem conta, usa a chave deste aparelho.
export const aiReady = () => { const s = settings.get(); return !!(s.apiKey || s.acctToken); };
function client() {
  const s = settings.get();
  const base = { dangerouslyAllowBrowser: true, maxRetries: 3, timeout: 10 * 60 * 1000 };
  if (s.acctToken) return new Anthropic({ ...base, apiKey: s.acctToken, baseURL: s.acctServer + '/anthropic', defaultHeaders: { 'X-Session': s.acctToken } });
  return new Anthropic({ ...base, apiKey: s.apiKey });
}

const CONN = 'Sem conexão com a API';
const CONN_HINT = ' Acontece quando o app sai da tela ou a tela apaga durante a geração, ou quando a internet oscila. O app tenta de novo quando você voltar.';
const detail = (x) => { const m = String(x?.message || x || '').slice(0, 120); return m ? ` (detalhe: ${m})` : ''; };

function friendlyError(e) {
  if (e instanceof Anthropic.AuthenticationError) return 'Chave da API inválida. Confira em Ajustes.';
  if (e instanceof Anthropic.PermissionDeniedError) return 'Sua chave não tem acesso a este modelo.';
  if (e instanceof Anthropic.RateLimitError) return 'Limite de uso da API atingido. Tente de novo em alguns minutos.';
  if (e instanceof Anthropic.BadRequestError) return 'Requisição recusada pela API: ' + (e.message || '').slice(0, 200);
  if (e instanceof Anthropic.APIConnectionTimeoutError) return CONN + ' (tempo esgotado).' + CONN_HINT;
  if (e instanceof Anthropic.APIConnectionError) return CONN + detail(e.cause) + '.' + CONN_HINT;
  if (e instanceof Anthropic.APIError) return 'Erro da API (' + e.status + '): ' + (e.message || '').slice(0, 200);
  // Conexão caída no meio da resposta (o Safari chama de "Load failed").
  if (e instanceof TypeError || /load failed|network ?error|failed to fetch|connection was lost|aborted/i.test(e.message || '')) return CONN + detail(e) + '.' + CONN_HINT;
  return e.message || String(e);
}

// Progresso: avisa quantos caracteres da resposta já chegaram (streaming).
const watch = (stream, onText) => { if (onText) stream.on('text', (_, snapshot) => onText(snapshot.length)); return stream; };

async function call(params) {
  const s = settings.get();
  if (!aiReady()) throw new Error('Entre na sua conta ou coloque a chave da API em Ajustes.');
  const c = client();
  const model = params.model || s.model;
  const body = { model, max_tokens: params.max_tokens, system: params.system, messages: params.messages, output_config: params.output_config };
  // Para diagnosticar quedas: quanto tempo durou e quanto texto já tinha chegado.
  const t0 = Date.now();
  let got = 0;
  const onText = (n) => { got = n; params.onText?.(n); };
  try {
    let msg;
    if (model.startsWith('claude-haiku')) {
      msg = await watch(c.messages.stream(body), onText).finalMessage();
    } else {
      // Se o modelo principal recusar, a API refaz a requisição num modelo alternativo.
      msg = await watch(c.beta.messages.stream({ ...body, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }), onText).finalMessage();
    }
    if (msg.stop_reason === 'refusal') throw new Error('O modelo recusou processar este trecho.');
    if (msg.stop_reason === 'max_tokens') throw new Error('Resposta cortada por tamanho. Tente de novo.');
    const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    return { text, usage: msg.usage, model: msg.model };
  } catch (e) {
    const m = friendlyError(e);
    const when = ` [caiu após ${Math.round((Date.now() - t0) / 1000)} s, com ${got} caracteres recebidos]`;
    throw new Error(m.startsWith(CONN) ? m.replace('.' + CONN_HINT, when + '.' + CONN_HINT) : m);
  }
}

// Bloco "sem material": a IA escreve a partir do conhecimento consagrado do assunto (sem texto-fonte).
const NO_SOURCE = `There is no source document for this block. Write the study unit from well-established, mainstream knowledge of the subject, at the depth of a good university course. Prefer consensus views; when a point is debated, say so and name the tradition or author behind each view. Do not invent quotations, page numbers, dates or bibliographic details: if unsure, state the idea without attributing it to a specific passage.`;

// Tamanho típico da resposta de um bloco (caracteres de JSON), para estimar o progresso.
const EXPECTED_CHARS = { mcq: 14000, tf: 12000, itemset: 18000, essay: 17000 };

// Pedido de geração de um bloco (o mesmo para a chamada direta e para o lote no servidor).
function blockRequest(block, exam) {
  const user = block.kind === 'ai'
    ? `${exam.name} — topic: ${topicName(exam, block.topic)}.
Study unit: "${block.title.replace(/^\d+\.\s*/, '')}".
Scope: ${block.text}

${NO_SOURCE}

${langInstruction(exam)}`
    : `${exam.name} — topic: ${topicName(exam, block.topic)}.
Source document: "${block.docName}", ${block.kind === 'slides' ? 'slides' : 'pages'} ${block.pageFrom}-${block.pageTo}.

<source>
${block.text}
</source>

${langInstruction(exam)}`;
  return {
    max_tokens: 32000,
    system: systemFor(exam),
    messages: [{ role: 'user', content: user }],
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: schemaFor(exam) } },
  };
}

export async function generateBlock(block, exam, onProgress) {
  const { text, usage } = await call({
    ...blockRequest(block, exam),
    onText: onProgress && ((n) => onProgress(Math.min(0.97, n / (EXPECTED_CHARS[exam.format] || 14000)))),
  });
  return { data: parseBlock(text, exam), usage };
}

// Converte a resposta da IA nos dados do bloco (filtra questões inválidas e ajusta cada formato).
export function parseBlock(text, exam) {
  const data = JSON.parse(text);
  const okMcq = (q) => Array.isArray(q.options) && q.options.length >= 2 && q.correct >= 0 && q.correct < q.options.length;
  if (exam.format === 'tf') {
    data.mcqs = (data.mcqs || []).filter((q) => typeof q.answer === 'boolean')
      .map((q) => ({ stem: q.stem, options: ['Certo', 'Errado'], correct: q.answer ? 0 : 1, explanation: q.explanation, difficulty: q.difficulty, tf: true, lo: q.lo }));
  } else if (exam.format === 'itemset') {
    data.mcqs = (data.item_sets || []).flatMap((set, k) => (set.questions || []).filter(okMcq).map((q) => ({ ...q, vignette: set.vignette, setNo: k })));
  } else {
    data.mcqs = (data.mcqs || []).filter(okMcq);
  }
  if (exam.format === 'essay') {
    data.mcqs.push(...(data.essays || []).filter((e) => e.prompt && e.model_answer).map((e) => ({
      stem: e.prompt, options: [], correct: -1, explanation: e.model_answer, difficulty: 'hard', essay: true,
      rubric: (e.rubric || []).map((r) => ({ criterion: String(r.criterion), points: Math.max(0.5, +r.points || 1) })),
    })));
  }
  return data;
}

// ---------- Geração em lotes pelo servidor (Message Batches: metade do preço; não precisa do app aberto) ----------
async function acctFetch(path, opts = {}) {
  const s = settings.get();
  let res;
  try { res = await fetch(s.acctServer + '/anthropic' + path, { ...opts, headers: { 'X-Session': s.acctToken, 'anthropic-version': '2023-06-01', 'content-type': 'application/json', ...(opts.headers || {}) }, cache: 'no-store' }); } catch (e) {
    throw new Error(CONN + detail(e) + '.');
  }
  if (!res.ok) { const t = await res.text(); let m = t; try { m = JSON.parse(t).error?.message || JSON.parse(t).erro || t; } catch { /* texto puro */ } throw new Error(`Servidor (${res.status}): ${String(m).slice(0, 200)}`); }
  return res;
}
// items: [{ block, exam }] → id do lote.
export async function submitBatch(items) {
  const model = settings.get().model;
  const res = await acctFetch('/v1/messages/batches', { method: 'POST', body: JSON.stringify({ requests: items.map(({ block, exam }) => ({ custom_id: block.id, params: { model, ...blockRequest(block, exam) } })) }) });
  return (await res.json()).id;
}
// Estado do lote; quando terminou, devolve os resultados: [{ id, text } | { id, error }].
export async function batchResults(batchId) {
  const b = await (await acctFetch(`/v1/messages/batches/${encodeURIComponent(batchId)}`)).json();
  if (b.processing_status !== 'ended') return { ended: false, counts: b.request_counts };
  const lines = (await (await acctFetch(`/v1/messages/batches/${encodeURIComponent(batchId)}/results`)).text()).split('\n').filter(Boolean);
  return {
    ended: true,
    results: lines.map((l) => {
      const r = JSON.parse(l);
      if (r.result?.type !== 'succeeded') return { id: r.custom_id, error: r.result?.error?.error?.message || r.result?.error?.message || r.result?.type || 'erro' };
      const m = r.result.message;
      if (m.stop_reason === 'max_tokens') return { id: r.custom_id, error: 'Resposta cortada por tamanho. Tente de novo.' };
      if (m.stop_reason === 'refusal') return { id: r.custom_id, error: 'O modelo recusou processar este trecho.' };
      return { id: r.custom_id, text: m.content.filter((c) => c.type === 'text').map((c) => c.text).join('') };
    }),
  };
}

// Correção de dissertativa: compara com a resposta-modelo e pontua cada critério da rubrica.
const GRADE_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['criteria', 'feedback'],
  properties: {
    criteria: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['criterion', 'awarded', 'comment'], properties: { criterion: { type: 'string' }, awarded: { type: 'number' }, comment: { type: 'string' } } } },
    feedback: { type: 'string' },
  },
};

export async function gradeEssay(q, answer, exam) {
  const rubric = (q.rubric || []).map((r) => `- ${r.criterion} (max ${r.points} points)`).join('\n');
  const { text } = await call({
    max_tokens: 6000,
    system: `You are a strict but fair grader for the exam "${exam.name}". Grade the candidate's answer against the model answer and the rubric. For each rubric criterion, in the same order, award points from 0 to its maximum (halves allowed) and write one short, specific comment saying what was right, missing or wrong. Do not reward length, restating the question or content unrelated to the task. "feedback": two or three sentences on how to reach full marks. ${langInstruction(exam)}`,
    messages: [{ role: 'user', content: `<question>\n${q.stem}\n</question>\n<model_answer>\n${q.explanation}\n</model_answer>\n<rubric>\n${rubric}\n</rubric>\n<candidate_answer>\n${answer}\n</candidate_answer>` }],
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: GRADE_SCHEMA } },
  });
  const res = JSON.parse(text);
  const rows = (q.rubric || []).map((r, i) => ({ criterion: r.criterion, max: r.points, awarded: Math.min(r.points, Math.max(0, +res.criteria?.[i]?.awarded || 0)), comment: res.criteria?.[i]?.comment || '' }));
  return { rows, score: rows.reduce((a, r) => a + r.awarded, 0), max: rows.reduce((a, r) => a + r.max, 0), feedback: res.feedback || '' };
}

// Correção da recordação livre: compara o que o aluno lembrou com os pontos essenciais do bloco.
const RECALL_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['got', 'missed', 'errors', 'feedback'],
  properties: {
    got: { type: 'array', items: { type: 'string' } },
    missed: { type: 'array', items: { type: 'string' } },
    errors: { type: 'array', items: { type: 'string' } },
    feedback: { type: 'string' },
  },
};

export async function gradeRecall(lesson, answer, exam) {
  const points = [...(lesson.summary || []), ...(lesson.key_concepts || []).map((k) => `${k.term}: ${k.explanation}`)].map((x) => `- ${x}`).join('\n');
  const { text } = await call({
    max_tokens: 3000,
    system: `You compare a learner's free recall with the key points of a study unit. "got": the key points the learner recalled correctly (paraphrase is fine). "missed": the important key points they left out, most important first. "errors": factual mistakes in what they wrote (empty if none). One short line per item. "feedback": one or two specific, encouraging sentences on what to review next. ${langInstruction(exam)}`,
    messages: [{ role: 'user', content: `<key_points>\n${points}\n</key_points>\n<recall>\n${answer}\n</recall>` }],
    output_config: { effort: 'low', format: { type: 'json_schema', schema: RECALL_SCHEMA } },
  });
  return JSON.parse(text);
}

// "Reportar erro": revisa um card ou questão contra o material de origem e devolve a versão corrigida (ou confirma que está certo).
export async function fixItem(kind, item, note, block, exam) {
  const isQ = kind === 'question';
  const n = isQ ? item.options.length : 0;
  const schema = isQ
    ? { type: 'object', additionalProperties: false, required: ['verdict', 'reason', 'stem', 'options', 'correct', 'explanation'], properties: { verdict: { type: 'string', enum: ['corrected', 'correct_as_is'] }, reason: { type: 'string' }, stem: { type: 'string' }, options: { type: 'array', items: { type: 'string' } }, correct: { type: 'integer' }, explanation: { type: 'string' } } }
    : { type: 'object', additionalProperties: false, required: ['verdict', 'reason', 'front', 'back'], properties: { verdict: { type: 'string', enum: ['corrected', 'correct_as_is'] }, reason: { type: 'string' }, front: { type: 'string' }, back: { type: 'string' } } };
  const shown = isQ ? { stem: item.stem, options: item.options, correct: item.correct, explanation: item.explanation } : { front: item.front, back: item.back };
  const source = block?.kind === 'ai' ? `No source document; scope of the unit: ${block.text}` : `<source>\n${String(block?.text || '').slice(0, 12000)}\n</source>`;
  const { text } = await call({
    max_tokens: 4000,
    system: `You review one study ${isQ ? 'question' : 'flashcard'} for the exam "${exam.name}" against its source. If it has a problem (wrong answer key, factual error, ambiguous or unclear wording, answer not supported by the source), return a corrected version with verdict "corrected". If it is right, return verdict "correct_as_is" and repeat it unchanged. Keep the language and format${isQ ? `; keep exactly ${n} options without letter prefixes and "correct" as the 0-based index` : ''}. "reason": one short sentence for the learner explaining what was wrong or why it is right. ${langInstruction(exam)}`,
    messages: [{ role: 'user', content: `${source}\n\n<item>\n${JSON.stringify(shown)}\n</item>\n\nLearner's note: ${note || '(none)'}` }],
    output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
  });
  const r = JSON.parse(text);
  if (isQ && (!Array.isArray(r.options) || r.options.length !== n || !(r.correct >= 0 && r.correct < n))) throw new Error('A correção veio em formato inválido. Tente de novo.');
  return r;
}

// Variação de questão: mesma ideia, outros números/nomes/cenário, para não decorar o gabarito.
export async function varyQuestion(q, block, exam) {
  const n = q.options.length;
  const schema = { type: 'object', additionalProperties: false, required: ['stem', 'options', 'correct', 'explanation'], properties: { stem: { type: 'string' }, options: { type: 'array', items: { type: 'string' } }, correct: { type: 'integer' }, explanation: { type: 'string' } } };
  const source = block?.kind === 'ai' ? `Scope of the unit: ${block.text}` : `<source>\n${String(block?.text || '').slice(0, 12000)}\n</source>`;
  const { text } = await call({
    max_tokens: 4000,
    system: `You write a NEW variant of an exam question for "${exam.name}". It must test the same concept or skill but must not be answerable by memorizing the original: change the numbers, names, scenario or the direction of the question (e.g. ask for the input instead of the output). Keep the difficulty, the style of the exam and the facts of the source.${q.vignette ? ' Keep it answerable from the same case text (vignette) given below.' : ''} Exactly ${n} options without letter prefixes, "correct" = 0-based index (put it in a different position than the original when possible), and an explanation of why the right answer is right and each distractor is wrong. ${langInstruction(exam)}`,
    messages: [{ role: 'user', content: `${source}${q.vignette ? `\n\n<case>\n${q.vignette}\n</case>` : ''}\n\n<original>\n${JSON.stringify({ stem: q.stem, options: q.options, correct: q.correct, explanation: q.explanation })}\n</original>` }],
    output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
  });
  const r = JSON.parse(text);
  if (!Array.isArray(r.options) || r.options.length !== n || !(r.correct >= 0 && r.correct < n)) throw new Error('variação inválida');
  return r;
}

// "Criar com IA": a partir do edital/ementa colado, sugere nome, matérias, pesos e formato. O usuário revisa antes de salvar.
const SPEC_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['name', 'topics', 'format', 'options', 'secs_per_question', 'lang', 'style'],
  properties: {
    name: { type: 'string' },
    topics: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['code', 'name', 'weight'], properties: { code: { type: 'string' }, name: { type: 'string' }, weight: { type: 'number' } } },
    },
    format: { type: 'string', enum: ['mcq', 'tf'] },
    options: { type: 'integer' },
    secs_per_question: { type: 'integer' },
    lang: { type: 'string', enum: LANGS.map((l) => l[0]) },
    style: { type: 'string' },
  },
};

// Planeja blocos "sem material" para uma matéria: do básico ao avançado, cada um com título e escopo.
const PLAN_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['blocks'],
  properties: { blocks: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['title', 'scope'], properties: { title: { type: 'string' }, scope: { type: 'string' } } } } },
};

export async function planTopic(exam, topic, focus, n) {
  const { text } = await call({
    max_tokens: 6000,
    system: `You plan study blocks for a learner who has no source material and will study from AI-written units. Split the requested subject into exactly ${n} blocks of 15-20 minutes each, ordered from foundations to more advanced ideas, without overlap. For each block: "title" (short) and "scope" (2-4 sentences: what it covers, and the key concepts, authors, works or examples it must include). Stay within mainstream, well-established knowledge. ${langInstruction(exam)}`,
    messages: [{ role: 'user', content: `Study plan: "${exam.name}". Subject: ${topic}.${focus ? `\nFocus requested by the learner: ${focus}` : ''}${exam.style?.trim() ? `\nNotes from the learner: ${exam.style.trim()}` : ''}` }],
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: PLAN_SCHEMA } },
  });
  return (JSON.parse(text).blocks || []).filter((b) => b.title && b.scope).slice(0, n);
}

export async function suggestExam(syllabus) {
  const { text } = await call({
    max_tokens: 8000,
    system: `You read an exam notice or syllabus (edital, ementa, syllabus), or the table of contents of a book the learner wants to study, and propose a study plan configuration. Rules:
- "name": the exam's short name (e.g. "OAB 1ª fase", "TRF 3ª Região — Analista"); for a book, its title.
- If the text is a book's table of contents (it may come with cover, copyright and preface text around it; ignore those): "topics" are its chapters (or its parts, if there are more than about 15 chapters), weighted by page count when page numbers are given, otherwise equally; skip preface, index, bibliography and appendices; "format" = "mcq", "options" = 4, "secs_per_question" = 90; "style" = one sentence saying the questions should test understanding and application of the book's ideas.
- "topics": the subjects (matérias) of the exam. "code": a short unique uppercase code (2-6 letters, no spaces). "name": the subject name in the notice's language. "weight": its share of the exam in percent (use the number of questions or points per subject when given; otherwise estimate). Weights must sum to about 100.
- "format": "tf" if the exam uses true/false (certo/errado) items, otherwise "mcq". "options": number of alternatives per question (2-5; 2 for tf). "secs_per_question": total exam time divided by number of questions, rounded; 120 if unknown.
- "lang": the language the exam is written in.
- "style": one or two sentences with what matters for writing practice questions in this exam's style (examining board, item style, typical traps). Empty string if unknown.`,
    messages: [{ role: 'user', content: `<syllabus>\n${syllabus.slice(0, 60000)}\n</syllabus>` }],
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SPEC_SCHEMA } },
  });
  return JSON.parse(text);
}

// Diagnóstico: chamadas mínimas, uma por recurso usado na geração, para achar a etapa que falha no aparelho.
export async function diagnose(exam, onStep) {
  const s = settings.get();
  if (!aiReady()) throw new Error('Entre na sua conta ou coloque a chave da API em Ajustes.');
  const c = client();
  const model = s.model;
  const haiku = model.startsWith('claude-haiku');
  const msgs = [{ role: 'user', content: 'Reply with the single word OK.' }];
  const fb = { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' };
  const tiny = { type: 'object', additionalProperties: false, required: ['ok'], properties: { ok: { type: 'boolean' } } };
  const raw = (e) => [e?.constructor?.name, e?.status, (e?.message || '').slice(0, 200), e?.cause ? 'causa: ' + String(e.cause.message || e.cause).slice(0, 120) : ''].filter(Boolean).join(' · ');
  const steps = [
    ['1. Chamada simples (chave e modelo)', () => c.messages.create({ model, max_tokens: 16, messages: msgs })],
    ['2. Resposta em streaming (Safari)', () => c.messages.stream({ model, max_tokens: 16, messages: msgs }).finalMessage()],
    ['3. Troca automática de modelo (fallbacks)', haiku ? null : () => c.beta.messages.stream({ model, max_tokens: 16, messages: msgs, ...fb }).finalMessage()],
    ['4. Resposta estruturada (JSON)', () => {
      const body = { model, max_tokens: 200, messages: [{ role: 'user', content: 'Return ok = true.' }], output_config: { effort: 'low', format: { type: 'json_schema', schema: tiny } } };
      return (haiku ? c.messages.stream(body) : c.beta.messages.stream({ ...body, ...fb })).finalMessage();
    }],
    [`5. Formato de bloco da prova ativa${exam ? ` (${exam.name})` : ''}`, !exam ? null : () => {
      // max_tokens baixo de propósito: só confere se a API aceita o schema (a resposta sai cortada).
      const body = { model, max_tokens: 16, system: systemFor(exam), messages: msgs, output_config: { effort: 'low', format: { type: 'json_schema', schema: schemaFor(exam) } } };
      return (haiku ? c.messages.stream(body) : c.beta.messages.stream({ ...body, ...fb })).finalMessage();
    }],
  ];
  const out = [];
  for (const [name, fn] of steps) {
    if (!fn) { out.push({ name, skip: true }); onStep?.(out); continue; }
    const t0 = Date.now();
    try {
      const m = await fn();
      out.push({ name, ok: true, info: `${m.model} · ${m.stop_reason} · ${((Date.now() - t0) / 1000).toFixed(1)} s` });
    } catch (e) {
      out.push({ name, ok: false, info: friendlyError(e), raw: raw(e) });
    }
    onStep?.(out);
  }
  return out;
}

export async function testKey() {
  const { model } = await call({ max_tokens: 2000, messages: [{ role: 'user', content: 'Reply with the single word OK.' }], output_config: { effort: 'low' } });
  return model;
}
