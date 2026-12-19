import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { validateCategoryName } from '@apartmoney/core';
import type { Category, CategoryKind, Id } from '@apartmoney/core';
import type { Database } from '../db';
import { useDatabase } from './databaseContext';
import { queryKeys } from './queryKeys';

/*
 * Категории: базовый набор (из миграции) и свои. Перевод категорией не является.
 * Удалённая категория снимается с операций, они остаются без категории.
 */

export const CATEGORY_KIND_NAMES: Record<CategoryKind, string> = {
  expense: 'Расходы',
  income: 'Доходы',
};

export class CategoryInputError extends Error {}

export async function createCategory(db: Database, kind: CategoryKind, name: string) {
  const existing = await db.categories.list({ kind });
  const error = validateCategoryName(name, existing);
  if (error) throw new CategoryInputError(error);
  return db.categories.create({ name: name.trim(), kind, parentId: null, isSystem: false });
}

export async function renameCategory(db: Database, category: Category, name: string) {
  const existing = await db.categories.list({ kind: category.kind });
  const error = validateCategoryName(name, existing, category.id);
  if (error) throw new CategoryInputError(error);
  await db.categories.update({ ...category, name: name.trim() });
}

/** По алфавиту, «Прочее» и «Прочий доход» — в конце списка. */
export function sortCategories(categories: readonly Category[]): Category[] {
  const last = (c: Category) => (c.id.startsWith('sys-other') ? 1 : 0);
  return [...categories].sort((a, b) => last(a) - last(b) || a.name.localeCompare(b.name, 'ru'));
}

export function useCategories() {
  const db = useDatabase();
  return useQuery({
    queryKey: queryKeys.categories,
    queryFn: async () => sortCategories(await db.categories.list()),
  });
}

export function useCategoryUsage(id: Id | null) {
  const db = useDatabase();
  return useQuery({
    queryKey: queryKeys.categoryUsage(id ?? ''),
    queryFn: () => db.categories.usage(id ?? ''),
    enabled: id !== null,
  });
}

function useCategoryMutation<T>(fn: (db: Database, input: T) => Promise<unknown>) {
  const db = useDatabase();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: T) => fn(db, input),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.categories }),
        queryClient.invalidateQueries({ queryKey: queryKeys.transactions }),
      ]);
    },
  });
}

export const useCreateCategory = () =>
  useCategoryMutation((db, input: { kind: CategoryKind; name: string }) =>
    createCategory(db, input.kind, input.name),
  );

export const useRenameCategory = () =>
  useCategoryMutation((db, input: { category: Category; name: string }) =>
    renameCategory(db, input.category, input.name),
  );

export const useRemoveCategory = () =>
  useCategoryMutation((db, id: Id) => db.categories.remove(id));
