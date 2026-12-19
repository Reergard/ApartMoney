import type { BankId } from '../types/account';

/*
 * Чешский номер счёта: [префикс-]номер/код банка, например 19-1234567805/0800.
 * Префикс до 6 цифр, номер от 2 до 10 цифр, у обоих контроль по модулю 11
 * (вес цифр 6, 3, 7, 9, 10, 5, 8, 4, 2, 1 справа налево выровнены по правому краю).
 * Код банка — 4 цифры. Карта номера счёта не имеет, у неё только последние 4 цифры.
 */

const WEIGHTS = [6, 3, 7, 9, 10, 5, 8, 4, 2, 1] as const;

/** Коды банков, которые приложение знает по имени. Остальные — «Другой банк». */
export const BANK_CODES: Readonly<Record<string, BankId>> = {
  '0800': 'ceska_sporitelna',
  '0300': 'csob',
  '0100': 'komercni',
  '5500': 'raiffeisen',
  '0600': 'moneta',
  '2700': 'unicredit',
  '2010': 'fio',
  '3030': 'air',
  '6210': 'mbank',
};

export function bankIdForCode(code: string): BankId {
  return BANK_CODES[code.trim()] ?? 'other';
}

/** Код банка по умолчанию для известного банка, '' для «Другого». */
export function bankCodeFor(bankId: BankId): string {
  return Object.keys(BANK_CODES).find((code) => BANK_CODES[code] === bankId) ?? '';
}

function passesMod11(digits: string): boolean {
  const padded = digits.padStart(WEIGHTS.length, '0');
  const total = WEIGHTS.reduce((sum, weight, i) => sum + Number(padded[i]) * weight, 0);
  return total % 11 === 0;
}

export type AccountNumberResult =
  | {
      ok: true;
      /** Без пробелов и ведущих нулей: «19-1234567805» или «1234567805». */
      normalized: string;
      /** Последние 4 цифры номера — по ним счёт узнаётся в выписке. */
      lastDigits: string;
    }
  | { ok: false; error: string };

/** Номер счёта без кода банка. Код банка через «/» тоже принимается и отбрасывается. */
export function parseCzechAccountNumber(raw: string): AccountNumberResult {
  const text = raw.replace(/[\s\u00a0]/g, '').split('/')[0] ?? '';
  if (text === '') return { ok: false, error: 'Укажи номер счёта' };
  const match = /^(?:(\d{1,6})-)?(\d{2,10})$/.exec(text);
  if (!match) return { ok: false, error: 'Номер вида 123456789 или 19-123456789' };
  const prefix = (match[1] ?? '').replace(/^0+/, '');
  const number = (match[2] ?? '').replace(/^0+/, '');
  if (number.length < 2) return { ok: false, error: 'Номер вида 123456789 или 19-123456789' };
  if ((prefix !== '' && !passesMod11(prefix)) || !passesMod11(number)) {
    return { ok: false, error: 'Номер не проходит проверку, нет ли опечатки?' };
  }
  return {
    ok: true,
    normalized: prefix ? `${prefix}-${number}` : number,
    lastDigits: number.slice(-4).padStart(4, '0'),
  };
}

export function validateBankCode(raw: string): string | null {
  const code = raw.trim();
  if (code === '') return 'Укажи код банка';
  return /^\d{4}$/.test(code) ? null : 'Код банка — 4 цифры, например 0800';
}

/** «19-1234567805/0800» для экрана. */
export function formatAccountNumber(accountNumber: string, bankCode: string): string {
  return bankCode ? `${accountNumber}/${bankCode}` : accountNumber;
}
