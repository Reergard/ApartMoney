import type { ReactNode } from 'react';
import { Icon } from './Icon';
import type { IconName } from './Icon';
import styles from './EmptyState.module.css';

type Props = {
  title: string;
  text?: ReactNode;
  icon?: IconName;
  /** Кнопка или ссылка под текстом. */
  action?: ReactNode;
};

/** Пустой экран или блок. Тихий интерфейс: когда всё в порядке, показываем это. */
export function EmptyState({ title, text, icon = 'calm', action }: Props) {
  return (
    <div className={styles.empty}>
      <span className={styles.icon}>
        <Icon name={icon} size="2.5rem" />
      </span>
      <h2 className={styles.title}>{title}</h2>
      {text ? <p className={styles.text}>{text}</p> : null}
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  );
}
