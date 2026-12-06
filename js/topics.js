// Matérias e pesos aproximados do exame (ponto médio das faixas publicadas pelo CFA Institute).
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

export const topicList = (level) => TOPICS[level] || TOPICS.I;
export const topicName = (level, code) => (topicList(level).find((t) => t[0] === code) || [code, code])[1];
export const topicWeight = (level, code) => (topicList(level).find((t) => t[0] === code) || [0, 0, 5])[2];
