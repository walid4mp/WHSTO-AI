import { parentPort, workerData } from 'node:worker_threads';
import { Readability } from '@mozilla/readability';
import ExcelJS from 'exceljs';
import { unzipSync } from 'fflate';
import { DOMParser, parseHTML } from 'linkedom';
import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';
import { decodeText } from './detect.ts';
import type { PageHints } from './extract.ts';

const MAX_ROWS = 5000;
const { data: bytes, mime, page, maxChars } = workerData as { data: Uint8Array; mime: string; page: PageHints | null; maxChars: number };
const data = Buffer.from(bytes);

function cell(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().replace('T00:00:00.000Z', '');
  if (typeof value !== 'object') return String(value);
  if ('result' in value) return cell(value.result as ExcelJS.CellValue);
  if ('richText' in value) return value.richText.map((r) => r.text).join('');
  if ('text' in value) return String(value.text);
  return '';
}

let title = '';
let published_at: string | null = null;

/** The article of a web page, without its menus. */
function webPage(): string {
  const known = (label: string | null | undefined) => {
    try {
      return label ? new TextDecoder(label) : null;
    } catch {
      return null;
    }
  };
  const named = page?.charset ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(data.subarray(0, 3000).toString('latin1'))?.[1];
  const { document } = parseHTML((known(named) ?? new TextDecoder()).decode(data));
  const meta = (...names: string[]) => names.map((n) => document.querySelector(`meta[property="${n}"], meta[name="${n}"], meta[itemprop="${n}"]`)?.getAttribute('content')?.trim()).find(Boolean);
  title = (meta('og:title') ?? document.querySelector('title')?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
  const date = Date.parse(meta('article:published_time', 'datePublished', 'date', 'dc.date', 'pubdate') ?? /"datePublished"\s*:\s*"([^"]+)"/.exec(document.toString())?.[1] ?? document.querySelector('article time[datetime]')?.getAttribute('datetime') ?? '');
  published_at = Number.isNaN(date) ? null : new Date(date).toISOString();
  for (const node of document.querySelectorAll('script, style, noscript, template, svg, iframe, [hidden], [aria-hidden="true"]')) node.remove();
  // Tables and lists would run together as plain text.
  const lines = (root: { querySelectorAll: typeof document.querySelectorAll; textContent: string | null }) => {
    for (const cell of root.querySelectorAll('td, th')) cell.append('\t');
    for (const block of root.querySelectorAll('p, div, li, tr, br, h1, h2, h3, h4, h5, h6, section, blockquote, pre')) block.append('\n');
    return (root.textContent ?? '').replace(/[ \u00a0]+/g, ' ').replace(/ ?\n[\s]*\n\s*/g, '\n\n').trim();
  };
  const whole = document.body ? document.body.cloneNode(true) as typeof document.body : null;
  const article = new Readability(document as never, { serializer: (node) => node }).parse()?.content as unknown as typeof document.body | undefined;
  const text = article ? lines(article) : '';
  // Home pages and tables are not articles.
  return text.length > 400 || !whole ? text : lines(whole);
}

/** The words of each slide in order, with the speaker's notes. */
function slides(): string {
  const wanted = /^ppt\/(slides|notesSlides)\/(slide|notesSlide)(\d+)\.xml$|^ppt\/slides\/_rels\/slide\d+\.xml\.rels$/;
  const files = unzipSync(new Uint8Array(data), { filter: (f) => wanted.test(f.name) });
  const read = (name: string) => (files[name] ? new TextDecoder().decode(files[name]) : '');
  const paragraphs = (xml: string) => [...new DOMParser().parseFromString(xml, 'text/xml').querySelectorAll('a\\:p')]
    .map((p) => [...p.querySelectorAll('a\\:t')].map((t) => t.textContent ?? '').join('').trim()).filter(Boolean);
  return Object.keys(files).flatMap((n) => /^ppt\/slides\/slide(\d+)\.xml$/.exec(n)?.[1] ?? []).map(Number).sort((a, b) => a - b).map((n) => {
    const notes = /notesSlides\/(notesSlide\d+\.xml)/.exec(read(`ppt/slides/_rels/slide${n}.xml.rels`))?.[1];
    // The notes page repeats its own number.
    const said = notes ? paragraphs(read(`ppt/notesSlides/${notes}`)).filter((p) => !/^\d+$/.test(p)) : [];
    const shown = paragraphs(read(`ppt/slides/slide${n}.xml`));
    return shown.length || said.length ? `[Slide ${n}]\n${shown.join('\n')}${said.length ? `\n[Notes]\n${said.join('\n')}` : ''}` : '';
  }).filter(Boolean).join('\n\n');
}

async function extract(): Promise<string> {
  if (mime === 'application/pdf') {
    const { text } = await extractText(await getDocumentProxy(new Uint8Array(data)), { mergePages: false });
    return text.some((page) => page.trim()) ? text.map((page, i) => `[Page ${i + 1}]\n${page}`).join('\n\n') : '';
  }
  if (mime === 'text/html') return webPage();
  if (mime.endsWith('presentationml.presentation')) return slides();
  if (mime.endsWith('wordprocessingml.document')) return (await mammoth.extractRawText({ buffer: data })).value;
  if (mime.endsWith('spreadsheetml.sheet')) {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(data as unknown as ExcelJS.Buffer);
    let out = '';
    for (const sheet of workbook.worksheets) {
      out += `[Sheet: ${sheet.name}]\n`;
      sheet.eachRow((row, n) => {
        if (n > MAX_ROWS || out.length > maxChars) return;
        out += `${(row.values as ExcelJS.CellValue[]).slice(1).map(cell).join('\t')}\n`;
      });
      out += '\n';
    }
    return out;
  }
  return decodeText(data) ?? '';
}

// Postgres text cannot hold NUL.
const text = (await extract()).replaceAll('\u0000', '').trim();
parentPort!.postMessage({ text: text.slice(0, maxChars), truncated: text.length > maxChars, title, published_at });
