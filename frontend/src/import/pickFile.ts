import { Capacitor } from '@capacitor/core';
import { FilePicker } from '@capawesome/capacitor-file-picker';

/*
 * Выбор файла выписки. На телефоне — системный выбор файлов без фильтра типов:
 * GPC и часть CSV телефон не узнаёт по MIME и иначе прячет. В браузере — обычный <input type=file>.
 */

export type PickedFile = { name: string; bytes: Uint8Array };

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function pickStatementFile(): Promise<PickedFile | null> {
  if (Capacitor.isNativePlatform()) {
    const result = await FilePicker.pickFiles({ limit: 1, readData: true });
    const file = result.files[0];
    if (!file) return null;
    if (!file.data) throw new Error('Не удалось прочитать файл');
    return { name: file.name, bytes: base64ToBytes(file.data) };
  }
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,.txt,.xlsx,.xml,.gpc,.abo,.pdf';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      file
        .arrayBuffer()
        .then((buffer) => resolve({ name: file.name, bytes: new Uint8Array(buffer) }), reject);
    });
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}
