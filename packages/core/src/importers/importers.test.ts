import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { Account } from '../types/account';
import type { Transaction } from '../types/transaction';
import { detectFileKind, parseStatementFile } from './detect';
import {
  defaultSelection,
  importSummary,
  matchAccount,
  reviewRows,
  statementOwner,
} from './reconcile';
import type { ParsedStatement } from './types';
import { parseStatementAmount, parseStatementDate } from './values';

// Все файлы ниже выдуманы: формат как у банков, данные — нет.

const GEORGE_HEADER =
  '"Název účtu vlastníka";"Číslo účtu vlastníka";"Datum zaúčtování";"Název protiúčtu";"IBAN";"BIC";"Protiúčet";"Bankovní kód protiúčtu";"Částka";"Měna";"Konstantní symbol";"Specifický symbol";"Variabilní symbol";"Typ transakce";"Zpráva pro mě";"Adresa plátce";"Zpráva pro příjemce";"Adresa příjemce";"Poznámka";"Kategorie";"ID transakce";"Číslo karty";"Místo použití karty";"Název investičního nástroje";"Reference platby";"Číslo virtuální karty";"Název zařízení";"Název příkazu/souhlasu"';

function georgeRow(date: string, name: string, amount: string, id: string, message = ''): string {
  const cells = Array<string>(28).fill('');
  cells[0] = 'Testovací účet';
  cells[1] = '19-1234567805/0800';
  cells[2] = date;
  cells[3] = name;
  cells[8] = amount;
  cells[9] = 'CZK';
  cells[13] = 'Platba kartou';
  cells[14] = message;
  cells[19] = 'Potraviny';
  cells[20] = id;
  cells[21] = '**** **** **** 4321';
  return cells.map((c) => `"${c}"`).join(';');
}

function utf16le(text: string): Uint8Array {
  const out = new Uint8Array(2 + text.length * 2);
  out[0] = 0xff;
  out[1] = 0xfe;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    out[2 + i * 2] = code & 0xff;
    out[3 + i * 2] = code >> 8;
  }
  return out;
}

const george = utf16le(
  [
    GEORGE_HEADER,
    georgeRow('10.12.2026', 'Obchod Test', '-1 234,50', 'TX-001', 'nákup'),
    georgeRow('11.12.2026', 'Zaměstnavatel s.r.o.', '40 000,00', 'TX-002'),
    georgeRow('12.12.2026', 'Kavárna', '-89,00', 'TX-003'),
  ].join('\r\n'),
);

describe('значения', () => {
  it('суммы в форматах банков', () => {
    expect(parseStatementAmount('-1 234,50', 'CZK')).toBe(-123_450);
    expect(parseStatementAmount('-1234.50', 'CZK')).toBe(-123_450);
    expect(parseStatementAmount('1.234,5', 'CZK')).toBe(123_450);
    expect(parseStatementAmount('-1234.5', 'CZK')).toBe(-123_450);
    expect(parseStatementAmount('1 000', 'CZK')).toBe(100_000);
    expect(parseStatementAmount('1,000', 'CZK')).toBe(100_000);
    expect(parseStatementAmount('250,00 Kč', 'CZK')).toBe(25_000);
    expect(parseStatementAmount('−89,00', 'CZK')).toBe(-8_900);
    expect(parseStatementAmount('89,00-', 'CZK')).toBe(-8_900);
    expect(parseStatementAmount('abc', 'CZK')).toBeNull();
    expect(parseStatementAmount('1,234', 'JPY')).toBe(1234);
  });

  it('даты в форматах банков и число Excel', () => {
    expect(parseStatementDate('10.12.2026')).toBe('2026-12-10');
    expect(parseStatementDate('1. 11. 2026')).toBe('2026-11-01');
    expect(parseStatementDate('2026-12-10T00:00:00')).toBe('2026-12-10');
    expect(parseStatementDate('46000')).toBe('2025-12-09');
    expect(parseStatementDate('31.02.2026')).toBeNull();
  });
});

describe('George CSV (UTF-16LE, «;»)', () => {
  it('узнаёт банк, счёт, карту и разбирает строки по названиям колонок', () => {
    const s = parseStatementFile({ bytes: george });
    expect(s.format).toBe('csv');
    expect(s.bank).toBe('ceska_sporitelna');
    expect(s.account).toMatchObject({ accountNumber: '19-1234567805', bankCode: '0800' });
    expect(s.rows).toHaveLength(3);
    expect(s.rows[0]).toMatchObject({
      bookedOn: '2026-12-10',
      amountMinor: -123_450,
      currency: 'CZK',
      externalId: 'TX-001',
      bankCategory: 'Potraviny',
      cardLast4: '4321',
    });
    expect(s.rows[0]?.description).toContain('Obchod Test');
    expect(s.rows[0]?.description).toContain('nákup');
  });

  it('колонки в другом порядке читаются так же', () => {
    const text =
      '"Částka";"Datum zaúčtování";"ID transakce";"Měna"\n"-10,00";"01.12.2026";"A1";"CZK"\n';
    const s = parseStatementFile({ bytes: strToU8(text) });
    expect(s.rows[0]).toMatchObject({
      amountMinor: -1000,
      bookedOn: '2026-12-01',
      externalId: 'A1',
    });
  });
});

describe('CSV другого банка (точка в суммах, запятая-разделитель)', () => {
  it('читает, ищет счёт по коду банка 5500', () => {
    const text = [
      'Datum provedení,Číslo účtu,Zaúčtovaná částka,Měna účtu,Název protiúčtu,Zpráva,Id transakce',
      '"1. 12. 2026",1234567813/5500,-250.00,CZK,Test Shop,platba,R-1',
      '"2. 12. 2026",1234567813/5500,1500.50,CZK,Test Firma,,R-2',
      ',,,,Celkem,,',
    ].join('\n');
    const s = parseStatementFile({ bytes: strToU8(text) });
    expect(s.bank).toBe('raiffeisen');
    expect(s.account.bankCode).toBe('5500');
    expect(s.rows.map((r) => r.amountMinor)).toEqual([-25_000, 150_050]);
    expect(s.skipped).toEqual([]);
  });

  it('без колонок даты и суммы — понятная ошибка', () => {
    expect(() => parseStatementFile({ bytes: strToU8('a;b\n1;2\n') })).toThrow(/датой и суммой/);
  });
});

describe('XLSX', () => {
  it('читает первый лист: общие строки, числа, дата числом Excel', () => {
    const sheet = `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
      <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="inlineStr"><is><t>Název protiúčtu</t></is></c></row>
      <row r="2"><c r="A2"><v>46000</v></c><c r="B2"><v>-99.5</v></c><c r="C2" t="inlineStr"><is><t>Test &amp; Co</t></is></c></row>
    </sheetData></worksheet>`;
    const shared = `<sst><si><t>Datum zaúčtování</t></si><si><r><t>Čás</t></r><r><t>tka</t></r></si></sst>`;
    const bytes = zipSync({
      'xl/worksheets/sheet1.xml': strToU8(sheet),
      'xl/sharedStrings.xml': strToU8(shared),
    });
    expect(detectFileKind(bytes)).toBe('xlsx');
    const s = parseStatementFile({ bytes });
    expect(s.format).toBe('xlsx');
    expect(s.rows[0]).toMatchObject({
      bookedOn: '2025-12-09',
      amountMinor: -9950,
      description: 'Test & Co',
    });
  });
});

function gpcLine(fields: Array<[number, string]>): string {
  const chars = Array<string>(128).fill(' ');
  for (const [pos, value] of fields) {
    for (let i = 0; i < value.length; i++) chars[pos - 1 + i] = value[i] as string;
  }
  return chars.join('');
}

describe('GPC / ABO', () => {
  it('шапка 074 и операции 075, знак по коду, валюта числом', () => {
    const header = gpcLine([
      [1, '074'],
      [4, '0000001234567813'],
      [20, 'TESTOVACI UCET'],
      [40, '011226'],
      [46, '00000000100000'],
      [60, '+'],
      [61, '00000000085000'],
      [75, '+'],
      [109, '311226'],
    ]);
    const debit = gpcLine([
      [1, '075'],
      [4, '0000001234567813'],
      [20, '0000000000000000'],
      [36, '0000000000101'],
      [49, '000000015000'],
      [61, '1'],
      [62, '0000001234'],
      [92, '051226'],
      [98, 'TEST OBCHOD'],
      [118, '0'],
      [119, '0203'],
    ]);
    const credit = gpcLine([
      [1, '075'],
      [36, '0000000000102'],
      [49, '000000005000'],
      [61, '4'],
      [92, '061226'],
      [98, 'VRACENI'],
      [119, '0203'],
    ]);
    const extra = '078Zprava k platbe';
    const s = parseStatementFile({ bytes: strToU8([header, debit, extra, credit].join('\r\n')) });
    expect(s.format).toBe('gpc');
    expect(s.account.accountNumber).toBe('1234567813');
    expect(s.closingBalance).toEqual({ amountMinor: 85_000, currency: 'CZK', date: '2026-12-31' });
    expect(s.rows.map((r) => [r.bookedOn, r.amountMinor, r.externalId])).toEqual([
      ['2026-12-05', -15_000, '0000000000101'],
      ['2026-12-06', 5_000, '0000000000102'],
    ]);
    expect(s.rows[0]?.description).toContain('VS 1234');
    expect(s.rows[0]?.description).toContain('Zprava k platbe');
    expect(s.rows[1]?.doubts).toContain('Отмена операции (storno)');
  });
});

describe('XML camt.053', () => {
  it('счёт из IBAN, знак по CdtDbtInd, конечный остаток', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><Stmt>
  <Acct><Id><IBAN>CZ6555000000001234567813</IBAN></Id><Ccy>CZK</Ccy></Acct>
  <Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="CZK">8500.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Dt><Dt>2026-12-31</Dt></Dt></Bal>
  <Ntry><Amt Ccy="CZK">150.00</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts>BOOK</Sts><BookgDt><Dt>2026-12-05</Dt></BookgDt><AcctSvcrRef>REF-1</AcctSvcrRef>
    <NtryDtls><TxDtls><RltdPties><Cdtr><Nm>Test Obchod</Nm></Cdtr></RltdPties><RmtInf><Ustrd>nakup</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>
  <Ntry><Amt Ccy="CZK">50.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts>PDNG</Sts><BookgDt><Dt>2026-12-06</Dt></BookgDt></Ntry>
</Stmt></BkToCstmrStmt></Document>`;
    const s = parseStatementFile({ bytes: strToU8(xml) });
    expect(s.format).toBe('camt');
    expect(s.bank).toBe('raiffeisen');
    expect(s.account).toMatchObject({ accountNumber: '1234567813', bankCode: '5500' });
    expect(s.closingBalance).toEqual({ amountMinor: 850_000, currency: 'CZK', date: '2026-12-31' });
    expect(s.rows[0]).toMatchObject({
      amountMinor: -15_000,
      externalId: 'REF-1',
      description: 'Test Obchod · nakup',
    });
    expect(s.rows[1]?.doubts).toContain('Операция ещё не проведена банком');
  });
});

describe('PDF (строки текста)', () => {
  it('дата в начале, сумма в конце, продолжение описания, всё помечено к проверке', () => {
    const lines = [
      'Raiffeisenbank a.s. | Výpis z účtu',
      'Číslo účtu 1234567813/5500',
      '1. 12. 2026 | Platba kartou | -250.00',
      'TEST OBCHOD PRAHA',
      '3. 12. 2026 | Příchozí platba | 1500.50',
      'Konečný zůstatek k 31. 12. 2026 | 8500.00',
    ];
    const bytes = strToU8('%PDF-1.7');
    expect(detectFileKind(bytes)).toBe('pdf');
    const s = parseStatementFile({ bytes, pdfLines: lines });
    expect(s.bank).toBe('raiffeisen');
    expect(s.rows.map((r) => r.amountMinor)).toEqual([-25_000, 150_050]);
    expect(s.rows[0]?.description).toContain('TEST OBCHOD PRAHA');
    expect(s.rows.every((r) => r.doubts.length > 0)).toBe(true);
    expect(s.closingBalance).toEqual({ amountMinor: 850_000, currency: 'CZK', date: '2026-12-31' });
  });

  it('конечный остаток в таблице итогов и строкой ниже, дата — конец периода', () => {
    const rows = ['2. 11. 2026 | Platba | -100.00', '5. 11. 2026 | Příjem | 200.00'];
    const table = parseStatementFile({
      bytes: strToU8('%PDF'),
      pdfLines: [
        'Raiffeisenbank',
        'Období: 1. 11. 2026 - 30. 11. 2026',
        'Počáteční zůstatek | Příjmy | Výdaje | Konečný zůstatek',
        '1 000.00 CZK | 200.00 CZK | -100.00 CZK | 1 100.00 CZK',
        ...rows,
      ],
    });
    expect(table.closingBalance).toEqual({
      amountMinor: 110_000,
      currency: 'CZK',
      date: '2026-11-30',
    });

    const below = parseStatementFile({
      bytes: strToU8('%PDF'),
      pdfLines: ['Konečný zůstatek:', '12 345.67', ...rows],
    });
    // Периода нет — берём последнюю дату операции.
    expect(below.closingBalance).toEqual({
      amountMinor: 1_234_567,
      currency: 'CZK',
      date: '2026-11-05',
    });
  });

  it('Raiffeisen: описание — место оплаты картой, без имени владельца и номера карты', () => {
    // Выдуманные данные в раскладке PDF-выписки Raiffeisenbank: блок операции в несколько строк.
    const block = (date: string, type: string, message: string, place: string, amount: string) => [
      `${date} | ${type} | ${message} | ${amount} CZK`,
      '28. 10. 2026 | KS:1178 | 1178',
      '9700000001 | PK: 400000XXXXXX1234',
      `TEST VLASTNIK | ${place}`,
      'NOVAK',
    ];
    const s = parseStatementFile({
      bytes: strToU8('%PDF'),
      pdfLines: [
        'Raiffeisenbank a.s.',
        'Datum provedení | Číslo protiúčtu | Zpráva | Částka',
        'Kód transakce | Název protiúčtu | Poznámka',
        ...block(
          '1. 11. 2026',
          'Platba kartou',
          'Platba kartou',
          'TEST MARKET 12; Brno; CZE',
          '-129.50',
        ),
        ...block(
          '2. 11. 2026',
          'Platba kartou',
          'Platba na internetu',
          'Test Doprava s.r.o.; Praha 8; CZE',
          '-58.00',
        ),
        ...block(
          '3. 11. 2026',
          'Platba',
          'Jednorázová úhrada',
          'Test Doprava s.r.o.; Praha 8; CZE',
          '58.00',
        ),
        '4. 11. 2026 | Platba | Příchozí úhrada | 1 500.00 CZK',
        '28. 10. 2026 | 123456789/0100 | Mzda listopad',
        '9700000009 | TEST FIRMA S.R.O.',
        ...block(
          '5. 11. 2026',
          'Platba kartou',
          'Platba kartou',
          'TEST KAVARNA; Ostrava; CZE',
          '-45.00',
        ),
      ],
    });
    expect(s.rows.map((r) => r.description)).toEqual([
      'TEST MARKET 12',
      'Test Doprava s.r.o.',
      'Test Doprava s.r.o.',
      'Mzda listopad · TEST FIRMA S.R.O.',
      'TEST KAVARNA',
    ]);
    expect(s.rows.map((r) => r.amountMinor)).toEqual([-12_950, -5_800, 5_800, 150_000, -4_500]);
    expect(s.rows[0]).toMatchObject({
      counterparty: 'TEST MARKET 12, Brno',
      cardLast4: '1234',
      bookedOn: '2026-11-01',
    });
    expect(s.rows.some((r) => /VLASTNIK|NOVAK|400000/.test(r.description))).toBe(false);
  });

  it('скан без текста — подсказка скачать CSV', () => {
    expect(() => parseStatementFile({ bytes: strToU8('%PDF'), pdfLines: [] })).toThrow(/скан/);
  });
});

describe('неподдерживаемое', () => {
  it('XLS, DOCX и OFX дают понятную ошибку', () => {
    expect(() =>
      parseStatementFile({ bytes: new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0]) }),
    ).toThrow(/XLS/);
    expect(() =>
      parseStatementFile({ bytes: zipSync({ 'word/document.xml': strToU8('<w/>') }) }),
    ).toThrow(/Word/);
    expect(() => parseStatementFile({ bytes: strToU8('OFXHEADER:100\n<OFX>') })).toThrow(/OFX/);
  });
});

function account(patch: Partial<Account>): Account {
  return {
    id: 'a',
    bankId: 'ceska_sporitelna',
    name: 'Test',
    lastSymbols: '7805',
    accountNumber: '19-1234567805',
    bankCode: '0800',
    currency: 'CZK',
    kind: 'checking',
    balanceMinor: 0,
    balanceAsOf: null,
    balanceSetAt: null,
    note: '',
    isBusiness: false,
    isShared: false,
    includeInNetWorth: true,
    archived: false,
    ...patch,
  };
}

function tx(patch: Partial<Transaction>): Transaction {
  return {
    id: 't',
    accountId: 'a',
    amountMinor: -123_450,
    currency: 'CZK',
    bookedOn: '2026-12-10',
    description: '',
    note: '',
    categoryId: null,
    status: 'posted',
    source: 'file',
    externalId: null,
    transferGroupId: null,
    projectId: null,
    needsCategoryReview: false,
    createdAt: '2026-12-10T10:00:00.000Z',
    ...patch,
  };
}

describe('счёт и дубли', () => {
  it('находит счёт по номеру, по последним цифрам, по карте', () => {
    const accounts = [
      account({ id: 'a' }),
      account({ id: 'c', kind: 'card', lastSymbols: '4321', accountNumber: '', bankCode: '' }),
    ];
    const empty = { accountNumber: null, bankCode: null, iban: null, cardLast4: null };
    expect(
      matchAccount({ ...empty, accountNumber: '19-1234567805', bankCode: '0800' }, accounts),
    ).toBe('a');
    expect(matchAccount({ ...empty, accountNumber: '9991234567805' }, accounts)).toBe('a');
    expect(matchAccount({ ...empty, cardLast4: '4321' }, accounts)).toBe('c');
    expect(matchAccount(empty, accounts)).toBeNull();
  });

  it('говорит, если выписка из другого банка или с другого счёта', () => {
    const accounts = [account({ id: 'a' })];
    const statement = (
      hint: Partial<ParsedStatement['account']>,
      bank: ParsedStatement['bank'] = 'unknown',
    ): ParsedStatement => ({
      format: 'csv',
      bank,
      account: { accountNumber: null, bankCode: null, iban: null, cardLast4: null, ...hint },
      rows: [],
      skipped: [],
      closingBalance: null,
    });
    expect(
      statementOwner(statement({ accountNumber: '19-1234567805', bankCode: '0800' }), accounts),
    ).toEqual({ kind: 'matched', accountId: 'a' });
    expect(
      statementOwner(statement({ accountNumber: '2000145399', bankCode: '5500' }), accounts),
    ).toEqual({ kind: 'otherBank', bank: 'raiffeisen' });
    expect(statementOwner(statement({}, 'raiffeisen'), accounts)).toEqual({
      kind: 'otherBank',
      bank: 'raiffeisen',
    });
    expect(
      statementOwner(statement({ accountNumber: '2000145399', bankCode: '0800' }), accounts),
    ).toEqual({ kind: 'otherAccount', bank: 'ceska_sporitelna' });
    // Те же последние цифры, но другой банк — это не мой счёт.
    expect(
      statementOwner(statement({ accountNumber: '1234567805', bankCode: '5500' }), accounts),
    ).toEqual({ kind: 'otherBank', bank: 'raiffeisen' });
    expect(statementOwner(statement({}, 'ceska_sporitelna'), accounts)).toEqual({
      kind: 'unknown',
    });
    expect(statementOwner(statement({}), accounts)).toEqual({ kind: 'unknown' });
  });

  it('повторная загрузка того же файла ничего не добавляет', () => {
    const s = parseStatementFile({ bytes: george });
    const saved = s.rows.map((r, i) =>
      tx({
        id: `t${i}`,
        externalId: r.externalId,
        amountMinor: r.amountMinor,
        bookedOn: r.bookedOn,
      }),
    );
    const reviewed = reviewRows(s.rows, saved);
    expect(reviewed.every((r) => r.verdict === 'duplicate')).toBe(true);
    expect(defaultSelection(reviewed).size).toBe(0);
  });

  it('без id: дубль по дате, сумме и описанию, поштучно', () => {
    const row = {
      line: 1,
      bookedOn: '2026-12-10',
      amountMinor: -5000,
      currency: 'CZK' as const,
      description: 'Káva',
      counterparty: '',
      externalId: null,
      bankCategory: null,
      cardLast4: null,
      doubts: [],
    };
    const reviewed = reviewRows(
      [row, { ...row, line: 2 }],
      [tx({ amountMinor: -5000, description: 'Káva' })],
    );
    expect(reviewed.map((r) => r.verdict)).toEqual(['duplicate', 'new']);
  });

  it('похожая ручная операция не сохраняется по умолчанию; итог считает выбранные', () => {
    const s = parseStatementFile({ bytes: george });
    const reviewed = reviewRows(s.rows, [
      tx({ id: 'm', source: 'manual', bookedOn: '2026-12-11', description: 'ručně' }),
    ]);
    expect(reviewed.map((r) => r.verdict)).toEqual(['maybeManual', 'new', 'new']);
    const summary = importSummary(reviewed, defaultSelection(reviewed));
    expect(summary).toMatchObject({
      toSave: 2,
      maybeManual: 1,
      incomeMinor: 4_000_000,
      expenseMinor: 8_900,
      from: '2026-12-11',
      to: '2026-12-12',
    });
  });
});
