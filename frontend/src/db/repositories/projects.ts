import type { Id, Project } from '@apartmoney/core';
import type { SqlRow } from '../driver';
import { DbError } from '../driver';
import type { RepoContext } from '../context';
import { readBool, readCurrency, readIntOrNull, readText, toBool, writeIntOrNull } from '../rows';

export type NewProject = Omit<Project, 'id'>;

const COLUMNS = 'id, name, note, target_minor, currency, archived';

export function projectsRepository({ db, newId, now }: RepoContext) {
  return {
    async list(options: { includeArchived?: boolean } = {}): Promise<Project[]> {
      const where = options.includeArchived ? '' : 'WHERE archived = 0';
      const rows = await db.all(
        `SELECT ${COLUMNS} FROM projects ${where} ORDER BY archived, created_at, id`,
      );
      return rows.map(fromRow);
    },

    async get(id: Id): Promise<Project | null> {
      const row = await db.get(`SELECT ${COLUMNS} FROM projects WHERE id = ?`, [id]);
      return row ? fromRow(row) : null;
    },

    async create(input: NewProject): Promise<Project> {
      const project: Project = { ...input, id: newId() };
      const at = now();
      await db.run(
        `INSERT INTO projects (${COLUMNS}, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          project.id,
          project.name,
          project.note,
          writeIntOrNull(project.targetMinor, 'targetMinor'),
          project.currency,
          toBool(project.archived),
          at,
          at,
        ],
      );
      return project;
    },

    async update(project: Project): Promise<void> {
      const { changes } = await db.run(
        'UPDATE projects SET name = ?, note = ?, target_minor = ?, currency = ?, archived = ?, updated_at = ? WHERE id = ?',
        [
          project.name,
          project.note,
          writeIntOrNull(project.targetMinor, 'targetMinor'),
          project.currency,
          toBool(project.archived),
          now(),
          project.id,
        ],
      );
      if (changes === 0) throw new DbError(`проект ${project.id} не найден`);
    },
  };
}

export type ProjectsRepository = ReturnType<typeof projectsRepository>;

function fromRow(row: SqlRow): Project {
  return {
    id: readText(row.id, 'projects.id'),
    name: readText(row.name, 'projects.name'),
    note: readText(row.note, 'projects.note'),
    targetMinor: readIntOrNull(row.target_minor, 'projects.target_minor'),
    currency: readCurrency(row.currency, 'projects.currency'),
    archived: readBool(row.archived, 'projects.archived'),
  };
}
