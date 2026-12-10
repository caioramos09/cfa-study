// Extração de texto (PDF, PPTX, TXT/MD) e divisão em blocos de estudo.
import * as pdfjs from '../vendor/pdf.min.mjs';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;

const TARGET_WORDS = 1800;   // ~15-20 min de estudo ativo
const TARGET_SLIDES = 12;
const words = (s) => (s.match(/\S+/g) || []).length;

// maxPages: lê só as primeiras páginas do PDF (ex.: sumário de um livro).
export async function extract(file, onProgress = () => {}, maxPages = Infinity) {
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf')) return { kind: 'pdf', pages: await extractPdf(file, onProgress, maxPages) };
  if (name.endsWith('.pptx')) return { kind: 'slides', pages: await extractPptx(file) };
  if (/\.(txt|md)$/.test(name)) return { kind: 'text', pages: splitText(await file.text()) };
  throw new Error('Formato não suportado. Use PDF, PPTX, TXT ou MD (para .ppt/.key, exporte como PDF).');
}

async function extractPdf(file, onProgress, maxPages = Infinity) {
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages = [];
  const last = Math.min(pdf.numPages, maxPages);
  for (let i = 1; i <= last; i++) {
    const page = await pdf.getPage(i);
    const tc = await page.getTextContent();
    let text = '';
    for (const it of tc.items) {
      text += it.str;
      text += it.hasEOL ? '\n' : (it.str.endsWith(' ') ? '' : ' ');
    }
    pages.push({ n: i, text: text.replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').trim() });
    page.cleanup();
    if (i % 5 === 0 || i === last) onProgress(i / last);
  }
  pdf.destroy();
  return stripRepeatedLines(pages);
}

async function extractPptx(file) {
  if (!window.JSZip) throw new Error('JSZip não carregou.');
  const zip = await window.JSZip.loadAsync(file);
  const num = (p) => parseInt(p.match(/(\d+)\.xml$/)[1], 10);
  const slides = Object.keys(zip.files).filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p)).sort((a, b) => num(a) - num(b));
  const pages = [];
  for (const p of slides) {
    const n = num(p);
    let text = xmlText(await zip.file(p).async('string'));
    const notes = zip.file(`ppt/notesSlides/notesSlide${n}.xml`);
    if (notes) {
      const nt = xmlText(await notes.async('string')).replace(/^\d+$/m, '').trim();
      if (nt) text += '\n[Notes] ' + nt;
    }
    pages.push({ n, text: text.trim() });
  }
  return pages;
}

function xmlText(xml) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const paras = [...doc.getElementsByTagName('a:p')];
  return paras.map((p) => [...p.getElementsByTagName('a:t')].map((t) => t.textContent).join('')).filter(Boolean).join('\n');
}

function splitText(text) {
  const paras = text.split(/\n\s*\n/);
  const pages = [];
  let buf = '';
  for (const p of paras) {
    buf += p + '\n\n';
    if (words(buf) > 400) { pages.push({ n: pages.length + 1, text: buf.trim() }); buf = ''; }
  }
  if (buf.trim()) pages.push({ n: pages.length + 1, text: buf.trim() });
  return pages;
}

// Remove cabeçalhos/rodapés que se repetem em muitas páginas (ex.: "© CFA Institute").
function stripRepeatedLines(pages) {
  if (pages.length < 6) return pages;
  const freq = new Map();
  const norm = (l) => l.trim().replace(/\d+/g, '#');
  for (const p of pages) {
    for (const l of new Set(p.text.split('\n').map(norm))) if (l && l.length < 120) freq.set(l, (freq.get(l) || 0) + 1);
  }
  const limit = pages.length * 0.35;
  return pages.map((p) => ({ ...p, text: p.text.split('\n').filter((l) => (freq.get(norm(l)) || 0) < limit).join('\n').trim() }));
}

const HEADING = /^(learning module|learning outcomes?|reading \d+|los \d|introduction|summary|practice problems|solutions|module \d)/im;

// Agrupa páginas em blocos; prefere quebrar onde começa uma seção.
export function chunk(pages, kind) {
  const useSlides = kind === 'slides';
  const target = useSlides ? TARGET_SLIDES : TARGET_WORDS;
  const size = (arr) => (useSlides ? arr.length : arr.reduce((a, p) => a + words(p.text), 0));
  const blocks = [];
  let cur = [];
  for (const p of pages) {
    if (!p.text || words(p.text) < 5) continue;
    const s = size(cur);
    const startsSection = HEADING.test(p.text.slice(0, 200));
    if (cur.length && ((startsSection && s >= target * 0.6) || s + size([p]) > target * 1.4)) {
      blocks.push(cur);
      cur = [];
    }
    cur.push(p);
  }
  if (cur.length) {
    // Bloco final pequeno demais: junta com o anterior.
    if (blocks.length && size(cur) < target * 0.3) blocks[blocks.length - 1].push(...cur);
    else blocks.push(cur);
  }
  return blocks.map((ps) => ({
    pageFrom: ps[0].n,
    pageTo: ps[ps.length - 1].n,
    text: ps.map((p) => (useSlides ? `[Slide ${p.n}]\n` : `[p. ${p.n}]\n`) + p.text).join('\n\n'),
    words: ps.reduce((a, p) => a + words(p.text), 0),
    guessTitle: guessTitle(ps[0].text),
  }));
}

function guessTitle(text) {
  const line = text.split('\n').map((l) => l.trim()).find((l) => l.length > 6 && l.length < 90 && /[a-z]/i.test(l));
  return line || 'Bloco';
}

export function looksScanned(pages) {
  const total = pages.reduce((a, p) => a + words(p.text), 0);
  return pages.length > 0 && total / pages.length < 25;
}
