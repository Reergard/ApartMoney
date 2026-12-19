import type { BankId } from '@apartmoney/core';
import { bankName } from '../services/onboarding.service';
import styles from './Import.module.css';

/**
 * Где в интернет-банке взять историю операций. Названия кнопок у банков меняются,
 * поэтому шаги общие, а формат файла не важен: приложение узнаёт его само.
 */
const ONLINE_BANKING: Partial<Record<BankId, string>> = {
  ceska_sporitelna: 'George',
  csob: 'ČSOB Internetbanking или ČSOB Smart',
  komercni: 'KB+',
  raiffeisen: 'Online banking Raiffeisenbank',
  moneta: 'Internet Banka или Smart Banka MONETA',
  unicredit: 'Smart Banking UniCredit',
  fio: 'Internetbanking Fio',
  air: 'Můj Air',
  mbank: 'mBank',
};

type Props = {
  /** Банки счетов человека, без повторов. Инструкция только для них. */
  banks: readonly BankId[];
};

/** Короткая инструкция, где взять выписку, — только для банков, где у человека есть счета. */
export function BankGuide({ banks }: Props) {
  return (
    <details className={styles.guide}>
      <summary>Как скачать выписку из банка</summary>
      <div className={styles.guideBody}>
        {banks.map((bank) => (
          <div key={bank}>
            <p className={styles.guideTitle}>{bank === 'other' ? 'Другой банк' : bankName(bank)}</p>
            <ol>
              <li>
                Открой {ONLINE_BANKING[bank] ?? 'интернет-банк'}, затем счёт и историю операций.
              </li>
              <li>
                Нажми экспорт или «Stáhnout» и выбери любой формат: CSV, XLSX, XML, GPC (ABO) или
                PDF.
              </li>
              <li>Укажи период, например с прошлой зарплаты, и скачай файл.</li>
            </ol>
          </div>
        ))}
        <p className={styles.muted}>
          Лучше таблица (CSV, XLSX) или XML: PDF тоже подойдёт, но его строки придётся проверить
          внимательнее. Файл можно выбрать здесь или прислать через «Поделиться → ApartMoney». Он
          читается только на устройстве.
        </p>
      </div>
    </details>
  );
}
