import { Capacitor } from '@capacitor/core';
import type { OpenedDatabase } from './browser/openBrowserDatabase';
import { DbError } from './driver';

/**
 * Единая точка открытия базы. Экранам и сервисам всё равно, где она живёт.
 *
 * На телефоне здесь будет нативный драйвер SQLite + SQLCipher с ключом из
 * защищённого хранилища (Keychain / Keystore). Он появится после спайка 1:
 * без сборки на реальном телефоне его не проверить.
 */
export async function openDatabase(): Promise<OpenedDatabase> {
  if (Capacitor.isNativePlatform()) {
    throw new DbError('Нативная зашифрованная база ещё не подключена (этап 2, после спайка 1).');
  }
  const { openBrowserDatabase } = await import('./browser/openBrowserDatabase');
  return openBrowserDatabase();
}

export type { OpenedDatabase } from './browser/openBrowserDatabase';
