import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import {
  emptyDraft,
  syncAccountsWithBanks,
  useFinishOnboarding,
  validateAccounts,
  validateBanks,
  validateSalary,
} from '../services/onboarding.service';
import type { OnboardingDraft, StepErrors } from '../services/onboarding.service';
import { isOnboarded, useSettings } from '../services/settings.service';
import { Button } from '../shared/Button';
import { Container } from '../shared/Container';
import { Icon } from '../shared/Icon';
import { AccountsStep } from './steps/AccountsStep';
import { BanksStep } from './steps/BanksStep';
import { CurrencyStep } from './steps/CurrencyStep';
import { SalaryStep } from './steps/SalaryStep';
import styles from './Onboarding.module.css';

export type StepProps = {
  draft: OnboardingDraft;
  change: (patch: Partial<OnboardingDraft>) => void;
  errors: StepErrors;
};

const STEPS = [
  { title: 'В какой валюте считать?', Component: CurrencyStep, validate: () => ({}) },
  { title: 'Где твои деньги?', Component: BanksStep, validate: validateBanks },
  { title: 'Какие счета и карты?', Component: AccountsStep, validate: validateAccounts },
  { title: 'Когда приходит зарплата?', Component: SalaryStep, validate: validateSalary },
] as const;

/** Первый запуск: валюта → банки → счета → зарплата. Без таб-бара. */
export function OnboardingScreen() {
  const settings = useSettings();
  const finish = useFinishOnboarding();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<OnboardingDraft>(emptyDraft);
  const [index, setIndex] = useState(0);
  const [errors, setErrors] = useState<StepErrors>({});

  if (settings.isPending) return null;
  if (isOnboarded(settings.data)) return <Navigate to="/" replace />;

  const step = STEPS[index];
  const isLast = index === STEPS.length - 1;

  const change = (patch: Partial<OnboardingDraft>) => {
    setDraft((current) => {
      const next = { ...current, ...patch };
      return patch.banks ? { ...next, accounts: syncAccountsWithBanks(next) } : next;
    });
    setErrors({});
  };

  const next = () => {
    const found = step.validate(draft);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    if (!isLast) {
      setIndex(index + 1);
      return;
    }
    finish.mutate(draft, { onSuccess: () => navigate('/', { replace: true }) });
  };

  return (
    <Container className={styles.screen}>
      <header className={styles.top}>
        {index > 0 ? (
          <button
            type="button"
            className={styles.back}
            onClick={() => {
              setErrors({});
              setIndex(index - 1);
            }}
          >
            <Icon name="back" label="Назад" />
          </button>
        ) : (
          <span className={styles.back} />
        )}
        <ol className={styles.dots} aria-label={`Шаг ${index + 1} из ${STEPS.length}`}>
          {STEPS.map((s, i) => (
            <li key={s.title} className={i <= index ? styles.dotDone : styles.dot} />
          ))}
        </ol>
        <span className={styles.back} />
      </header>

      <form
        className={styles.form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          next();
        }}
      >
        <h1 className={styles.title}>{step.title}</h1>
        <step.Component draft={draft} change={change} errors={errors} />

        <div className={styles.footer}>
          {finish.isError ? <p className={styles.error}>{finish.error.message}</p> : null}
          <Button type="submit" block disabled={finish.isPending}>
            {isLast ? 'Готово' : 'Дальше'}
          </Button>
        </div>
      </form>
    </Container>
  );
}
