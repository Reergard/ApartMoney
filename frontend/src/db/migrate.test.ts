import initSqlJs from 'sql.js';
import { describe, expect, it } from 'vitest';
import { migrate, readVersion, splitStatements } from './migrate';
import { migrations } from './migrations';
import { SqlJsDriver } from './sqljsDriver';

async function emptyDriver() {
  const SQL = await initSqlJs();
  return new SqlJsDriver(new SQL.Database());
}

describe('migrate', () => {
  it('создаёт схему с нуля и записывает версию', async () => {
    const driver = await emptyDriver();
    const report = await migrate(driver);
    expect(report).toEqual({
      from: 0,
      to: migrations.length,
      applied: ['1_initial', '2_settings'],
    });
    expect(await readVersion(driver)).toBe(migrations.length);
    const tables = await driver.all<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    );
    expect(tables.map((t) => t.name)).toEqual([
      'accounts',
      'categories',
      'payment_instances',
      'projects',
      'recurring_payments',
      'settings',
      'transactions',
    ]);
  });

  it('повторный запуск ничего не делает', async () => {
    const driver = await emptyDriver();
    await migrate(driver);
    const again = await migrate(driver);
    expect(again.applied).toEqual([]);
    expect(again.from).toBe(again.to);
  });

  it('упавший шаг откатывается целиком, версия остаётся прежней', async () => {
    const driver = await emptyDriver();
    await migrate(driver);
    const broken = [
      ...migrations,
      {
        version: migrations.length + 1,
        name: 'broken',
        sql: 'CREATE TABLE extra (id TEXT);\nINSERT INTO nowhere VALUES (1);',
      },
    ];
    await expect(migrate(driver, broken)).rejects.toThrow();
    expect(await readVersion(driver)).toBe(migrations.length);
    const extra = await driver.all("SELECT name FROM sqlite_master WHERE name = 'extra'");
    expect(extra).toEqual([]);
  });

  it('применяет только новые шаги', async () => {
    const driver = await emptyDriver();
    await migrate(driver);
    const next = [
      ...migrations,
      {
        version: migrations.length + 1,
        name: 'extra',
        sql: 'CREATE TABLE extra (id TEXT) STRICT;',
      },
    ];
    const report = await migrate(driver, next);
    expect(report).toEqual({
      from: migrations.length,
      to: migrations.length + 1,
      applied: [`${migrations.length + 1}_extra`],
    });
  });

  it('не трогает базу новее приложения', async () => {
    const driver = await emptyDriver();
    await driver.exec('PRAGMA user_version = 99');
    await expect(migrate(driver)).rejects.toThrow(/Обнови приложение/);
  });

  it('требует номера версий подряд', async () => {
    const driver = await emptyDriver();
    await expect(migrate(driver, [{ version: 2, name: 'gap', sql: '' }])).rejects.toThrow(
      /ожидалась версия 1/,
    );
  });

  it('делит текст на команды', () => {
    expect(splitStatements('CREATE TABLE a (x);\n\nCREATE INDEX i ON a (x);\n')).toEqual([
      'CREATE TABLE a (x)',
      'CREATE INDEX i ON a (x)',
    ]);
  });
});
