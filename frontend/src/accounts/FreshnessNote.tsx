import type { FreshnessView } from '../services/accounts.service';
import styles from './Accounts.module.css';

type Props = {
  freshness: FreshnessView;
  /** Короткая форма для строки списка: только метка, если она есть. */
  compact?: boolean;
};

/** «Обновлён N дней назад» и метка уровня. Уровень считает core, цвет — по уровню. */
export function FreshnessNote({ freshness, compact = false }: Props) {
  const level = styles[freshness.level];
  if (compact) {
    return <span className={level}>{freshness.label ?? freshness.text}</span>;
  }
  return (
    <span className={level}>
      {freshness.text}
      {freshness.label ? (
        <>
          {' '}
          <span className={`${styles.badge} ${level}`}>{freshness.label}</span>
        </>
      ) : null}
    </span>
  );
}
