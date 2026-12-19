import { formatMoney } from '@apartmoney/core';
import type { Money } from '@apartmoney/core';
import styles from './MoneyText.module.css';

type Tone = 'default' | 'muted' | 'ok' | 'warn' | 'danger';

type Props = {
  value: Money;
  /** Цвет задаёт тот, кто знает смысл суммы (например, светофор из core). Сам компонент знак не трактует. */
  tone?: Tone;
  size?: 'sm' | 'md' | 'lg';
  /** Показать «+» перед положительной суммой (приход в списке операций). */
  signed?: boolean;
};

/** Сумма на экране. Формат берётся из core, компонент ничего не считает. */
export function MoneyText({ value, tone = 'default', size = 'md', signed = false }: Props) {
  const plus = signed && value.amountMinor > 0 ? '+' : '';
  return (
    <span className={`${styles.money} ${styles[size]} ${styles[tone]}`}>
      {plus + formatMoney(value)}
    </span>
  );
}
