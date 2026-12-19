import { NavLink } from 'react-router';
import { Icon } from '../shared/Icon';
import type { IconName } from '../shared/Icon';
import styles from './TabBar.module.css';

const TABS: readonly { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: 'Главная', icon: 'home' },
  { to: '/payments', label: 'Платежи', icon: 'payments' },
  { to: '/transactions', label: 'Операции', icon: 'transactions' },
  { to: '/more', label: 'Ещё', icon: 'more' },
];

/** Нижняя навигация. Высота — токен `--tabbar-height`, плюс полоса жестов. */
export function TabBar() {
  return (
    <nav className={styles.bar} aria-label="Разделы">
      {TABS.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end={tab.to === '/'}
          className={({ isActive }) => (isActive ? `${styles.tab} ${styles.active}` : styles.tab)}
        >
          <Icon name={tab.icon} />
          <span className={styles.label}>{tab.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
