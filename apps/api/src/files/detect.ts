import { extname } from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import { unzipSync } from 'fflate';
import { CODE_EXTENSIONS } from '@whsto/core';
import { AppError } from '../errors.ts';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const TEXT_TYPES: Record<string, string> = {
  '.txt': 'text/plain', '.md': 'text/markdown', '.csv': 'text/csv',
  // Source code is stored as plain text, so it can be read but never opens as a page or a script.
  ...Object.fromEntries(CODE_EXTENSIONS.map((e) => [`.${e}`, 'text/plain'])),
};
const BINARY_TYPES: Record<string, 'image' | 'document'> = {
  'image/png': 'image', 'image/jpeg': 'image', 'image/webp': 'image', 'image/gif': 'image',
  'application/pdf': 'document', [DOCX]: 'document', [XLSX]: 'document', [PPTX]: 'document',
};
/** Office files are zip archives; this stops small archives that expand to fill memory. */
const MAX_UNZIPPED = 120 * 1024 * 1024;

export interface FileKind { mime: string; ext: string; kind: 'image' | 'document' }

export function decodeText(data: Buffer): string | null {
  if (data[0] === 0xff && data[1] === 0xfe) return new TextDecoder('utf-16le').decode(data);
  if (data[0] === 0xfe && data[1] === 0xff) return new TextDecoder('utf-16be').decode(data);
  if (data.includes(0)) return null;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    // Older Arabic and French spreadsheets are commonly exported in this encoding.
    return new TextDecoder('windows-1256').decode(data);
  }
}

/** Decides the type from the content. The declared MIME type is never trusted. */
export async function detectFile(name: string, data: Buffer): Promise<FileKind> {
  const found = await fileTypeFromBuffer(data);
  const ext = extname(name).toLowerCase();
  // XML, SVG and pages are recognised by their first line; they are kept as source code.
  if (found && !(found.mime === 'application/xml' && TEXT_TYPES[ext])) {
    const kind = BINARY_TYPES[found.mime];
    if (!kind) throw new AppError(415, 'file_type');
    if (found.mime === DOCX || found.mime === XLSX || found.mime === PPTX) assertSafeArchive(data);
    return { mime: found.mime, ext: found.ext, kind };
  }
  const mime = TEXT_TYPES[ext];
  if (!mime || decodeText(data) === null) throw new AppError(415, 'file_type');
  return { mime, ext: ext.slice(1), kind: 'document' };
}

function assertSafeArchive(data: Buffer) {
  let total = 0;
  try {
    // The filter reads declared sizes from the directory; returning false extracts nothing.
    unzipSync(data, { filter: (file) => { total += file.originalSize; return false; } });
  } catch {
    throw new AppError(415, 'file_type');
  }
  if (total > MAX_UNZIPPED) throw new AppError(413, 'file_size');
}

/** Keeps letters of every language; drops path and control characters. */
export function safeName(name: string): string {
  const clean = name.normalize('NFC').replace(/[\\/\p{C}]+/gu, ' ').replace(/\s+/g, ' ').trim();
  if (clean.length <= 200) return clean || 'file';
  const ext = extname(clean).slice(0, 12);
  return clean.slice(0, 200 - ext.length) + ext;
}
