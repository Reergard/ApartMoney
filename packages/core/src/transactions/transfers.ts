import { daysBetween } from '../periods/payPeriod';
import type { Id } from '../types/account';
import type { Transaction } from '../types/transaction';

/*
 * Внутренние переводы между своими счетами. Это не доход и не расход.
 * Ядро только предлагает пары, отмечает их человек: молча ничего не связываем.
 */

/** Окно поиска пары — решение пользователя 2026-12-19: ±3 дня, сумма совпадает точно. */
export const TRANSFER_MATCH_WINDOW_DAYS = 3;

export function isTransfer(transaction: Pick<Transaction, 'transferGroupId'>): boolean {
  return transaction.transferGroupId !== null;
}

export type TransferCandidate = {
  /** Списание (сумма меньше нуля). */
  outgoing: Transaction;
  /** Зачисление на другой свой счёт (сумма больше нуля). */
  incoming: Transaction;
  /** Сколько дней между ними. */
  daysApart: number;
};

/** Ключ пары для списка отклонённых предложений. */
export function transferPairKey(outgoingId: Id, incomingId: Id): string {
  return `${outgoingId}>${incomingId}`;
}

/**
 * Ищет пары «минус на одном своём счёте — такой же плюс на другом» в пределах окна.
 * Валюта и сумма совпадают точно. Операции, уже связанные в перевод, и отклонённые пары
 * пропускаются. Каждая операция попадает максимум в одну пару: сначала самые близкие по дате.
 */
export function findTransferCandidates(
  transactions: readonly Transaction[],
  options: { windowDays?: number; dismissed?: ReadonlySet<string> } = {},
): TransferCandidate[] {
  const windowDays = options.windowDays ?? TRANSFER_MATCH_WINDOW_DAYS;
  const dismissed = options.dismissed ?? new Set<string>();
  const free = transactions.filter((t) => t.transferGroupId === null);
  const outgoing = free.filter((t) => t.amountMinor < 0);
  const incoming = free.filter((t) => t.amountMinor > 0);

  const all: TransferCandidate[] = [];
  for (const out of outgoing) {
    for (const inc of incoming) {
      if (inc.accountId === out.accountId) continue;
      if (inc.currency !== out.currency || inc.amountMinor !== -out.amountMinor) continue;
      const daysApart = Math.abs(daysBetween(out.bookedOn, inc.bookedOn));
      if (daysApart > windowDays) continue;
      if (dismissed.has(transferPairKey(out.id, inc.id))) continue;
      all.push({ outgoing: out, incoming: inc, daysApart });
    }
  }

  all.sort(
    (a, b) =>
      a.daysApart - b.daysApart ||
      a.outgoing.bookedOn.localeCompare(b.outgoing.bookedOn) ||
      a.outgoing.id.localeCompare(b.outgoing.id) ||
      a.incoming.id.localeCompare(b.incoming.id),
  );

  const used = new Set<Id>();
  const result: TransferCandidate[] = [];
  for (const candidate of all) {
    if (used.has(candidate.outgoing.id) || used.has(candidate.incoming.id)) continue;
    used.add(candidate.outgoing.id);
    used.add(candidate.incoming.id);
    result.push(candidate);
  }
  return result.sort((a, b) => b.outgoing.bookedOn.localeCompare(a.outgoing.bookedOn));
}
