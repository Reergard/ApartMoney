import { useState } from 'react';
import { money } from '@apartmoney/core';
import { useAccounts } from '../services/accounts.service';
import { bankName } from '../services/onboarding.service';
import { useSettings } from '../services/settings.service';
import { BottomSheet } from '../shared/BottomSheet';
import { Button } from '../shared/Button';
import { Container } from '../shared/Container';
import { MoneyText } from '../shared/MoneyText';
import { ScreenHeader } from '../shared/ScreenHeader';
import { useBackendHealth } from './useBackendHealth';
import styles from './MoreScreen.module.css';

/** «Ещё»: счета, настройки зарплаты, служебное. Управление счетами — этап 4. */
export function MoreScreen() {
  const { data: settings } = useSettings();
  const { data: accounts = [] } = useAccounts();
  const health = useBackendHealth();
  const [aboutOpen, setAboutOpen] = useState(false);

  return (
    <Container>
      <ScreenHeader title="Ещё" />

      <section className={styles.section}>
        <h2 className={styles.heading}>Счета</h2>
        <ul className={styles.list}>
          {accounts.map((account) => (
            <li key={account.id} className={styles.row}>
              <span>
                {account.name}
                <span className={styles.muted}>
                  {' '}
                  · {bankName(account.bankId)}
                  {account.lastSymbols ? ` ··${account.lastSymbols}` : ''}
                </span>
              </span>
              <MoneyText
                value={money(account.balanceMinor, account.currency)}
                size="sm"
                tone="muted"
              />
            </li>
          ))}
        </ul>
      </section>

      {settings ? (
        <section className={styles.section}>
          <h2 className={styles.heading}>Зарплата</h2>
          <dl className={styles.facts}>
            <dt>День</dt>
            <dd>
              {settings.payday ? `${settings.payday}-е число` : 'нет постоянной, период — месяц'}
            </dd>
            {settings.salaryMinor !== null ? (
              <>
                <dt>Сумма</dt>
                <dd>
                  <MoneyText value={money(settings.salaryMinor, settings.baseCurrency)} size="sm" />
                </dd>
              </>
            ) : null}
            <dt>Валюта</dt>
            <dd>{settings.baseCurrency}</dd>
          </dl>
        </section>
      ) : null}

      <section className={styles.section}>
        <Button variant="secondary" block onClick={() => setAboutOpen(true)}>
          О приложении
        </Button>
      </section>

      <BottomSheet open={aboutOpen} onClose={() => setAboutOpen(false)} title="ApartMoney">
        <dl className={styles.facts}>
          <dt>Данные</dt>
          <dd>Только на этом устройстве</dd>
          <dt>Бэкенд</dt>
          <dd>{health}</dd>
        </dl>
      </BottomSheet>
    </Container>
  );
}
