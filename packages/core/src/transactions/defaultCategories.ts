import type { CategoryKind } from '../types/category';

/**
 * Базовый набор категорий (согласован с пользователем 2026-12-19).
 * id постоянные: по ним миграция не создаёт дубли, а правила (этап 10) могут на них ссылаться.
 */
export const DEFAULT_CATEGORIES: readonly { id: string; name: string; kind: CategoryKind }[] = [
  { id: 'sys-groceries', name: 'Продукты', kind: 'expense' },
  { id: 'sys-cafe', name: 'Кафе и рестораны', kind: 'expense' },
  { id: 'sys-housing', name: 'Жильё', kind: 'expense' },
  { id: 'sys-utilities', name: 'Коммунальные', kind: 'expense' },
  { id: 'sys-transport', name: 'Транспорт', kind: 'expense' },
  { id: 'sys-telecom', name: 'Связь и интернет', kind: 'expense' },
  { id: 'sys-health', name: 'Здоровье', kind: 'expense' },
  { id: 'sys-clothes', name: 'Одежда', kind: 'expense' },
  { id: 'sys-subscriptions', name: 'Подписки', kind: 'expense' },
  { id: 'sys-loans', name: 'Кредиты', kind: 'expense' },
  { id: 'sys-taxes', name: 'Налоги и страховки', kind: 'expense' },
  { id: 'sys-fun', name: 'Развлечения', kind: 'expense' },
  { id: 'sys-gifts', name: 'Подарки', kind: 'expense' },
  { id: 'sys-investments', name: 'Инвестиции', kind: 'expense' },
  { id: 'sys-other-expense', name: 'Прочее', kind: 'expense' },
  { id: 'sys-salary', name: 'Зарплата', kind: 'income' },
  { id: 'sys-refund', name: 'Возврат', kind: 'income' },
  { id: 'sys-other-income', name: 'Прочий доход', kind: 'income' },
];

export const CATEGORY_NAME_MAX = 40;

/** Проверка названия категории: не пустое, не длинное, без повторов внутри вида. */
export function validateCategoryName(
  name: string,
  existing: readonly { id: string; name: string }[],
  selfId?: string,
): string | null {
  const trimmed = name.trim();
  if (trimmed === '') return 'Как называется категория?';
  if (trimmed.length > CATEGORY_NAME_MAX) return `Не длиннее ${CATEGORY_NAME_MAX} символов`;
  const lower = trimmed.toLocaleLowerCase('ru');
  if (existing.some((c) => c.id !== selfId && c.name.trim().toLocaleLowerCase('ru') === lower)) {
    return 'Такая категория уже есть';
  }
  return null;
}
