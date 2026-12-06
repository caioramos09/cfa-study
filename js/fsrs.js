// FSRS-4.5 (Free Spaced Repetition Scheduler) com os pesos padrão publicados.
// Notas: 1 = Errei, 2 = Difícil, 3 = Bom, 4 = Fácil.

const W = [0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474,
  0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755];
const DECAY = -0.5;
const FACTOR = 19 / 81;
const DAY = 86400000;
export const RETENTION = 0.9; // retenção-alvo
const MAX_IVL = 365;

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export function newState() {
  return { state: 'new', due: Date.now(), s: 0, d: 0, reps: 0, lapses: 0, last: 0 };
}

export function retrievability(card, now = Date.now()) {
  if (!card.last || !card.s) return 0;
  const t = Math.max(0, (now - card.last) / DAY);
  return Math.pow(1 + FACTOR * t / card.s, DECAY);
}

const initD = (g) => clamp(W[4] - (g - 3) * W[5], 1, 10);
const initS = (g) => Math.max(0.1, W[g - 1]);

function nextD(d, g) {
  const nd = d - W[6] * (g - 3);
  return clamp(W[7] * initD(4) + (1 - W[7]) * nd, 1, 10);
}

function recallS(d, s, r, g) {
  const hard = g === 2 ? W[15] : 1;
  const easy = g === 4 ? W[16] : 1;
  return s * (1 + Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) *
    (Math.exp(W[10] * (1 - r)) - 1) * hard * easy);
}

function forgetS(d, s, r) {
  return Math.min(s, W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) *
    Math.exp(W[14] * (1 - r)));
}

function intervalDays(s) {
  const ivl = (s / FACTOR) * (Math.pow(RETENTION, 1 / DECAY) - 1);
  return clamp(Math.round(ivl), 1, MAX_IVL);
}

// Devolve um novo estado (não altera o original).
export function schedule(card, g, now = Date.now()) {
  const c = { ...card };
  if (c.state === 'new' || !c.last) {
    c.d = initD(g);
    c.s = initS(g);
  } else {
    const r = retrievability(c, now);
    c.d = nextD(c.d, g);
    c.s = g === 1 ? forgetS(card.d, c.s, r) : recallS(card.d, c.s, r, g);
  }
  c.reps += 1;
  c.last = now;
  if (g === 1) {
    c.lapses += card.state === 'new' ? 0 : 1;
    c.state = 'learning';
    c.due = now + 10 * 60000; // volta na mesma sessão/dia
  } else if (g === 2 && card.state === 'new') {
    c.state = 'learning';
    c.due = now + 6 * 3600000;
  } else {
    c.state = 'review';
    c.due = now + intervalDays(c.s) * DAY;
  }
  return c;
}

export function previewLabel(card, g, now = Date.now()) {
  const ms = schedule(card, g, now).due - now;
  if (ms < 3600000) return Math.round(ms / 60000) + ' min';
  if (ms < DAY) return Math.round(ms / 3600000) + ' h';
  const d = Math.round(ms / DAY);
  if (d < 31) return d + ' d';
  if (d < 365) return (d / 30).toFixed(1).replace('.0', '') + ' m';
  return (d / 365).toFixed(1) + ' a';
}
