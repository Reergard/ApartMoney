import { getDocument, GlobalWorkerOptions, PasswordException } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

/*
 * Текст PDF построчно для импорта (запасной путь). Кусочки текста склеиваются в строки
 * по вертикальной координате, внутри строки — слева направо через « | ».
 * Модуль грузится только когда пришёл PDF: pdf.js тяжёлый.
 */

GlobalWorkerOptions.workerSrc = workerUrl;

type TextItemLike = { str: string; transform: number[] };

function isTextItem(item: unknown): item is TextItemLike {
  return typeof item === 'object' && item !== null && 'str' in item && 'transform' in item;
}

export async function readPdfLines(bytes: Uint8Array): Promise<string[]> {
  try {
    // pdf.js забирает буфер себе, поэтому отдаём копию.
    const pdf = await getDocument({ data: bytes.slice() }).promise;
    const lines: string[] = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      // Кусочки одной визуальной строки могут отличаться по высоте на 1–2 единицы.
      const items = (content.items as unknown[])
        .filter(isTextItem)
        .filter((item) => item.str.trim() !== '')
        .map((item) => ({ x: item.transform[4] ?? 0, y: item.transform[5] ?? 0, s: item.str }))
        .sort((a, b) => b.y - a.y || a.x - b.x);
      const rows: { y: number; parts: { x: number; s: string }[] }[] = [];
      for (const item of items) {
        const row = rows.at(-1);
        if (row && Math.abs(row.y - item.y) <= 2) row.parts.push(item);
        else rows.push({ y: item.y, parts: [item] });
      }
      for (const row of rows) {
        lines.push(
          row.parts
            .sort((a, b) => a.x - b.x)
            .map((part) => part.s.trim())
            .join(' | '),
        );
      }
    }
    return lines;
  } catch (error) {
    if (error instanceof PasswordException) throw new Error('PDF защищён паролем');
    throw error;
  }
}
