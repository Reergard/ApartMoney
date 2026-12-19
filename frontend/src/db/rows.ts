import type { CurrencyCode } from '@apartmoney/core';
import { isCurrencyCode } from '@apartmoney/core';
import type { SqlValue } from './driver';
import { DbError } from './driver';

/*
 * Перевод между строкой SQLite и типами core. Строка из базы проверяется:
 * если в файле что-то не то, лучше упасть с понятной ошибкой, чем молча
 * посчитать светофор по мусору.
 */

export function toBool(value: boolean): 0 | 1 {
  return value ? 1 : 0;
}

export function readBool(value: SqlValue, field: string): boolean {
  if (value === 0) return false;
  if (value === 1) return true;
  throw new DbError(`${field}: ожидалось 0 или 1, получено ${String(value)}`);
}

export function readText(value: SqlValue, field: string): string {
  if (typeof value !== 'string') throw new DbError(`${field}: ожидался текст`);
  return value;
}

export function readTextOrNull(value: SqlValue, field: string): string | null {
  return value === null ? null : readText(value, field);
}

export function readInt(value: SqlValue, field: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new DbError(`${field}: ожидалось целое число`);
  }
  return value;
}

export function readIntOrNull(value: SqlValue, field: string): number | null {
  return value === null ? null : readInt(value, field);
}

export function readCurrency(value: SqlValue, field: string): CurrencyCode {
  const text = readText(value, field);
  if (!isCurrencyCode(text)) throw new DbError(`${field}: неизвестная валюта ${text}`);
  return text;
}

/**
 * Список допустимых значений строкового типа из core. Если в типе появится
 * новое значение, а в списке его нет, TypeScript не соберёт проект.
 */
export function enumValues<T extends string>() {
  return <const L extends readonly T[]>(
    list: L & ([T] extends [L[number]] ? unknown : 'в списке не хватает значений'),
  ) => list as readonly T[];
}

export function readEnum<T extends string>(
  value: SqlValue,
  allowed: readonly T[],
  field: string,
): T {
  const text = readText(value, field);
  if (!(allowed as readonly string[]).includes(text)) {
    throw new DbError(`${field}: недопустимое значение ${text}`);
  }
  return text as T;
}

/** Целое для записи в INTEGER-колонку. Дробь до базы не доходит. */
export function writeInt(value: number, field: string): number {
  if (!Number.isSafeInteger(value))
    throw new DbError(`${field}: ожидалось целое число, получено ${value}`);
  return value;
}

export function writeIntOrNull(value: number | null, field: string): number | null {
  return value === null ? null : writeInt(value, field);
}
