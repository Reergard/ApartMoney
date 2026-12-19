import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { FilePicker } from '@capawesome/capacitor-file-picker';
import { CapacitorShareTarget } from '@capgo/capacitor-share-target';

// Спайк 3. Временный код: файл выписки приходит двумя путями — кнопкой выбора
// и через системное «Поделиться». Принимаем любой файл, определяем формат по
// содержимому и показываем, что из него читается. Разбор выписок — этап 6.

export interface FilePreview {
  source: 'выбор файла' | 'Поделиться';
  name: string;
  mimeType: string;
  bytes: number;
  format: string;
  details: string;
  firstLines: string[];
}

type Detected = 'pdf' | 'xlsx' | 'docx' | 'zip' | 'ole' | 'xml' | 'json' | 'text' | 'binary';

const FORMAT_LABEL: Record<Detected, string> = {
  pdf: 'PDF',
  xlsx: 'Excel XLSX',
  docx: 'Word DOCX',
  zip: 'ZIP-архив',
  ole: 'старый Excel XLS или Word DOC',
  xml: 'XML',
  json: 'JSON',
  text: 'текст (CSV, GPC/ABO, TXT, OFX)',
  binary: 'неизвестный двоичный файл',
};

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  return signature.every((b, i) => bytes[i] === b);
}

function containsAscii(bytes: Uint8Array, needle: string): boolean {
  // Имена файлов внутри ZIP хранятся открытым текстом, этого хватает, чтобы
  // отличить XLSX (xl/) от DOCX (word/) без распаковки.
  const n = Array.from(needle, (c) => c.charCodeAt(0));
  outer: for (let i = 0; i <= bytes.length - n.length; i++) {
    for (let j = 0; j < n.length; j++) if (bytes[i + j] !== n[j]) continue outer;
    return true;
  }
  return false;
}

function detect(bytes: Uint8Array, text: string, utf16: boolean): Detected {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46])) return 'pdf'; // %PDF
  if (startsWith(bytes, [0x50, 0x4b])) {
    if (containsAscii(bytes, 'xl/')) return 'xlsx';
    if (containsAscii(bytes, 'word/')) return 'docx';
    return 'zip';
  }
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0])) return 'ole';
  const head = text.trimStart().slice(0, 64);
  if (head.startsWith('<?xml') || head.startsWith('<')) return 'xml';
  if (head.startsWith('{') || head.startsWith('[')) return 'json';
  if (utf16) return 'text'; // в UTF-16 нулевые байты — норма, это не двоичный файл
  const sample = bytes.subarray(0, 4096);
  const zeros = sample.filter((b) => b === 0).length;
  return zeros > 0 ? 'binary' : 'text';
}

// Кодировку определяем по BOM: George отдаёт CSV в UTF-16LE с BOM (FF FE).
// Без BOM пробуем UTF-8 строго, при ошибке — windows-1250.
function decodeText(bytes: Uint8Array): { text: string; encoding: string; utf16: boolean } {
  if (startsWith(bytes, [0xff, 0xfe])) {
    return {
      text: new TextDecoder('utf-16le').decode(bytes.subarray(2)),
      encoding: 'UTF-16LE (BOM)',
      utf16: true,
    };
  }
  if (startsWith(bytes, [0xfe, 0xff])) {
    return {
      text: new TextDecoder('utf-16be').decode(bytes.subarray(2)),
      encoding: 'UTF-16BE (BOM)',
      utf16: true,
    };
  }
  if (startsWith(bytes, [0xef, 0xbb, 0xbf])) {
    return {
      text: new TextDecoder('utf-8').decode(bytes.subarray(3)),
      encoding: 'UTF-8 (BOM)',
      utf16: false,
    };
  }
  try {
    return {
      text: new TextDecoder('utf-8', { fatal: true }).decode(bytes),
      encoding: 'UTF-8',
      utf16: false,
    };
  } catch {
    return {
      text: new TextDecoder('windows-1250').decode(bytes),
      encoding: 'windows-1250',
      utf16: false,
    };
  }
}

async function preview(
  source: FilePreview['source'],
  name: string,
  mimeType: string,
  bytes: Uint8Array,
): Promise<FilePreview> {
  const { text, encoding, utf16 } = decodeText(bytes);
  const kind = detect(bytes, text, utf16);
  const base = { source, name, mimeType, bytes: bytes.length, format: FORMAT_LABEL[kind] };

  if (kind === 'pdf') {
    // pdf.js тяжёлый, грузим его только когда пришёл PDF.
    const { readPdfText } = await import('./pdfText');
    const pdf = await readPdfText(bytes);
    const details =
      pdf.chars === 0
        ? `страниц: ${pdf.pages}; текста нет — похоже на скан, нужен OCR`
        : `страниц: ${pdf.pages}; символов на 1-й странице: ${pdf.chars}`;
    return { ...base, details, firstLines: pdf.firstLines };
  }
  if (kind === 'xml' || kind === 'json' || kind === 'text') {
    return {
      ...base,
      details: `кодировка ${encoding}`,
      firstLines: text.split(/\r?\n/).slice(0, 8),
    };
  }
  return { ...base, details: 'содержимое не показываем', firstLines: [] };
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function pickStatementFile(): Promise<FilePreview | null> {
  // Без фильтра типов: GPC, OFX и часть CSV телефон не узнаёт по MIME и иначе прячет.
  const result = await FilePicker.pickFiles({ limit: 1, readData: true });
  const file = result.files[0];
  if (!file) return null;
  if (!file.data) throw new Error('Плагин не вернул содержимое файла');
  return preview('выбор файла', file.name, file.mimeType, base64ToBytes(file.data));
}

async function readSharedFile(uri: string): Promise<Uint8Array> {
  // Плагин копирует файл в кэш приложения и отдаёт абсолютный путь.
  const fileUrl = uri.startsWith('/') ? `file://${uri}` : uri;
  const response = await fetch(Capacitor.convertFileSrc(fileUrl));
  if (!response.ok) throw new Error(`Не удалось прочитать ${uri}`);
  return new Uint8Array(await response.arrayBuffer());
}

export async function listenForSharedFiles(
  onFile: (file: FilePreview) => void,
  onError: (message: string) => void,
): Promise<PluginListenerHandle | null> {
  if (!Capacitor.isNativePlatform()) return null;
  return CapacitorShareTarget.addListener('shareReceived', (event) => {
    if (event.files.length === 0) {
      onError(`Пришёл текст без файла: ${event.texts.join(' ').slice(0, 80)}`);
      return;
    }
    for (const file of event.files) {
      readSharedFile(file.uri)
        .then((bytes) => preview('Поделиться', file.name, file.mimeType, bytes))
        .then(onFile)
        .catch((error: unknown) => onError(String(error)));
    }
  });
}
