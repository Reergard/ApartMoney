import { useState } from 'react';
import { money } from '@apartmoney/core';
import { AccountsSection } from '../accounts/AccountsSection';
import { CategoriesSection } from '../categories/CategoriesSection';
import { RatesSection } from '../rates/RatesSection';
import { useSettings } from '../services/settings.service';
import { BottomSheet } from '../shared/BottomSheet';
import { Button } from '../shared/Button';
import { Container } from '../shared/Container';
import { MoneyText } from '../shared/MoneyText';
import { ScreenHeader } from '../shared/ScreenHeader';
import { useBackendHealth } from './useBackendHealth';
import styles from './MoreScreen.module.css';

/** «Ещё»: счета, категории, курсы, настройки зарплаты, служебное. */
export function MoreScreen() {
  const { data: settings } = useSettings();
  const health = useBackendHealth();
  const [aboutOpen, setAboutOpen] = useState(false);

  return (
    <Container>
      <ScreenHeader title="Ещё" />

      <AccountsSection baseCurrency={settings?.baseCurrency ?? 'CZK'} />

      <CategoriesSection />

      <RatesSection baseCurrency={settings?.baseCurrency ?? 'CZK'} />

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
