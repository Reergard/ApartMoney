import type { CurrencyCode } from '../money/money';
import { importCamt, looksLikeCamt } from './camt';
import { importGpc, looksLikeGpc } from './gpc';
import { importPdfLines } from './pdf';
import { importTable } from './tabular';
import { decodeText, parseDelimited } from './text';
import { ImportError } from './types';
import type { ParsedStatement } from './types';
import { readXlsxRows } from './xlsx';

/*
 * Вход импорта: файл любого формата. Формат определяется по содержимому, а не по имени:
 * телефон часто теряет расширение. Банк — по названиям колонок, по коду банка своего счёта
 * или по тексту PDF.
 */

export type FileKind = 'pdf' | 'xlsx' | 'xls' | 'docx' | 'zip' | 'text';

function startsWith(bytes: Uint8Array, signature: readonly number[]): boolean {
  return signature.every((b, i) => bytes[i] === b);
}

function containsAscii(bytes: Uint8Array, needle: string): boolean {
  const n = Array.from(needle, (c) => c.charCodeAt(0));
  outer: for (let i = 0; i <= bytes.length - n.length; i++) {
    for (let j = 0; j < n.length; j++) if (bytes[i + j] !== n[j]) continue outer;
    return true;
  }
  return false;
}

export function detectFileKind(bytes: Uint8Array): FileKind {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46])) return 'pdf';
  if (startsWith(bytes, [0x50, 0x4b])) {
    if (containsAscii(bytes, 'xl/')) return 'xlsx';
    if (containsAscii(bytes, 'word/')) return 'docx';
    return 'zip';
  }
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0])) return 'xls';
  return 'text';
}

export type StatementFile = {
  bytes: Uint8Array;
  /** Строки текста PDF. PDF читает приложение (pdf.js), core получает уже текст. */
  pdfLines?: readonly string[];
};

/** Разбирает файл выписки. Неподдерживаемый формат — ImportError с подсказкой, что делать. */
export function parseStatementFile(
  file: StatementFile,
  fallbackCurrency: CurrencyCode = 'CZK',
): ParsedStatement {
  const kind = detectFileKind(file.bytes);
  switch (kind) {
    case 'pdf':
      if (!file.pdfLines) throw new ImportError('PDF нужно сначала прочитать');
      return importPdfLines(file.pdfLines, fallbackCurrency);
    case 'xlsx':
      return importTable(readXlsxRows(file.bytes), 'xlsx', fallbackCurrency);
    case 'xls':
      throw new ImportError('Старый формат Excel (XLS) не читается. Скачай выписку в XLSX или CSV');
    case 'docx':
      throw new ImportError('Это документ Word, а не выписка. Скачай выписку в CSV, XLSX или PDF');
    case 'zip':
      throw new ImportError('Это архив. Распакуй его и выбери файл выписки');
    case 'text': {
      const text = decodeText(file.bytes);
      if (looksLikeGpc(text)) return importGpc(text, fallbackCurrency);
      if (looksLikeCamt(text)) return importCamt(text, fallbackCurrency);
      const head = text.trimStart();
      if (head.startsWith('<')) {
        throw new ImportError('Этот XML не похож на выписку camt.053. Попробуй CSV или XLSX');
      }
      if (
        head.startsWith('{') ||
        head.startsWith('[') ||
        /<OFX>|OFXHEADER/i.test(head.slice(0, 200))
      ) {
        throw new ImportError(
          'JSON и OFX не поддерживаются: банк их отключает. Скачай CSV или XLSX',
        );
      }
      if (text.slice(0, 2000).includes(String.fromCharCode(0)))
        throw new ImportError('Не похоже на выписку');
      return importTable(parseDelimited(text), 'csv', fallbackCurrency);
    }
  }
}
