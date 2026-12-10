// Gamificação: tudo calculado a partir dos dados que já existem (revisões, micro-aulas, simulados).
// Princípio: a recompensa vem do quanto você LEMBRA (memória FSRS, acertos), não do quanto clica.
import { retrievability } from './fsrs.js';

export const GOAL = 20; // revisões por dia
const DAY = 86400000;
const dayKey = (ts) => new Date(ts).toLocaleDateString('sv');

// Cores dos módulos (sóbrias), por posição na trilha.
const COLORS = ['#2f6f5e', '#3f5f9a', '#9a5b3f', '#7a4f8f', '#a07d1c', '#3d7f8f', '#8f3f55', '#5f7a2f'];
export const colorOf = (i) => COLORS[((i % COLORS.length) + COLORS.length) % COLORS.length];

// Carta: evolui conforme a estabilidade da memória (em dias) da micro-aula.
export const TIERS = { new: 'Nova', bronze: 'Bronze', prata: 'Prata', ouro: 'Ouro' };
export function tier(m) {
  if (!m || m.state === 'new' || !m.reps) return 'new';
  if (m.s >= 30) return 'ouro';
  if (m.s >= 7) return 'prata';
  return 'bronze';
}
const RANK = { new: 0, bronze: 1, prata: 2, ouro: 3 };
export const tierUp = (before, after) => RANK[tier(after)] > RANK[tier(before)];

// Dia de estudo: revisões de hoje, sequência de dias com estudo e recorde de dias com a meta cumprida.
export function daily(log, now = Date.now()) {
  const reviews = {};
  const active = new Set();
  for (const l of log) {
    if (!['micro', 'read', 'sim'].includes(l.type)) continue;
    const k = dayKey(l.ts);
    active.add(k);
    if (l.type === 'micro') reviews[k] = (reviews[k] || 0) + 1;
  }
  let streak = 0;
  let d = new Date(now);
  if (!active.has(dayKey(d))) d = new Date(now - DAY); // hoje ainda não estudou: a sequência de ontem continua valendo
  while (active.has(dayKey(d))) { streak++; d = new Date(d.getTime() - DAY); }
  const today = reviews[dayKey(now)] || 0;
  const goalDays = Object.values(reviews).filter((n) => n >= GOAL).length;
  return { today, goal: GOAL, done: today >= GOAL, streak, goalDays, studiedToday: active.has(dayKey(now)) };
}

// Maior sequência de "Lembrei" seguidos (combo), a partir do histórico.
export function bestCombo(log) {
  let best = 0, run = 0;
  for (const l of [...log].filter((x) => x.type === 'micro').sort((a, b) => a.ts - b.ts)) {
    run = l.grade === 3 ? run + 1 : 0;
    if (run > best) best = run;
  }
  return best;
}

// Estrelas do módulo: ⭐ todas as micro-aulas revisadas · ⭐ memória ≥ 80% · ⭐ desafio do módulo ≥ 70%.
export function moduleState(topic, micros, attempts, now = Date.now()) {
  const ms = micros.filter((m) => m.topicId === topic.id);
  const seen = ms.filter((m) => m.state !== 'new');
  const mem = seen.length ? seen.reduce((a, m) => a + retrievability(m, now), 0) / seen.length : null;
  const ch = attempts.filter((a) => a.challenge === topic.id);
  const best = ch.length ? Math.max(...ch.map((a) => a.right / a.total)) : null;
  const s1 = ms.length > 0 && seen.length === ms.length;
  const s2 = s1 && mem != null && mem >= 0.8;
  const s3 = best != null && best >= 0.7;
  const tiers = { new: 0, bronze: 0, prata: 0, ouro: 0 };
  for (const m of ms) tiers[tier(m)]++;
  return { n: ms.length, seen: seen.length, mem, best, stars: [s1, s2, s3], count: s1 + s2 + s3, tiers };
}

// Conquistas (calculadas; nada a guardar).
export function achievements({ log, micros, modules }) {
  const reviews = log.filter((l) => l.type === 'micro').length;
  const d = daily(log);
  const combo = bestCombo(log);
  const gold = micros.filter((m) => tier(m) === 'ouro').length;
  const three = modules.filter((x) => x.count === 3).length;
  const all = [
    ['primeira', 'Primeiro passo', 'Faça a primeira revisão', reviews >= 1],
    ['meta', 'Meta do dia', `Faça ${GOAL} revisões num dia`, d.goalDays >= 1],
    ['meta7', 'Constância', `Cumpra a meta em 7 dias`, d.goalDays >= 7],
    ['seq3', 'Engrenou', '3 dias seguidos estudando', d.streak >= 3],
    ['seq7', 'Uma semana', '7 dias seguidos estudando', d.streak >= 7],
    ['seq30', 'Hábito', '30 dias seguidos estudando', d.streak >= 30],
    ['combo10', 'Combo 10', '10 "Lembrei" seguidos', combo >= 10],
    ['combo25', 'Combo 25', '25 "Lembrei" seguidos', combo >= 25],
    ['cem', '100 revisões', 'Some 100 revisões', reviews >= 100],
    ['mil', '1.000 revisões', 'Some 1.000 revisões', reviews >= 1000],
    ['ouro', 'Primeira de ouro', 'Leve uma carta ao ouro (memória de 30+ dias)', gold >= 1],
    ['ouro50', 'Cofre', '50 cartas de ouro', gold >= 50],
    ['estrelas', 'Módulo completo', 'Ganhe as 3 estrelas de um módulo', three >= 1],
    ['trilha', 'Trilha completa', 'Todas as estrelas de todos os módulos', modules.length > 0 && three === modules.length],
  ];
  return all.map(([id, name, how, ok]) => ({ id, name, how, ok }));
}

// Anel de progresso (SVG) usado na meta do dia.
export function ring(frac, size = 64, stroke = 8, label = '') {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, frac));
  return `<svg class="ring" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--line)" stroke-width="${stroke}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--accent)" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${(c * f).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>${label ? `<text x="50%" y="54%" text-anchor="middle" dominant-baseline="middle" class="rtxt">${label}</text>` : ''}</svg>`;
}
export const starsHtml = (st) => `<span class="stars" aria-label="${st.filter(Boolean).length} de 3 estrelas">${st.map((on) => `<i class="${on ? 'on' : ''}">★</i>`).join('')}</span>`;
