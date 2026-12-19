import { Capacitor } from '@capacitor/core';
import {
  CapacitorSQLite,
  SQLiteConnection,
  type SQLiteDBConnection,
} from '@capacitor-community/sqlite';

// Спайк 1. Временный код: проверяет, что SQLCipher-база пишется, читается,
// переживает перезапуск и действительно зашифрована. Настоящий слой базы — этап 2.

const DB_NAME = 'apartmoney_spike';
const sqlite = new SQLiteConnection(CapacitorSQLite);

export interface DbSpikeResult {
  encrypted: boolean;
  secretWasStored: boolean;
  rows: number;
  lastRuns: string[];
}

function randomPassphrase(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function openConnection(): Promise<SQLiteDBConnection> {
  const consistency = await sqlite.checkConnectionsConsistency();
  const exists = (await sqlite.isConnection(DB_NAME, false)).result;
  const db =
    consistency.result && exists
      ? await sqlite.retrieveConnection(DB_NAME, false)
      : await sqlite.createConnection(DB_NAME, true, 'secret', 1, false);
  await db.open();
  return db;
}

export async function runDbSpike(): Promise<DbSpikeResult> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('Шифрованная база работает только на телефоне');
  }

  // В спайке пароль случайный и лежит в Android Keystore через плагин.
  // Как пароль будет связан с фразой восстановления — решается на этапе 16.
  const secretWasStored = (await sqlite.isSecretStored()).result ?? false;
  if (!secretWasStored) {
    await sqlite.setEncryptionSecret(randomPassphrase());
  }

  const db = await openConnection();
  try {
    await db.execute(
      `CREATE TABLE IF NOT EXISTS spike_runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at TEXT NOT NULL,
        amount_minor INTEGER NOT NULL
      );`,
    );
    await db.run('INSERT INTO spike_runs (created_at, amount_minor) VALUES (?, ?);', [
      new Date().toISOString(),
      123_456,
    ]);
    const count = await db.query('SELECT COUNT(*) AS n FROM spike_runs;');
    const last = await db.query(
      'SELECT created_at, amount_minor FROM spike_runs ORDER BY id DESC LIMIT 5;',
    );
    const encrypted = (await sqlite.isDatabaseEncrypted(DB_NAME)).result ?? false;

    const rows = Number((count.values?.[0] as { n?: number } | undefined)?.n ?? 0);
    const lastRuns = (last.values ?? []).map((row) => {
      const r = row as { created_at: string; amount_minor: number };
      return `${r.created_at} · ${r.amount_minor}`;
    });
    return { encrypted, secretWasStored, rows, lastRuns };
  } finally {
    await sqlite.closeConnection(DB_NAME, false);
  }
}

export async function deleteSpikeDb(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  const db = await openConnection();
  await db.delete();
  await sqlite.closeConnection(DB_NAME, false);
}
