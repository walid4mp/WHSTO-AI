/** Exact answers about spreadsheets. A model reads tables well and adds badly, so the sums are done here. */
export interface Table { name: string; header: string[]; rows: string[][] }

function parseCsv(text: string): string[][] {
  const first = text.slice(0, text.indexOf('\n') + 1 || undefined);
  const comma = [',', ';', '\t', '|'].map((d) => [d, first.split(d).length] as const).sort((a, b) => b[1] - a[1])[0]![0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === comma) { row.push(cell.trim()); cell = ''; } else if (c === '\n') { rows.push([...row, cell.trim()]); row = []; cell = ''; } else if (c !== '\r') cell += c;
  }
  if (cell || row.length) rows.push([...row, cell.trim()]);
  return rows;
}
function toTable(name: string, rows: string[][]): Table | null {
  // A title above the table has fewer cells than the table itself.
  const width = Math.max(0, ...rows.slice(0, 50).map((r) => r.filter(Boolean).length));
  const at = rows.findIndex((r) => r.filter(Boolean).length >= Math.max(1, Math.ceil(width * .6)));
  if (at < 0 || rows.length - at < 2) return null;
  const header = rows[at]!.map((h, i) => h || `Column ${i + 1}`);
  return { name, header, rows: rows.slice(at + 1).filter((r) => r.some(Boolean)) };
}
/** Reads the text that extraction made of a CSV or Excel file. */
export function tablesIn(text: string, mime: string): Table[] {
  if (mime === 'text/csv') return [toTable('', parseCsv(text))].flatMap((t) => t ?? []);
  return text.split(/^\[Sheet: (.*)\]$/m).slice(1).reduce<Table[]>((tables, part, i, all) => {
    if (i % 2) return tables;
    const table = toTable(part, (all[i + 1] ?? '').split('\n').filter(Boolean).map((l) => l.split('\t').map((c) => c.trim())));
    return table ? [...tables, table] : tables;
  }, []);
}

/** 1,234.5 · 1 234,5 · ١٢٣ · 12% · $5 · (3) */
export function toNumber(value: string): number | null {
  let v = value.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/٫/g, '.').replace(/٬/g, ',').replace(/[\s\u00a0\u202f]|[$€£¥%]|\b(DZD|DA|USD|EUR|SAR|AED|MAD|TND|EGP)\b|دج|د\.ج|ريال|درهم/gi, '');
  const negative = /^\(.*\)$/.test(v);
  if (negative) v = v.slice(1, -1);
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(v)) v = v.replaceAll(',', '');
  else if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(v)) v = v.replaceAll('.', '').replace(',', '.');
  else if (/^-?\d+,\d+$/.test(v)) v = v.replace(',', '.');
  if (!/^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(v)) return null;
  return negative ? -Number(v) : Number(v);
}

export const TABLE_OPERATIONS = ['describe', 'count', 'sum', 'average', 'min', 'max', 'rows'] as const;
export const COMPARISONS = ['equals', 'not_equals', 'contains', 'greater', 'less'] as const;
export interface TableQuestion {
  sheet?: string | undefined; operation: (typeof TABLE_OPERATIONS)[number]; column?: string | undefined; group_by?: string | undefined;
  where?: { column: string; is: (typeof COMPARISONS)[number]; value: string }[] | undefined;
}
const MAX_LINES = 60;
const round = (n: number) => Number(n.toPrecision(12));
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function calculate(rows: string[][], operation: TableQuestion['operation'], column: number): string {
  if (operation === 'count') return String(column < 0 ? rows.length : rows.filter((r) => r[column]).length);
  const numbers = rows.flatMap((r) => toNumber(r[column] ?? '') ?? []);
  if (!numbers.length) return 'no numbers';
  const sum = numbers.reduce((a, b) => a + b, 0);
  const value = { sum, average: sum / numbers.length, min: numbers.reduce((a, b) => Math.min(a, b)), max: numbers.reduce((a, b) => Math.max(a, b)) }[operation as 'sum' | 'average' | 'min' | 'max'];
  const skipped = rows.filter((r) => r[column] && toNumber(r[column]) === null).length;
  return `${round(value)} (from ${numbers.length} numbers${skipped ? `; ${skipped} cells are not numbers and were left out` : ''})`;
}
export function askTable(tables: Table[], question: TableQuestion): string {
  const table = question.sheet ? tables.find((t) => same(t.name, question.sheet!)) : tables[0];
  if (!table) return tables.length ? `There is no sheet with that name. Sheets: ${tables.map((t) => t.name).join(', ')}` : 'This file has no table.';
  const find = (name: string) => {
    const at = table.header.findIndex((h) => same(h, name));
    if (at < 0) throw new RangeError(`There is no column "${name}". Columns: ${table.header.join(', ')}`);
    return at;
  };
  try {
    let { rows } = table;
    for (const { column, is, value } of question.where ?? []) {
      const at = find(column);
      const number = toNumber(value);
      rows = rows.filter((r) => {
        const cell = r[at] ?? '';
        const n = toNumber(cell);
        if (is === 'contains') return cell.toLowerCase().includes(value.toLowerCase());
        if (is === 'greater' || is === 'less') return n !== null && number !== null && (is === 'greater' ? n > number : n < number);
        return (same(cell, value) || (n !== null && n === number)) === (is === 'equals');
      });
    }
    if (question.operation === 'describe') {
      const lines = table.header.map((name, i) => {
        const cells = rows.map((r) => r[i] ?? '').filter(Boolean);
        const numbers = cells.flatMap((c) => toNumber(c) ?? []);
        const numeric = numbers.length > 0 && numbers.length >= cells.length * .8;
        return `${name}: ${numeric ? `numbers, sum ${calculate(rows, 'sum', i)}, average ${calculate(rows, 'average', i).split(' ')[0]}, min ${calculate(rows, 'min', i).split(' ')[0]}, max ${calculate(rows, 'max', i).split(' ')[0]}`
          : `text, ${new Set(cells).size} different values, such as ${[...new Set(cells)].slice(0, 4).join(' / ')}`}, ${rows.length - cells.length} empty`;
      });
      return `${tables.length > 1 ? `Sheets: ${tables.map((t) => t.name).join(', ')}. This is "${table.name}".\n` : ''}${rows.length} rows\n${lines.join('\n')}`;
    }
    if (question.operation === 'rows') return [table.header, ...rows.slice(0, MAX_LINES)].map((r) => r.join(' | ')).join('\n') + (rows.length > MAX_LINES ? `\n(${rows.length - MAX_LINES} more rows)` : '');
    if (question.operation !== 'count' && !question.column) return 'Name the column to calculate.';
    const column = question.column ? find(question.column) : -1;
    if (!question.group_by) return calculate(rows, question.operation, column);
    const by = find(question.group_by);
    const groups = new Map<string, string[][]>();
    for (const row of rows) {
      const name = row[by] || '(empty)';
      const group = groups.get(name);
      if (group) group.push(row);
      else groups.set(name, [row]);
    }
    const results = [...groups].map(([name, list]) => [name, calculate(list, question.operation, column)] as const)
      .sort((a, b) => Number.parseFloat(b[1]) - Number.parseFloat(a[1]) || a[0].localeCompare(b[0]));
    return results.slice(0, MAX_LINES).map(([name, value]) => `${name}: ${value}`).join('\n') + (results.length > MAX_LINES ? `\n(${results.length - MAX_LINES} more groups)` : '');
  } catch (error) {
    if (error instanceof RangeError) return error.message;
    throw error;
  }
}
