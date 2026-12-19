import type { SqlDriver, SqlExecutor } from '../driver';
import type { RepoContext } from '../context';
import { defaultNewId, defaultNow } from '../context';
import { accountsRepository } from './accounts';
import { categoriesRepository } from './categories';
import { exchangeRatesRepository } from './exchangeRates';
import { paymentInstancesRepository } from './paymentInstances';
import { projectsRepository } from './projects';
import { recurringPaymentsRepository } from './recurringPayments';
import { settingsRepository } from './settings';
import { transactionsRepository } from './transactions';
import { transferDismissalsRepository } from './transferDismissals';

export type Repositories = ReturnType<typeof buildRepositories>;

export type Database = Repositories & {
  /**
   * Несколько записей одним целым: импорт пачки, две ноги перевода, платёж и его операция.
   * Внутри пользуйся только переданными репозиториями.
   */
  inTransaction<T>(fn: (repos: Repositories) => Promise<T>): Promise<T>;
};

type Options = Partial<Pick<RepoContext, 'newId' | 'now'>>;

export function createRepositories(driver: SqlDriver, options: Options = {}): Database {
  const newId = options.newId ?? defaultNewId;
  const now = options.now ?? defaultNow;
  return {
    ...buildRepositories({ db: driver, newId, now }),
    inTransaction: (fn) =>
      driver.transaction((tx: SqlExecutor) => fn(buildRepositories({ db: tx, newId, now }))),
  };
}

function buildRepositories(context: RepoContext) {
  return {
    accounts: accountsRepository(context),
    categories: categoriesRepository(context),
    projects: projectsRepository(context),
    transactions: transactionsRepository(context),
    recurringPayments: recurringPaymentsRepository(context),
    paymentInstances: paymentInstancesRepository(context),
    settings: settingsRepository(context),
    transferDismissals: transferDismissalsRepository(context),
    exchangeRates: exchangeRatesRepository(context),
  };
}

export type { AccountsRepository, AccountUsage, NewAccount } from './accounts';
export type { CategoriesRepository, NewCategory } from './categories';
export type { ExchangeRatesRepository, RateSource } from './exchangeRates';
export type { TransferDismissalsRepository } from './transferDismissals';
export type {
  NewPaymentInstance,
  PaymentInstanceFilter,
  PaymentInstancesRepository,
} from './paymentInstances';
export type { NewProject, ProjectsRepository } from './projects';
export type { NewRecurringPayment, RecurringPaymentsRepository } from './recurringPayments';
export type { SettingsRepository } from './settings';
export type { NewTransaction, TransactionFilter, TransactionsRepository } from './transactions';
