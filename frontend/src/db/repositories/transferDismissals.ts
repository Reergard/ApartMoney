import type { Id } from '@apartmoney/core';
import type { RepoContext } from '../context';
import { readText } from '../rows';

/** Пары «похоже на перевод», от которых человек отказался. Удаляются вместе с операцией. */
export function transferDismissalsRepository({ db, now }: RepoContext) {
  return {
    async list(): Promise<{ outgoingId: Id; incomingId: Id }[]> {
      const rows = await db.all(
        'SELECT outgoing_id, incoming_id FROM dismissed_transfer_pairs ORDER BY created_at, outgoing_id',
      );
      return rows.map((row) => ({
        outgoingId: readText(row.outgoing_id, 'dismissed.outgoing_id'),
        incomingId: readText(row.incoming_id, 'dismissed.incoming_id'),
      }));
    },

    async add(outgoingId: Id, incomingId: Id): Promise<void> {
      await db.run(
        `INSERT OR IGNORE INTO dismissed_transfer_pairs (outgoing_id, incoming_id, created_at)
         VALUES (?, ?, ?)`,
        [outgoingId, incomingId, now()],
      );
    },
  };
}

export type TransferDismissalsRepository = ReturnType<typeof transferDismissalsRepository>;
