import { useEffect, useMemo, useState } from 'react';
import { formatMoney, importSummary, money, STATEMENT_FORMAT_NAMES } from '@apartmoney/core';
import type { Account, BankId, CurrencyCode, Id, ParsedStatement } from '@apartmoney/core';
import { AccountForm } from '../accounts/AccountForm';
import { useCreateAccount } from '../services/accounts.service';
import {
  balanceUpdateFor,
  draftFromStatement,
  guessAccount,
  ownerOf,
  readStatement,
  reviewForAccount,
  statementAccountLabel,
  statementBankName,
  useSaveImport,
} from '../services/import.service';
import { BANK_OPTIONS, bankName } from '../services/onboarding.service';
import { useTransactions } from '../services/transactions.service';
import { Button } from '../shared/Button';
import { Icon } from '../shared/Icon';
import { MoneyText } from '../shared/MoneyText';
import { SelectField } from '../shared/SelectField';
import { pluralRu } from '../shared/plural';
import { BankGuide } from './BankGuide';
import { pickStatementFile } from './pickFile';
import type { PickedFile } from './pickFile';
import styles from './Import.module.css';

type Props = {
  accounts: readonly Account[];
  baseCurrency: CurrencyCode;
  /** Файл, пришедший через «Поделиться»: сразу разбирается. */
  initialFile?: PickedFile | null;
  onDone: () => void;
};

type State =
  | { step: 'pick'; error?: string }
  | { step: 'reading'; name: string }
  | { step: 'review'; name: string; parsed: ParsedStatement };

/** Заметное обещание приватности над выбором файла. */
function PrivacyNote() {
  return (
    <div className={styles.privacy} role="note">
      <Icon name="lock" size="1.25rem" />
      <p>
        <strong>Выписка остаётся на твоём устройстве.</strong> Файл читается прямо в приложении: он
        не загружается в интернет и на наш сервер, и его не видит никто, кроме тебя.
      </p>
    </div>
  );
}

/** Банки активных счетов в порядке списка банков. */
function guideBanks(accounts: readonly Account[]): BankId[] {
  const own = new Set(accounts.filter((a) => !a.archived).map((a) => a.bankId));
  return BANK_OPTIONS.map((bank) => bank.id).filter((id) => own.has(id));
}

/** Вкладка «Из файла»: выбор файла, разбор и экран проверки перед сохранением. */
export function ImportPanel({ accounts, baseCurrency, initialFile, onDone }: Props) {
  const [state, setState] = useState<State>(
    initialFile ? { step: 'reading', name: initialFile.name } : { step: 'pick' },
  );

  const parse = (file: PickedFile) =>
    readStatement(file, baseCurrency).then(
      (parsed) => setState({ step: 'review', name: file.name, parsed }),
      (error: unknown) =>
        setState({ step: 'pick', error: error instanceof Error ? error.message : String(error) }),
    );

  const read = (file: PickedFile) => {
    setState({ step: 'reading', name: file.name });
    void parse(file);
  };

  useEffect(() => {
    // Файл из «Поделиться» разбирается один раз при открытии (состояние уже «читаю»).
    if (initialFile) void parse(initialFile);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const choose = () => {
    pickStatementFile().then(
      (file) => file && read(file),
      (error: unknown) =>
        setState({ step: 'pick', error: error instanceof Error ? error.message : String(error) }),
    );
  };

  if (state.step === 'reading') {
    return <p className={styles.muted}>Читаю «{state.name}»…</p>;
  }
  if (state.step === 'pick') {
    return (
      <div className={styles.stack}>
        <PrivacyNote />
        <p className={styles.muted}>
          Выписка из банка в любом формате: CSV, XLSX, XML, GPC или PDF. Формат и банк приложение
          определит само, а перед сохранением покажет, что нашло.
        </p>
        <Button block onClick={choose}>
          Выбрать файл
        </Button>
        {state.error ? <p className={styles.error}>{state.error}</p> : null}
        <BankGuide banks={guideBanks(accounts)} />
      </div>
    );
  }
  return (
    <Review
      key={state.name}
      name={state.name}
      parsed={state.parsed}
      accounts={accounts}
      baseCurrency={baseCurrency}
      onBack={() => setState({ step: 'pick' })}
      onDone={onDone}
    />
  );
}

function Review({
  name,
  parsed,
  accounts,
  baseCurrency,
  onBack,
  onDone,
}: {
  name: string;
  parsed: ParsedStatement;
  accounts: readonly Account[];
  baseCurrency: CurrencyCode;
  onBack: () => void;
  onDone: () => void;
}) {
  const { data: transactions = [] } = useTransactions();
  const save = useSaveImport();
  const [accountId, setAccountId] = useState(() => guessAccount(parsed, accounts) ?? '');
  const [touched, setTouched] = useState(false);
  const [checked, setChecked] = useState(false);
  const [overrides, setOverrides] = useState<Map<number, boolean>>(new Map());
  const [updateBalance, setUpdateBalance] = useState(true);
  const [saved, setSaved] = useState<number | null>(null);
  // Сначала сверяем банк и счёт выписки со своими: чужой файл лучше поймать до проверки строк.
  const [owner] = useState(() => ownerOf(parsed, accounts));
  const [stage, setStage] = useState<'check' | 'create' | 'review'>(
    owner.kind === 'otherBank' || owner.kind === 'otherAccount' ? 'check' : 'review',
  );
  const create = useCreateAccount();
  // Счёт, созданный с остатком из выписки: остаток перезапишется после строк, иначе
  // операции в день остатка посчитались бы дважды.
  const [statementBalanceFor, setStatementBalanceFor] = useState<Id | null>(null);
  const account = accounts.find((a) => a.id === accountId);

  // Пересчитывается при смене счёта; ручные отметки человека накладываются сверху.
  const review = useMemo(
    () => (account ? reviewForAccount(parsed, account, transactions) : null),
    [parsed, account, transactions],
  );
  const selected = useMemo(() => {
    const set = new Set(review?.selected ?? []);
    for (const [i, on] of overrides) {
      if (on) set.add(i);
      else set.delete(i);
    }
    return set;
  }, [review, overrides]);
  const summary = review ? importSummary(review.rows, selected) : null;
  const balance = account ? balanceUpdateFor(parsed, account) : null;
  const accountError =
    touched && !account ? 'Выбери счёт, к которому относится выписка' : undefined;

  if (saved !== null) {
    return (
      <div className={styles.stack}>
        <p>
          Сохранено {saved} {pluralRu(saved, 'операция', 'операции', 'операций')}. Категории у них
          помечены «Проверь категорию».
        </p>
        <Button block onClick={onDone}>
          Готово
        </Button>
      </div>
    );
  }

  if (stage !== 'review' && (owner.kind === 'otherBank' || owner.kind === 'otherAccount')) {
    const fileInfo = (
      <div className={styles.fileInfo}>
        <span className={styles.fileName}>{name}</span>
        <span className={styles.muted}>
          {statementBankName(parsed, owner.bank)} · {STATEMENT_FORMAT_NAMES[parsed.format]}
        </span>
      </div>
    );
    if (stage === 'create') {
      const initial = draftFromStatement(parsed, owner.bank, baseCurrency);
      return (
        <div className={styles.stack}>
          {fileInfo}
          <p className={styles.muted}>
            {initial.balanceAsOf
              ? `Проверь данные нового счёта. Остаток на ${short(initial.balanceAsOf)} взят из выписки.`
              : 'Проверь данные нового счёта. Конечного остатка в выписке нет, впиши его сам.'}
          </p>
          <AccountForm
            initial={initial}
            submitLabel="Добавить счёт и продолжить"
            isNew
            pending={create.isPending}
            error={create.error instanceof Error ? create.error.message : undefined}
            onSubmit={(draft) => {
              // Остаток поменяли руками — это остаток на сегодня, а не на дату выписки.
              const fromStatement = draft.balance === initial.balance && !!initial.balanceAsOf;
              create.mutate(fromStatement ? draft : { ...draft, balanceAsOf: undefined }, {
                onSuccess: (created) => {
                  setAccountId(created.id);
                  if (fromStatement) setStatementBalanceFor(created.id);
                  setStage('review');
                },
              });
            }}
            onCancel={() => setStage('check')}
          />
        </div>
      );
    }
    const number = statementAccountLabel(parsed);
    const bankTitle = statementBankName(parsed, owner.bank);
    const isBank = owner.kind === 'otherBank';
    return (
      <div className={styles.stack}>
        {fileInfo}
        <div className={styles.mismatch} role="alert">
          <strong>{isBank ? 'В выписке другой банк' : 'В выписке другой счёт'}</strong>
          <p>
            {isBank
              ? `Файл из ${bankTitle}${number ? `, счёт ${number}` : ''}. Счетов в этом банке в приложении нет.`
              : `Счёт ${number} не совпадает ни с одним твоим счётом в ${bankTitle}.`}
          </p>
        </div>
        <Button block onClick={() => setStage('create')}>
          {isBank ? 'Файл верный, добавить банк' : 'Файл верный, добавить счёт'}
        </Button>
        <Button block variant="secondary" onClick={onBack}>
          Это не тот файл
        </Button>
        <Button variant="ghost" onClick={() => setStage('review')}>
          Это мой счёт, выберу его сам
        </Button>
      </div>
    );
  }

  const submit = () => {
    setTouched(true);
    if (!account || !review || !checked) return;
    const rows = review.rows.filter((_, i) => selected.has(i));
    const sameAsManual = review.rows.flatMap((row, i) =>
      row.verdict === 'maybeManual' && !selected.has(i) && row.matchedId && row.externalId
        ? [{ transactionId: row.matchedId, externalId: row.externalId }]
        : [],
    );
    save.mutate(
      {
        accountId: account.id,
        rows,
        sameAsManual,
        updateBalance:
          balance && (updateBalance || account.id === statementBalanceFor) ? balance : null,
      },
      { onSuccess: (count) => setSaved(count) },
    );
  };

  return (
    <div className={styles.stack}>
      <div className={styles.fileInfo}>
        <span className={styles.fileName}>{name}</span>
        <span className={styles.muted}>
          {parsed.bank === 'unknown' ? 'Банк не определён' : bankName(parsed.bank)} ·{' '}
          {STATEMENT_FORMAT_NAMES[parsed.format]} · {parsed.rows.length}{' '}
          {pluralRu(parsed.rows.length, 'строка', 'строки', 'строк')}
        </span>
        <Button variant="ghost" onClick={onBack}>
          Другой файл
        </Button>
      </div>

      <SelectField
        label="Счёт"
        value={accountId}
        placeholder="Выбери счёт"
        options={accounts
          .filter((a) => !a.archived)
          .map((a) => ({ value: a.id, label: `${a.name} · ${a.currency}` }))}
        onChange={(e) => {
          setAccountId(e.target.value);
          setOverrides(new Map());
          setTouched(true);
        }}
        hint={
          account && guessAccount(parsed, accounts) === account.id
            ? 'Счёт узнан по выписке'
            : undefined
        }
        error={accountError}
      />

      {review && summary && account ? (
        <>
          <div className={styles.summary}>
            <span>
              Сохранится <b>{summary.toSave}</b> · пришло{' '}
              <MoneyText value={money(summary.incomeMinor, account.currency)} size="sm" tone="ok" />{' '}
              · ушло <MoneyText value={money(summary.expenseMinor, account.currency)} size="sm" />
            </span>
            {summary.from ? (
              <span className={styles.muted}>
                С {short(summary.from)} по {short(summary.to ?? summary.from)}
              </span>
            ) : null}
            {summary.duplicates > 0 ? (
              <span className={styles.muted}>
                Уже есть в приложении: {summary.duplicates} — их не добавляем
              </span>
            ) : null}
            {summary.maybeManual > 0 ? (
              <span className={styles.warn}>
                Похожи на внесённые вручную: {summary.maybeManual}. Отметь, если это другие операции
              </span>
            ) : null}
            {parsed.skipped.length > 0 ? (
              <span className={styles.warn}>
                Не прочитано строк: {parsed.skipped.length} (
                {parsed.skipped
                  .slice(0, 3)
                  .map((s) => `стр. ${s.line}: ${s.reason.toLowerCase()}`)
                  .join('; ')}
                {parsed.skipped.length > 3 ? '…' : ''})
              </span>
            ) : null}
          </div>

          {balance && account.id !== statementBalanceFor ? (
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={updateBalance}
                onChange={(e) => setUpdateBalance(e.target.checked)}
              />
              <span>
                Обновить баланс счёта по выписке:{' '}
                {formatMoney(money(balance.amountMinor, balance.currency))} на {short(balance.date)}
              </span>
            </label>
          ) : null}

          <ul className={styles.rows}>
            {review.rows.map((row, i) => {
              const duplicate = row.verdict === 'duplicate';
              const doubtful = row.doubts.length > 0 || row.verdict === 'maybeManual';
              const classes = [
                styles.row,
                duplicate ? styles.dup : '',
                doubtful ? styles.doubt : '',
              ]
                .filter(Boolean)
                .join(' ');
              return (
                <li key={`${row.line}-${i}`} className={classes}>
                  <label className={styles.rowLabel}>
                    <input
                      type="checkbox"
                      disabled={duplicate}
                      checked={selected.has(i)}
                      onChange={(e) => setOverrides((m) => new Map(m).set(i, e.target.checked))}
                    />
                    <span className={styles.rowMain}>
                      <span className={styles.rowText}>{row.description || 'Без описания'}</span>
                      <span className={styles.muted}>
                        {short(row.bookedOn)}
                        {row.bankCategory ? ` · ${row.bankCategory}` : ''}
                        {duplicate ? ' · уже есть' : ''}
                      </span>
                      {row.verdict === 'maybeManual' ? (
                        <span className={styles.warn}>Похоже на операцию, внесённую вручную</span>
                      ) : null}
                      {row.doubts.map((d) => (
                        <span key={d} className={styles.warn}>
                          {d}
                        </span>
                      ))}
                    </span>
                    <MoneyText
                      value={money(row.amountMinor, row.currency)}
                      size="sm"
                      tone={duplicate ? 'muted' : row.amountMinor > 0 ? 'ok' : 'default'}
                      signed
                    />
                  </label>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}

      <label className={styles.check}>
        <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
        <span>Я проверил(а) операции</span>
      </label>
      {touched && !checked ? <p className={styles.error}>Отметь, что операции проверены</p> : null}
      {save.error ? <p className={styles.error}>{save.error.message}</p> : null}

      <Button
        block
        disabled={save.isPending || (summary !== null && summary.toSave === 0 && !balance)}
        onClick={submit}
      >
        {summary && summary.toSave > 0
          ? `Сохранить ${summary.toSave} ${pluralRu(summary.toSave, 'операцию', 'операции', 'операций')}`
          : 'Сохранить'}
      </Button>
    </div>
  );
}

/** 2026-12-05 → 05.12.2026 */
function short(date: string): string {
  return date.split('-').reverse().join('.');
}
