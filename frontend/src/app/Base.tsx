import { Navigate, Outlet } from 'react-router';
import { isOnboarded, useSettings } from '../services/settings.service';
import { TabBar } from '../widgets/TabBar';
import styles from './Base.module.css';

/**
 * Каркас вкладок: контент и нижний таб-бар. Пока первый запуск не пройден,
 * отправляет на онбординг.
 */
export function Base() {
  const settings = useSettings();
  if (settings.isPending) return null;
  if (settings.isError) throw settings.error;
  if (!isOnboarded(settings.data)) return <Navigate to="/onboarding" replace />;

  return (
    <div className={styles.base}>
      <main className={styles.main}>
        <Outlet />
      </main>
      <TabBar />
    </div>
  );
}
