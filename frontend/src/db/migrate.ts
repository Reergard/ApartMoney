import type { SqlDriver } from './driver';
import { DbError } from './driver';
import type { Migration } from './migrations';
import { migrations as allMigrations } from './migrations';

export type MigrationReport = {
  from: number;
  to: number;
  applied: string[];
};

/**
 * Доводит схему до последней версии. Версия лежит в `PRAGMA user_version`
 * внутри самого файла базы, поэтому переезжает вместе с бэкапом.
 *
 * Каждый шаг — отдельная транзакция вместе с записью версии. Если шаг упал,
 * база остаётся на прошлой версии, а ошибка уходит наверх.
 * База новее приложения не трогается: это ошибка, а не повод что-то удалить.
 */
export async function migrate(
  driver: SqlDriver,
  migrations: readonly Migration[] = allMigrations,
): Promise<MigrationReport> {
  assertSequential(migrations);
  const from = await readVersion(driver);
  const latest = migrations.at(-1)?.version ?? 0;
  if (from > latest) {
    throw new DbError(
      `база версии ${from}, а приложение знает только до ${latest}. Обнови приложение.`,
    );
  }

  const applied: string[] = [];
  for (const step of migrations) {
    if (step.version <= from) continue;
    await driver.transaction(async (tx) => {
      for (const statement of splitStatements(step.sql)) await tx.run(statement);
      // PRAGMA не принимает параметры; версия — проверенное целое.
      await tx.run(`PRAGMA user_version = ${step.version}`);
    });
    applied.push(`${step.version}_${step.name}`);
  }
  return { from, to: Math.max(from, latest), applied };
}

export async function readVersion(driver: SqlDriver): Promise<number> {
  const row = await driver.get<{ user_version: number }>('PRAGMA user_version');
  return Number(row?.user_version ?? 0);
}

function assertSequential(migrations: readonly Migration[]): void {
  migrations.forEach((step, index) => {
    if (step.version !== index + 1) {
      throw new DbError(
        `миграция «${step.name}»: ожидалась версия ${index + 1}, а стоит ${step.version}`,
      );
    }
  });
}

/**
 * Делит текст миграции на команды по `;` в конце строки.
 * Триггеры с `;` внутри тела в этом формате писать нельзя — для них понадобится
 * отдельный разделитель, когда они появятся.
 */
export function splitStatements(sql: string): string[] {
  return sql
    .split(/;\s*(?:\n|$)/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}
