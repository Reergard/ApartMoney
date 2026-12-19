import { formatMoney } from '@apartmoney/core';
import type { Money } from '@apartmoney/core';
import styles from './MoneyText.module.css';

type Tone = 'default' | 'muted' | 'ok' | 'warn' | 'danger';

type Props = {
  value: Money;
  /** Цвет задаёт тот, кто знает смысл суммы (например, светофор из core). Сам компонент знак не трактует. */
  tone?: Tone;
  size?: 'sm' | 'md' | 'lg';
};

/** Сумма на экране. Формат берётся из core, компонент ничего не считает. */
export function MoneyText({ value, tone = 'default', size = 'md' }: Props) {
  return (
    <span className={`${styles.money} ${styles[size]} ${styles[tone]}`}>{formatMoney(value)}</span>
  );
}
