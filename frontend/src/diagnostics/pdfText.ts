import { getDocument, GlobalWorkerOptions, PasswordException } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// Спайк 3, PDF. Проверяем только одно: достаётся ли из банковского PDF текст
// построчно. Разбор операций из PDF — этап 6, и только как запасной путь.

GlobalWorkerOptions.workerSrc = workerUrl;

export interface PdfTextResult {
  pages: number;
  chars: number;
  firstLines: string[];
}

interface TextItemLike {
  str: string;
  transform: number[];
}

function isTextItem(item: unknown): item is TextItemLike {
  return typeof item === 'object' && item !== null && 'str' in item && 'transform' in item;
}

export async function readPdfText(bytes: Uint8Array): Promise<PdfTextResult> {
  try {
    const pdf = await getDocument({ data: bytes }).promise;
    const page = await pdf.getPage(1);
    const content = await page.getTextContent();

    // Склеиваем кусочки текста в строки по вертикальной координате,
    // чтобы увидеть, сохраняется ли табличная структура выписки.
    const rows = new Map<number, { x: number; s: string }[]>();
    let chars = 0;
    for (const item of content.items) {
      if (!isTextItem(item) || item.str.trim() === '') continue;
      chars += item.str.length;
      const y = Math.round(item.transform[5]);
      const row = rows.get(y) ?? [];
      row.push({ x: item.transform[4], s: item.str });
      rows.set(y, row);
    }
    const firstLines = [...rows.entries()]
      .sort((a, b) => b[0] - a[0])
      .slice(0, 12)
      .map(([, parts]) =>
        parts
          .sort((a, b) => a.x - b.x)
          .map((p) => p.s)
          .join(' | '),
      );
    return { pages: pdf.numPages, chars, firstLines };
  } catch (error) {
    if (error instanceof PasswordException) {
      throw new Error('PDF защищён паролем');
    }
    throw error;
  }
}
