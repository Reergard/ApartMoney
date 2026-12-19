import type { Category, CategoryKind, Id } from '@apartmoney/core';
import type { SqlRow } from '../driver';
import { DbError } from '../driver';
import type { RepoContext } from '../context';
import { enumValues, readBool, readEnum, readText, readTextOrNull, toBool } from '../rows';

export const CATEGORY_KINDS = enumValues<CategoryKind>()(['expense', 'income']);

export type NewCategory = Omit<Category, 'id'>;

const COLUMNS = 'id, name, kind, parent_id, is_system';

export function categoriesRepository({ db, newId, now }: RepoContext) {
  return {
    async list(options: { kind?: CategoryKind } = {}): Promise<Category[]> {
      const rows = options.kind
        ? await db.all(`SELECT ${COLUMNS} FROM categories WHERE kind = ? ORDER BY name, id`, [
            options.kind,
          ])
        : await db.all(`SELECT ${COLUMNS} FROM categories ORDER BY kind, name, id`);
      return rows.map(fromRow);
    },

    async get(id: Id): Promise<Category | null> {
      const row = await db.get(`SELECT ${COLUMNS} FROM categories WHERE id = ?`, [id]);
      return row ? fromRow(row) : null;
    },

    async create(input: NewCategory): Promise<Category> {
      const category: Category = { ...input, id: newId() };
      const at = now();
      await db.run(
        `INSERT INTO categories (${COLUMNS}, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          category.id,
          category.name,
          category.kind,
          category.parentId,
          toBool(category.isSystem),
          at,
          at,
        ],
      );
      return category;
    },

    async update(category: Category): Promise<void> {
      const { changes } = await db.run(
        'UPDATE categories SET name = ?, kind = ?, parent_id = ?, is_system = ?, updated_at = ? WHERE id = ?',
        [
          category.name,
          category.kind,
          category.parentId,
          toBool(category.isSystem),
          now(),
          category.id,
        ],
      );
      if (changes === 0) throw new DbError(`категория ${category.id} не найдена`);
    },

    /** Сколько операций в категории: показывается перед удалением. */
    async usage(id: Id): Promise<number> {
      const row = await db.get('SELECT count(*) AS n FROM transactions WHERE category_id = ?', [
        id,
      ]);
      return Number(row?.n ?? 0);
    },

    /** Операции этой категории остаются без категории, вложенные поднимаются на верхний уровень. */
    async remove(id: Id): Promise<void> {
      await db.run('DELETE FROM categories WHERE id = ?', [id]);
    },
  };
}

export type CategoriesRepository = ReturnType<typeof categoriesRepository>;

function fromRow(row: SqlRow): Category {
  return {
    id: readText(row.id, 'categories.id'),
    name: readText(row.name, 'categories.name'),
    kind: readEnum(row.kind, CATEGORY_KINDS, 'categories.kind'),
    parentId: readTextOrNull(row.parent_id, 'categories.parent_id'),
    isSystem: readBool(row.is_system, 'categories.is_system'),
  };
}
