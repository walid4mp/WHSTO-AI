import { parentPort, workerData } from 'node:worker_threads';
import ExcelJS from 'exceljs';
import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';
import { decodeText } from './detect.ts';

const MAX_ROWS = 5000;
const { data: bytes, mime, maxChars } = workerData as { data: Uint8Array; mime: string; maxChars: number };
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

async function extract(): Promise<string> {
  if (mime === 'application/pdf') {
    const { text } = await extractText(await getDocumentProxy(new Uint8Array(data)), { mergePages: false });
    return text.some((page) => page.trim()) ? text.map((page, i) => `[Page ${i + 1}]\n${page}`).join('\n\n') : '';
  }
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
parentPort!.postMessage({ text: text.slice(0, maxChars), truncated: text.length > maxChars });
