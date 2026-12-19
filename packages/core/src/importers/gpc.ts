import type { CurrencyCode } from '../money/money';
import { bankIdForCode } from '../accounts/czechAccount';
import { emptyHint, ImportError } from './types';
import type { ImportedRow, ParsedStatement, SkippedRow, StatementBalance } from './types';
import { currencyFromNumeric, joinAccount, parseDdMmYy } from './values';

/*
 * GPC (ABO) — чешский формат выписки с полями фиксированной ширины.
 * 074 — шапка выписки: свой счёт, старый и новый остаток. 075 — операция.
 * 076/078/079 — дополнительные строки к предыдущей операции (сообщения).
 * Позиции считаются с 1, как в описании формата.
 */

const slice = (line: string, from: number, to: number) => line.slice(from - 1, to);

function accountFromGpc(raw: string): string | null {
  const digits = raw.replace(/\D/g, '').padStart(16, '0');
  return joinAccount(digits.slice(0, 6), digits.slice(6));
}

function signed(amount: string, sign: string): number {
  const value = Number(amount);
  return sign.trim() === '-' ? -value : value;
}

export function looksLikeGpc(text: string): boolean {
  return /^\uFEFF?074\d/.test(text.trimStart());
}

export function importGpc(text: string, fallbackCurrency: CurrencyCode = 'CZK'): ParsedStatement {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const hint = emptyHint();
  const rows: ImportedRow[] = [];
  const skipped: SkippedRow[] = [];
  let closing: { amountMinor: number; date: string } | null = null;

  lines.forEach((raw, index) => {
    const line = raw.padEnd(128, ' ');
    const type = line.slice(0, 3);
    const lineNo = index + 1;
    if (type === '074') {
      hint.accountNumber ??= accountFromGpc(slice(line, 4, 19));
      const date = parseDdMmYy(slice(line, 109, 114));
      const balance = slice(line, 61, 74);
      if (date && /^\d+$/.test(balance))
        closing = { amountMinor: signed(balance, slice(line, 75, 75)), date };
      return;
    }
    if (type === '075') {
      const amount = slice(line, 49, 60);
      const code = slice(line, 61, 61);
      const bookedOn = parseDdMmYy(slice(line, 92, 97));
      if (!/^\d{12}$/.test(amount) || !bookedOn) {
        skipped.push({ line: lineNo, reason: 'Строка GPC не по формату' });
        return;
      }
      // 1 — списание, 2 — зачисление, 4 — отмена списания, 5 — отмена зачисления.
      const sign = code === '1' || code === '5' ? -1 : 1;
      const currency = currencyFromNumeric(slice(line, 119, 122)) ?? fallbackCurrency;
      const counterAccount = accountFromGpc(slice(line, 20, 35));
      const counterBank = slice(line, 74, 77).trim();
      const name = slice(line, 98, 117).trim();
      const vs = slice(line, 62, 71).replace(/^0+/, '');
      const id = slice(line, 36, 48).trim().replace(/^0+$/, '');
      const doubts: string[] = [];
      if (code === '4' || code === '5') doubts.push('Отмена операции (storno)');
      const counterpart =
        counterAccount && counterAccount !== '0' ? `${counterAccount}/${counterBank}` : '';
      rows.push({
        line: lineNo,
        bookedOn,
        amountMinor: sign * Number(amount),
        currency,
        description: [name, counterpart && !name ? counterpart : '', vs ? `VS ${vs}` : '']
          .filter(Boolean)
          .join(' · '),
        counterparty: name,
        externalId: id || null,
        bankCategory: null,
        cardLast4: null,
        doubts,
      });
      return;
    }
    if (type === '076' || type === '078' || type === '079') {
      const last = rows.at(-1);
      const extra = raw.slice(3).trim();
      if (last && /\p{L}/u.test(extra) && !last.description.includes(extra)) {
        last.description = [last.description, extra].filter(Boolean).join(' · ');
      }
    }
  });

  if (!hint.accountNumber && rows.length === 0)
    throw new ImportError('Файл GPC пустой или не по формату');
  const currency = rows[0]?.currency ?? fallbackCurrency;
  const closingBalance: StatementBalance | null = closing
    ? { ...(closing as { amountMinor: number; date: string }), currency }
    : null;
  return {
    format: 'gpc',
    bank: hint.bankCode ? bankIdForCode(hint.bankCode) : 'unknown',
    account: hint,
    rows,
    skipped,
    closingBalance,
  };
}
