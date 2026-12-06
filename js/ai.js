// Geração da micro-aula, flashcards e questões de cada bloco via API do Claude.
import Anthropic from '../vendor/anthropic.mjs';
import { settings } from './db.js';
import { topicName } from './topics.js';

export const MODELS = [
  ['claude-opus-5-5', 'Opus 5.5: melhor qualidade (~US$ 0,08/bloco)'],
  ['claude-sonnet-5-5', 'Sonnet 5.5: equilíbrio (~US$ 0,04/bloco)'],
  ['claude-haiku-5-5', 'Haiku 5.5: mais barato (~US$ 0,003/bloco)'],
];

const SCHEMA = {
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
      items: { type: 'object', additionalProperties: false, required: ['name', 'formula', 'variables'], properties: { name: { type: 'string' }, formula: { type: 'string' }, variables: { type: 'string' } } },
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
    mcqs: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['stem', 'options', 'correct', 'explanation', 'difficulty'],
        properties: {
          stem: { type: 'string' },
          options: { type: 'array', items: { type: 'string' } },
          correct: { type: 'integer' },
          explanation: { type: 'string' },
          difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
        },
      },
    },
  },
};

const SYSTEM = `You are a senior CFA charterholder and instructor who also applies evidence-based learning science (retrieval practice, spaced repetition, the minimum information principle, elaboration).

You turn one chunk of CFA curriculum material into a compact study unit. Rules:
- Ground everything in the provided source text. You may add standard CFA curriculum knowledge only to clarify, never to contradict the source.
- "title": a short descriptive title for this chunk.
- "los": the Learning Outcome Statements covered (quote them if present in the text, otherwise infer them in CFA style: "describe...", "calculate...", "compare...").
- "summary": 5-10 dense bullet points a candidate must know. No filler.
- "key_concepts": the essential terms with precise one- or two-sentence explanations.
- "formulas": every formula in the chunk, written in plain text (e.g. "Modified duration = Macaulay duration / (1 + r/m)"), with variable definitions. Empty array if none.
- "exam_traps": the specific mistakes and confusions the exam exploits for this content.
- "mnemonic": one memorable hook (acronym, analogy or story) for the hardest idea. Empty string if nothing fits.
- "recall_prompt": one open question asking the learner to explain the chunk's core idea from memory.
- "cards": 6-15 atomic flashcards. One fact per card. Prefer "why/how/compare" over trivia. Type "cloze" puts "____" in the front where the hidden answer goes; type "formula" asks for a formula or a quick calculation; type "qa" is a plain question.
- "mcqs": 4-8 questions in the exact CFA exam style: a stem (a short vignette when the content allows calculations), exactly 3 options (A, B, C) written WITHOUT letter prefixes, "correct" = 0-based index of the right option, and an explanation of why the correct answer is right AND why each distractor is wrong. Distractors must reflect real candidate errors (wrong sign, wrong formula, confusing similar concepts). Vary the position of the correct answer. Include calculation questions whenever the chunk has formulas.
- Skip copyright notices, tables of contents and practice-problem answer keys as study content, but you may use practice problems as inspiration for mcqs.`;

function langInstruction(lang) {
  return lang === 'pt'
    ? 'Write all output in Brazilian Portuguese, keeping CFA technical terms in English in parentheses on first use, e.g. "duração modificada (modified duration)".'
    : 'Write all output in English (the exam language).';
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

export async function generateBlock(block, level) {
  const s = settings.get();
  const user = `CFA Level ${level} — topic: ${topicName(level, block.topic)}.
Source document: "${block.docName}", ${block.kind === 'slides' ? 'slides' : 'pages'} ${block.pageFrom}-${block.pageTo}.

<source>
${block.text}
</source>

${langInstruction(s.lang)}`;
  const { text, usage } = await call({
    max_tokens: 32000,
    system: SYSTEM,
    messages: [{ role: 'user', content: user }],
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
  });
  const data = JSON.parse(text);
  data.mcqs = (data.mcqs || []).filter((q) => Array.isArray(q.options) && q.options.length >= 2 && q.correct >= 0 && q.correct < q.options.length);
  return { data, usage };
}

export async function testKey() {
  const { model } = await call({ max_tokens: 2000, messages: [{ role: 'user', content: 'Reply with the single word OK.' }], output_config: { effort: 'low' } });
  return model;
}
