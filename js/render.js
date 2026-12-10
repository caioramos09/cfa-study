// Texto da IA → HTML seguro: escapa tudo, permite só **negrito** e fórmulas \( … \) (KaTeX).
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function tex(src, display) {
  try { return window.katex.renderToString(src, { throwOnError: true, displayMode: display }); } catch { return `<code>${esc(src)}</code>`; }
}

export function inline(text) {
  return String(text ?? '').split(/\\\((.+?)\\\)/s).map((part, i) => (i % 2 ? tex(part, false) : esc(part).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>'))).join('');
}

const slug = (s, i) => `s${i}-` + String(s).toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').slice(0, 40);

function block(b) {
  if (b.kind === 'list') return `${b.text ? `<p>${inline(b.text)}</p>` : ''}<ul>${(b.items || []).map((x) => `<li>${inline(x)}</li>`).join('')}</ul>`;
  if (b.kind === 'example') return `<div class="ex"><span class="tag">Exemplo</span>${inline(b.text)}</div>`;
  if (b.kind === 'formula') return `<div class="fx">${b.latex ? tex(b.latex, true) : ''}${b.text ? `<p class="muted">${inline(b.text)}</p>` : ''}</div>`;
  if (b.kind === 'note') return `<div class="nt">${inline(b.text)}</div>`;
  return `<p>${inline(b.text)}</p>`;
}

export const words = (l) => JSON.stringify(l || {}).split(/\s+/).length;

export function lessonHtml(l) {
  const secs = l.sections || [];
  return `
    <p class="lead">${inline(l.summary)}</p>
    ${secs.length > 2 ? `<nav class="toc"><b>Nesta aula</b><ol>${secs.map((s, i) => `<li><a href="#${slug(s.heading, i)}" data-act="toc" data-id="${slug(s.heading, i)}">${esc(s.heading)}</a></li>`).join('')}</ol></nav>` : ''}
    ${secs.map((s, i) => `<section id="${slug(s.heading, i)}"><h2>${esc(s.heading)}</h2>${(s.blocks || []).map(block).join('')}</section>`).join('')}
    ${l.key_points?.length ? `<section class="kp"><h2>Para levar</h2><ul>${l.key_points.map((x) => `<li>${inline(x)}</li>`).join('')}</ul></section>` : ''}
    ${l.common_mistakes?.length ? `<section class="cm"><h2>Erros comuns</h2><ul>${l.common_mistakes.map((x) => `<li>${inline(x)}</li>`).join('')}</ul></section>` : ''}`;
}
