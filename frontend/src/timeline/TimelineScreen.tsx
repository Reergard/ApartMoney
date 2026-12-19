import { periodSummary } from '../services/period.service';
import { useSettings } from '../services/settings.service';
import { Container } from '../shared/Container';
import { EmptyState } from '../shared/EmptyState';
import { ScreenHeader } from '../shared/ScreenHeader';
import styles from './TimelineScreen.module.css';

/** Главная: лента от сегодня до зарплаты. Пока каркас — сама лента появится на этапе 8. */
export function TimelineScreen() {
  const { data: settings = null } = useSettings();
  const { daysLeft, period } = periodSummary(settings);
  const until = period.mode === 'paycycle' ? 'до зарплаты' : 'до конца месяца';

  return (
    <Container>
      <ScreenHeader title="Главная" />
      <p className={styles.period}>
        <span className={styles.days}>{daysLeft}</span> {daysWord(daysLeft)} {until}
      </p>
      <EmptyState
        title="Пока всё спокойно"
        text="Здесь будет лента платежей до зарплаты и линия баланса каждого счёта."
      />
    </Container>
  );
}

/** Склонение для подписи. Не деньги, поэтому живёт рядом с экраном. */
function daysWord(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return 'день';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'дня';
  return 'дней';
}
