import { strFromU8, unzipSync } from 'fflate';
import { child, children, descendants, parseXml } from './xml';
import type { XmlNode } from './xml';
import { ImportError } from './types';

/*
 * Таблица из первого листа XLSX. Только значения ячеек: формулы, стили и даты-стили не нужны —
 * дата в ячейке приходит числом Excel и распознаётся в колонке даты.
 */

export function readXlsxRows(bytes: Uint8Array): string[][] {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (f) =>
        (f.name.startsWith('xl/') && f.name.endsWith('.xml')) || f.name.endsWith('.rels'),
    });
  } catch {
    throw new ImportError('Файл XLSX повреждён');
  }
  const sheetPath = firstSheetPath(files);
  const sheet = files[sheetPath];
  if (!sheet) throw new ImportError('В файле XLSX нет листов');
  const shared = readSharedStrings(files['xl/sharedStrings.xml']);
  const doc = parseXml(strFromU8(sheet));
  const rows: string[][] = [];
  for (const row of descendants(doc, 'row')) {
    const cells: string[] = [];
    for (const c of children(row, 'c')) {
      const col = columnIndex(c.attrs.r ?? '') ?? cells.length;
      while (cells.length < col) cells.push('');
      cells[col] = cellValue(c, shared);
    }
    if (cells.some((v) => v.trim() !== '')) rows.push(cells);
  }
  return rows;
}

function firstSheetPath(files: Record<string, Uint8Array>): string {
  const workbook = files['xl/workbook.xml'];
  const rels = files['xl/_rels/workbook.xml.rels'];
  if (workbook && rels) {
    const firstSheet = descendants(parseXml(strFromU8(workbook)), 'sheet')[0];
    const relId = firstSheet?.attrs.id;
    const rel = descendants(parseXml(strFromU8(rels)), 'Relationship').find(
      (r) => r.attrs.Id === relId,
    );
    const target = rel?.attrs.Target;
    if (target)
      return target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
  }
  const sheets = Object.keys(files)
    .filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n))
    .sort((a, b) => sheetNo(a) - sheetNo(b));
  return sheets[0] ?? '';
}

function sheetNo(path: string): number {
  return Number(/sheet(\d+)\.xml$/.exec(path)?.[1] ?? 0);
}

function readSharedStrings(bytes: Uint8Array | undefined): string[] {
  if (!bytes) return [];
  return descendants(parseXml(strFromU8(bytes)), 'si').map(joinText);
}

/** Текст строки: <t> напрямую или куски <r><t>. */
function joinText(node: XmlNode): string {
  return descendants(node, 't')
    .map((t) => t.text)
    .join('');
}

function cellValue(c: XmlNode, shared: string[]): string {
  const type = c.attrs.t;
  if (type === 'inlineStr') return joinText(child(c, 'is') ?? c);
  const v = child(c, 'v')?.text ?? '';
  if (type === 's') return shared[Number(v)] ?? '';
  if (type === 'b') return v === '1' ? 'TRUE' : 'FALSE';
  return v;
}

/** «C12» → 2. */
function columnIndex(ref: string): number | null {
  const letters = /^([A-Z]+)/.exec(ref)?.[1];
  if (!letters) return null;
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}
