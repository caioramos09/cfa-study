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
  type: 'object', additionalProperties: false, required: ['stem', 'options', 'correct', 'explanation', 'difficulty'],
  properties: {
    stem: { type: 'string' },
    options: { type: 'array', items: { type: 'string' } },
    correct: { type: 'integer' },
    explanation: { type: 'string' },
    difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
  },
};
// Certo/errado: uma afirmação por item; vira options ['Certo', 'Errado'] ao salvar.
const TF_ITEM = {
  type: 'object', additionalProperties: false, required: ['stem', 'answer', 'explanation', 'difficulty'],
  properties: {
    stem: { type: 'string' },
    answer: { type: 'boolean' },
    explanation: { type: 'string' },
    difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
  },
};

const schemaFor = (exam) => ({
  type: 'object',
  additionalProperties: false,
  required: ['title', 'los', 'summary', 'key_concepts', 'formulas', 'exam_traps', 'mnemonic', 'recall_prompt', 'cards', 'mcqs'],
  properties: {
    title: { type: 'string' },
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
        type: 'object', additionalProperties: false, required: ['type', 'front', 'back'],
        properties: { type: { type: 'string', enum: ['qa', 'cloze', 'formula'] }, front: { type: 'string' }, back: { type: 'string' } },
      },
    },
    mcqs: { type: 'array', items: exam.format === 'tf' ? TF_ITEM : MCQ_ITEM },
  },
});

const CFA_SYSTEM = `You are a senior CFA charterholder and instructor who also applies evidence-based learning science (retrieval practice, spaced repetition, the minimum information principle, elaboration).

You turn one chunk of CFA curriculum material into a compact study unit. Rules:
- Ground everything in the provided source text. You may add standard CFA curriculum knowledge only to clarify, never to contradict the source.
- "title": a short descriptive title for this chunk.
- "los": the Learning Outcome Statements covered (quote them if present in the text, otherwise infer them in CFA style: "describe...", "calculate...", "compare...").
- "summary": 5-10 dense bullet points a candidate must know. No filler.
- "key_concepts": the essential terms with precise one- or two-sentence explanations.
- "formulas": every formula in the chunk, written in plain text (e.g. "Modified duration = Macaulay duration / (1 + r/m)"), with variable definitions. Also give each formula in LaTeX in "latex" (math only, no $ delimiters, e.g. "D_{mod} = \\frac{D_{mac}}{1 + r/m}"). Empty array if none.
- "exam_traps": the specific mistakes and confusions the exam exploits for this content.
- "mnemonic": one memorable hook (acronym, analogy or story) for the hardest idea. Empty string if nothing fits.
- "recall_prompt": one open question asking the learner to explain the chunk's core idea from memory.
- "cards": 6-15 atomic flashcards. One fact per card. Prefer "why/how/compare" over trivia. Type "cloze" puts "____" in the front where the hidden answer goes; type "formula" asks for a formula or a quick calculation; type "qa" is a plain question.
- "mcqs": 4-8 questions in the exact CFA exam style: a stem (a short vignette when the content allows calculations), exactly 3 options (A, B, C) written WITHOUT letter prefixes, "correct" = 0-based index of the right option, and an explanation of why the correct answer is right AND why each distractor is wrong. Distractors must reflect real candidate errors (wrong sign, wrong formula, confusing similar concepts). Vary the position of the correct answer. Include calculation questions whenever the chunk has formulas.
- Skip copyright notices, tables of contents and practice-problem answer keys as study content, but you may use practice problems as inspiration for mcqs.`;

const isCfaFormat = (exam) => exam.kind === 'cfa' && exam.format === 'mcq' && +exam.options === 3;
const styleNote = (exam) => (exam.style?.trim() ? `\n\nExam style, examining board and notes from the learner (follow them):\n${exam.style.trim()}` : '');

// Prompt de sistema montado a partir da prova. Prova CFA no formato padrão usa o texto original, sem alteração.
function systemFor(exam) {
  if (isCfaFormat(exam)) return CFA_SYSTEM + styleNote(exam);
  const n = Math.min(5, Math.max(2, +exam.options || 4));
  const letters = ['A', 'B', 'C', 'D', 'E'].slice(0, n).join(', ');
  const qRule = exam.format === 'tf'
    ? `- "mcqs": 4-8 items in the "true/false" (certo/errado) style of this exam: "stem" is one assertive statement (optionally preceded by a short context), "answer" = true if the statement is correct and false if it is wrong, and an explanation of why. Wrong statements must reflect real candidate errors (a changed word, number, exception or scope). Mix true and false statements roughly half and half.`
    : `- "mcqs": 4-8 questions in the style of this exam: a stem (a short scenario when the content allows calculations or application), exactly ${n} options (${letters}) written WITHOUT letter prefixes, "correct" = 0-based index of the right option, and an explanation of why the correct answer is right AND why each distractor is wrong. Distractors must reflect real candidate errors (wrong sign, wrong formula, confusing similar concepts). Vary the position of the correct answer. Include calculation questions whenever the chunk has formulas.`;
  return `You are a senior instructor and exam-preparation specialist for the exam "${exam.name}", who also applies evidence-based learning science (retrieval practice, spaced repetition, the minimum information principle, elaboration).

You turn one chunk of study material for this exam into a compact study unit. Rules:
- Ground everything in the provided source text. You may add standard knowledge of the subject only to clarify, never to contradict the source.
- "title": a short descriptive title for this chunk.
- "los": the learning objectives covered (quote them if present in the text, otherwise infer them: "describe...", "calculate...", "compare...").
- "summary": 5-10 dense bullet points a candidate must know. No filler.
- "key_concepts": the essential terms with precise one- or two-sentence explanations.
- "formulas": every formula in the chunk, written in plain text, with variable definitions. Also give each formula in LaTeX in "latex" (math only, no $ delimiters, e.g. "D_{mod} = \\frac{D_{mac}}{1 + r/m}"). Empty array if none.
- "exam_traps": the specific mistakes and confusions the exam exploits for this content.
- "mnemonic": one memorable hook (acronym, analogy or story) for the hardest idea. Empty string if nothing fits.
- "recall_prompt": one open question asking the learner to explain the chunk's core idea from memory.
- "cards": 6-15 atomic flashcards. One fact per card. Prefer "why/how/compare" over trivia. Type "cloze" puts "____" in the front where the hidden answer goes; type "formula" asks for a formula or a quick calculation; type "qa" is a plain question.
${qRule}
- Skip copyright notices, tables of contents and answer keys as study content, but you may use practice problems as inspiration for mcqs.${styleNote(exam)}`;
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

function client(key) {
  return new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 3, timeout: 10 * 60 * 1000 });
}

function friendlyError(e) {
  if (e instanceof Anthropic.AuthenticationError) return 'Chave da API inválida. Confira em Ajustes.';
  if (e instanceof Anthropic.PermissionDeniedError) return 'Sua chave não tem acesso a este modelo.';
  if (e instanceof Anthropic.RateLimitError) return 'Limite de uso da API atingido. Tente de novo em alguns minutos.';
  if (e instanceof Anthropic.BadRequestError) return 'Requisição recusada pela API: ' + (e.message || '').slice(0, 200);
  if (e instanceof Anthropic.APIConnectionError) return 'Sem conexão com a API. Verifique a internet.';
  if (e instanceof Anthropic.APIError) return 'Erro da API (' + e.status + '): ' + (e.message || '').slice(0, 200);
  return e.message || String(e);
}

async function call(params) {
  const s = settings.get();
  if (!s.apiKey) throw new Error('Configure sua chave da API em Ajustes.');
  const c = client(s.apiKey);
  const model = params.model || s.model;
  const body = { model, max_tokens: params.max_tokens, system: params.system, messages: params.messages, output_config: params.output_config };
  try {
    let msg;
    if (model.startsWith('claude-haiku')) {
      msg = await c.messages.stream(body).finalMessage();
    } else {
      // Se o modelo principal recusar, a API refaz a requisição num modelo alternativo.
      msg = await c.beta.messages.stream({ ...body, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }).finalMessage();
    }
    if (msg.stop_reason === 'refusal') throw new Error('O modelo recusou processar este trecho.');
    if (msg.stop_reason === 'max_tokens') throw new Error('Resposta cortada por tamanho. Tente de novo.');
    const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    return { text, usage: msg.usage, model: msg.model };
  } catch (e) {
    throw new Error(friendlyError(e));
  }
}

export async function generateBlock(block, exam) {
  const user = `${exam.name} — topic: ${topicName(exam, block.topic)}.
Source document: "${block.docName}", ${block.kind === 'slides' ? 'slides' : 'pages'} ${block.pageFrom}-${block.pageTo}.

<source>
${block.text}
</source>

${langInstruction(exam)}`;
  const { text, usage } = await call({
    max_tokens: 32000,
    system: systemFor(exam),
    messages: [{ role: 'user', content: user }],
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: schemaFor(exam) } },
  });
  const data = JSON.parse(text);
  if (exam.format === 'tf') {
    data.mcqs = (data.mcqs || []).filter((q) => typeof q.answer === 'boolean')
      .map((q) => ({ stem: q.stem, options: ['Certo', 'Errado'], correct: q.answer ? 0 : 1, explanation: q.explanation, difficulty: q.difficulty, tf: true }));
  } else {
    data.mcqs = (data.mcqs || []).filter((q) => Array.isArray(q.options) && q.options.length >= 2 && q.correct >= 0 && q.correct < q.options.length);
  }
  return { data, usage };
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

export async function suggestExam(syllabus) {
  const { text } = await call({
    max_tokens: 8000,
    system: `You read an exam notice or syllabus (edital, ementa, syllabus) and propose a study plan configuration. Rules:
- "name": the exam's short name (e.g. "OAB 1ª fase", "TRF 3ª Região — Analista").
- "topics": the subjects (matérias) of the exam. "code": a short unique uppercase code (2-6 letters, no spaces). "name": the subject name in the notice's language. "weight": its share of the exam in percent (use the number of questions or points per subject when given; otherwise estimate). Weights must sum to about 100.
- "format": "tf" if the exam uses true/false (certo/errado) items, otherwise "mcq". "options": number of alternatives per question (2-5; 2 for tf). "secs_per_question": total exam time divided by number of questions, rounded; 120 if unknown.
- "lang": the language the exam is written in.
- "style": one or two sentences with what matters for writing practice questions in this exam's style (examining board, item style, typical traps). Empty string if unknown.`,
    messages: [{ role: 'user', content: `<syllabus>\n${syllabus.slice(0, 60000)}\n</syllabus>` }],
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SPEC_SCHEMA } },
  });
  return JSON.parse(text);
}

export async function testKey() {
  const { model } = await call({ max_tokens: 2000, messages: [{ role: 'user', content: 'Reply with the single word OK.' }], output_config: { effort: 'low' } });
  return model;
}
