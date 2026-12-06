// Provas: modelos prontos e utilidades de matérias/pesos.
// CFA: pesos aproximados (ponto médio das faixas publicadas pelo CFA Institute).
// Confira os pesos oficiais do seu ano de prova no site do CFA Institute.
export const TOPICS = {
  I: [
    ['ETH', 'Ethical & Professional Standards', 17.5],
    ['QM', 'Quantitative Methods', 7.5],
    ['ECO', 'Economics', 7.5],
    ['FSA', 'Financial Statement Analysis', 12.5],
    ['CI', 'Corporate Issuers', 7.5],
    ['EQ', 'Equity Investments', 12.5],
    ['FI', 'Fixed Income', 12.5],
    ['DER', 'Derivatives', 6.5],
    ['ALT', 'Alternative Investments', 8.5],
    ['PM', 'Portfolio Management', 10],
  ],
  II: [
    ['ETH', 'Ethical & Professional Standards', 12.5],
    ['QM', 'Quantitative Methods', 7.5],
    ['ECO', 'Economics', 7.5],
    ['FSA', 'Financial Statement Analysis', 12.5],
    ['CI', 'Corporate Issuers', 7.5],
    ['EQ', 'Equity Valuation', 12.5],
    ['FI', 'Fixed Income', 12.5],
    ['DER', 'Derivatives', 7.5],
    ['ALT', 'Alternative Investments', 7.5],
    ['PM', 'Portfolio Management', 12.5],
  ],
  III: [
    ['ETH', 'Ethical & Professional Standards', 12.5],
    ['AA', 'Asset Allocation', 17.5],
    ['PC', 'Portfolio Construction', 17.5],
    ['PERF', 'Performance Measurement', 7.5],
    ['DRM', 'Derivatives & Risk Management', 12.5],
    ['PATH', 'Pathway', 32.5],
  ],
};

export const LANGS = [['en', 'Inglês'], ['pt', 'Português'], ['es', 'Espanhol']];

export const FORMATS = [
  ['mcq', 'Múltipla escolha'],
  ['tf', 'Certo / errado'],
  ['itemset', 'Item set: caso-base + 3 a 6 questões'],
  ['essay', 'Múltipla escolha + dissertativas'],
];
const CFA_FORMAT = { I: 'mcq', II: 'itemset', III: 'essay' };

// Prova: { id, name, kind ('cfa' | 'custom'), level, topics: [{code, name, weight}], format ('mcq' | 'tf' | 'itemset' | 'essay'),
//          options (2-5), secsPerQ, lang, examDate, newBlocksPerDay, style }
export function cfaExam(level, base = {}) {
  const lv = TOPICS[level] ? level : 'I';
  return {
    name: `CFA Level ${lv}`, kind: 'cfa', level: lv,
    topics: TOPICS[lv].map(([code, name, weight]) => ({ code, name, weight })),
    format: CFA_FORMAT[lv], options: 3, secsPerQ: 90, lang: 'en', examDate: '', newBlocksPerDay: 2, style: '',
    ...base,
  };
}

export const blankExam = () => ({
  name: '', kind: 'custom', topics: [], format: 'mcq', options: 4, secsPerQ: 120, lang: 'pt', examDate: '', newBlocksPerDay: 2, style: '',
});

const find = (exam, code) => (exam?.topics || []).find((t) => t.code === code);
export const topicName = (exam, code) => find(exam, code)?.name || code;
export const topicWeight = (exam, code) => find(exam, code)?.weight ?? 5;
