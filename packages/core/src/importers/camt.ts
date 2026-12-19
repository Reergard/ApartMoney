import type { CurrencyCode } from '../money/money';
import { bankIdForCode } from '../accounts/czechAccount';
import { child, children, descendants, parseXml, textOf } from './xml';
import type { XmlNode } from './xml';
import { emptyHint, ImportError } from './types';
import type { ImportedRow, ParsedStatement, StatementBalance } from './types';
import { parseCurrency, parseOwnAccount, parseStatementAmount, parseStatementDate } from './values';

/*
 * XML-выписка ISO 20022: camt.053 (выписка) и camt.052 (отчёт за день).
 * Чешские банки, включая Raiffeisenbank, отдают XML именно в этом стандарте.
 */

export function looksLikeCamt(text: string): boolean {
  return /<(\w+:)?(BkToCstmrStmt|BkToCstmrAcctRpt)\b/.test(text.slice(0, 4000));
}

export function importCamt(text: string, fallbackCurrency: CurrencyCode = 'CZK'): ParsedStatement {
  const doc = parseXml(text);
  const statements = [...descendants(doc, 'Stmt'), ...descendants(doc, 'Rpt')];
  if (statements.length === 0) throw new ImportError('В XML нет выписки (camt.053)');

  const hint = emptyHint();
  const rows: ImportedRow[] = [];
  let closingBalance: StatementBalance | null = null;
  let entryNo = 0;

  for (const stmt of statements) {
    const acct = child(stmt, 'Acct');
    const iban = textOf(acct, 'Id', 'IBAN');
    const other = textOf(acct, 'Id', 'Othr', 'Id');
    const own = parseOwnAccount(iban || other);
    if (own.accountNumber && !hint.accountNumber) Object.assign(hint, own);
    const stmtCurrency = parseCurrency(textOf(acct, 'Ccy')) ?? fallbackCurrency;

    for (const bal of children(stmt, 'Bal')) {
      const code = textOf(bal, 'Tp', 'CdOrPrtry', 'Cd');
      if (code !== 'CLBD') continue;
      const amt = child(bal, 'Amt');
      const currency = parseCurrency(amt?.attrs.Ccy) ?? stmtCurrency;
      const minor = parseStatementAmount(amt?.text ?? '', currency);
      const date = parseStatementDate(textOf(bal, 'Dt', 'Dt') || textOf(bal, 'Dt', 'DtTm'));
      if (minor !== null && date) {
        closingBalance = {
          amountMinor: textOf(bal, 'CdtDbtInd') === 'DBIT' ? -minor : minor,
          currency,
          date,
        };
      }
    }

    for (const ntry of children(stmt, 'Ntry')) {
      entryNo += 1;
      const row = entry(ntry, entryNo, stmtCurrency);
      if (row) rows.push(row);
    }
  }

  return {
    format: 'camt',
    bank: hint.bankCode ? bankIdForCode(hint.bankCode) : 'unknown',
    account: hint,
    rows,
    skipped: [],
    closingBalance,
  };
}

function entry(ntry: XmlNode, line: number, fallback: CurrencyCode): ImportedRow | null {
  const amt = child(ntry, 'Amt');
  const currency = parseCurrency(amt?.attrs.Ccy) ?? fallback;
  const minor = parseStatementAmount(amt?.text ?? '', currency);
  const bookedOn = parseStatementDate(
    textOf(ntry, 'BookgDt', 'Dt') || textOf(ntry, 'BookgDt', 'DtTm') || textOf(ntry, 'ValDt', 'Dt'),
  );
  if (minor === null || !bookedOn) return null;
  const debit = textOf(ntry, 'CdtDbtInd') === 'DBIT';
  const tx = child(ntry, 'NtryDtls', 'TxDtls');
  const party = debit ? 'Cdtr' : 'Dbtr';
  const counterparty =
    textOf(tx, 'RltdPties', party, 'Nm') || textOf(tx, 'RltdPties', party, 'Pty', 'Nm');
  const messages = [
    ...children(child(tx, 'RmtInf'), 'Ustrd').map((n) => n.text.trim()),
    textOf(ntry, 'AddtlNtryInf'),
    textOf(tx, 'AddtlTxInf'),
  ];
  const doubts: string[] = [];
  const status = textOf(ntry, 'Sts') || textOf(ntry, 'Sts', 'Cd');
  if (status && status !== 'BOOK') doubts.push('Операция ещё не проведена банком');
  if (textOf(ntry, 'RvslInd') === 'true') doubts.push('Отмена операции (storno)');
  const externalId =
    textOf(ntry, 'AcctSvcrRef') ||
    textOf(tx, 'Refs', 'AcctSvcrRef') ||
    textOf(ntry, 'NtryRef') ||
    null;
  const description = [counterparty, ...messages]
    .filter((p, i, all) => p && all.indexOf(p) === i)
    .join(' · ');
  return {
    line,
    bookedOn,
    amountMinor: debit ? -minor : minor,
    currency,
    description,
    counterparty,
    externalId,
    bankCategory: null,
    cardLast4: null,
    doubts,
  };
}
