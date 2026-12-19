import { useEffect, useSyncExternalStore } from 'react';
import { Capacitor } from '@capacitor/core';
import { CapacitorShareTarget } from '@capgo/capacitor-share-target';
import type { PickedFile } from './pickFile';

/*
 * Файл, пришедший через системное «Поделиться → ApartMoney» (только Android).
 * Слушатель ставится один раз в каркасе вкладок; экран операций забирает файл и открывает импорт.
 */

let pending: PickedFile | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function takeSharedFile(): PickedFile | null {
  const file = pending;
  pending = null;
  emit();
  return file;
}

export function useSharedFile(): PickedFile | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => pending,
  );
}

async function readSharedFile(uri: string): Promise<Uint8Array> {
  // Плагин копирует файл в кэш приложения и отдаёт путь.
  const fileUrl = uri.startsWith('/') ? `file://${uri}` : uri;
  const response = await fetch(Capacitor.convertFileSrc(fileUrl));
  if (!response.ok) throw new Error('Не удалось прочитать присланный файл');
  return new Uint8Array(await response.arrayBuffer());
}

/** Подписка на «Поделиться». Пришёл файл — запоминаем его и вызываем onFile (например, переход на «Операции»). */
export function useShareTarget(onFile: () => void) {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let active = true;
    const handle = CapacitorShareTarget.addListener('shareReceived', (event) => {
      const file = event.files[0];
      if (!file) return;
      readSharedFile(file.uri).then(
        (bytes) => {
          if (!active) return;
          pending = { name: file.name, bytes };
          emit();
          onFile();
        },
        () => undefined,
      );
    });
    return () => {
      active = false;
      void handle.then((h) => h.remove());
    };
  }, [onFile]);
}
