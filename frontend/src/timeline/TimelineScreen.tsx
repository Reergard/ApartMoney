import { periodSummary } from '../services/period.service';
import { useSettings } from '../services/settings.service';
import { Container } from '../shared/Container';
import { pluralRu } from '../shared/plural';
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

function daysWord(n: number): string {
  return pluralRu(n, 'день', 'дня', 'дней');
}
