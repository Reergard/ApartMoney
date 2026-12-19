import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  CURRENCY_CODES,
  formatRateMilli,
  parseRateMilli,
  tableFor,
  todayIso,
} from '@apartmoney/core';
import type { CurrencyCode } from '@apartmoney/core';
import { useAccounts } from '../services/accounts.service';
import { unitsFor, useRates, useRefreshRates, useSaveManualRate } from '../services/rates.service';
import { Button } from '../shared/Button';
import { Field } from '../shared/Field';
import { SelectField } from '../shared/SelectField';
import styles from './Rates.module.css';

/**
 * Блок «Курсы валют» во вкладке «Ещё». Показывается, только если у человека есть
 * счета не в кронах или основная валюта не крона: иначе курс не нужен (тихий интерфейс).
 */
export function RatesSection({ baseCurrency }: { baseCurrency: CurrencyCode }) {
  const { data: accounts = [] } = useAccounts({ includeArchived: true });
  const { data: rates } = useRates();
  const refresh = useRefreshRates();
  const save = useSaveManualRate();
  const needed = [
    ...new Set([baseCurrency, ...accounts.map((a) => a.currency)].filter((c) => c !== 'CZK')),
  ].sort();
  const [currency, setCurrency] = useState<CurrencyCode>(needed[0] ?? 'EUR');
  const [rate, setRate] = useState('');
  const [touched, setTouched] = useState(false);

  if (needed.length === 0) return null;

  const table = tableFor(rates?.tables ?? [], todayIso());
  const rateError = touched
    ? rate.trim() === ''
      ? 'Укажи курс'
      : parseRateMilli(rate) === null
        ? 'Число больше нуля, до 3 знаков после запятой'
        : undefined
    : undefined;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (parseRateMilli(rate) === null) return;
    save.mutate(
      { currency, rate },
      {
        onSuccess: () => {
          setRate('');
          setTouched(false);
        },
      },
    );
  };

  return (
    <section className={styles.section}>
      <h2 className={styles.heading}>Курсы валют ČNB</h2>
      <div className={styles.card}>
        {rates?.latest ? (
          <p className={styles.muted}>
            Курс на {rates.latest.date.split('-').reverse().join('.')}
            {rates.latest.source === 'manual' ? ' (введён вручную)' : ''}
          </p>
        ) : (
          <p className={styles.muted}>Курсов пока нет. Приложение скачивает их раз в день.</p>
        )}
        <ul className={styles.rates}>
          {needed.map((code) => {
            const r = table?.rates.find((x) => x.currency === code);
            return (
              <li key={code}>
                <span>
                  {r?.amount && r.amount > 1 ? `${r.amount} ` : '1 '}
                  {code}
                </span>
                <span>{r ? `${formatRateMilli(r.rateMilli)} Kč` : 'нет курса'}</span>
              </li>
            );
          })}
        </ul>
        <Button
          variant="secondary"
          block
          disabled={refresh.isPending}
          onClick={() => refresh.mutate(undefined)}
        >
          Обновить сейчас
        </Button>
        {refresh.isError ? (
          <p className={styles.error}>Не удалось скачать курс. Можно ввести его вручную ниже.</p>
        ) : null}

        <form className={styles.manual} onSubmit={submit} noValidate>
          <SelectField
            label="Валюта"
            value={currency}
            options={CURRENCY_CODES.filter((c) => c !== 'CZK').map((c) => ({ value: c, label: c }))}
            onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
          />
          <Field
            className={styles.grow}
            label={`Kč за ${unitsFor(currency)} ${currency}`}
            value={rate}
            inputMode="decimal"
            autoComplete="off"
            placeholder="25,125"
            onChange={(e) => setRate(e.target.value)}
            onBlur={() => setTouched(true)}
            error={rateError ?? save.error?.message}
          />
          <Button type="submit" disabled={save.isPending}>
            Сохранить курс
          </Button>
        </form>
      </div>
    </section>
  );
}
