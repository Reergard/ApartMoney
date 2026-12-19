import { migration001 } from './001_initial';
import { migration002 } from './002_settings';
import type { Migration } from './types';

/** Все шаги по порядку. Новый шаг — новый файл и строка в конце списка. */
export const migrations: readonly Migration[] = [migration001, migration002];

export type { Migration } from './types';
