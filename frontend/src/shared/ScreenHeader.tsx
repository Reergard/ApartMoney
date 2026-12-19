import type { ReactNode } from 'react';
import styles from './ScreenHeader.module.css';

/** Заголовок экрана под вырезом телефона. Справа — необязательное действие. */
export function ScreenHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <header className={styles.header}>
      <h1 className={styles.title}>{title}</h1>
      {action}
    </header>
  );
}
