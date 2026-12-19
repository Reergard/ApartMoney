# packages/core

Чистые функции. Зависимостей от React, Capacitor и базы нет.

| Модуль | Состояние |
|---|---|
| `money` | целые единицы, разбор и формат строки, строка для поля ввода (`formatMajorInput`) |
| `periods` | цикл от зарплаты до зарплаты |
| `accounts` | свежесть остатка (`balanceFreshness`, флаг «по неактуальным данным»), проверка полей счёта и ручного баланса, чешский номер счёта и код банка (`czechAccount`, модуль 11) |
| `transactions` | проверка ручного ввода (`parseTransactionInput`, знак по виду), поиск пар для переводов (`findTransferCandidates`, ±3 дня), «пришло / ушло» без переводов (`cashFlow`), остаток сейчас (`currentBalance`), базовые категории (`DEFAULT_CATEGORIES`) |
| `currency` | курсы ČNB: разбор `daily.txt`, курс в тысячных кроны, пересчёт по дате через кроны (`convertMinor`) |
| `importers` | выписки: определение формата и банка (`parseStatementFile`), CSV/XLSX по названиям колонок, XML camt.053/052, GPC/ABO, PDF по строкам; сверка со счётом и дубли (`matchAccount`, `reviewRows`, `importSummary`) |
| `types` | Account, Transaction, Category, RecurringPayment, PaymentInstance, Project |

Дальше по дорожной карте: импортёры, дедупликация, правила категорий, экземпляры платежей, прогноз, аномалии, аналитика, проекты, кредиты, сверка, чистый капитал.

Тесты лежат рядом с модулем: `money.test.ts`, `payPeriod.test.ts`, `balanceFreshness.test.ts`. Запуск из корня: `npm test`.

Анонимизированные выписки банков кладутся в `fixtures/`. Пока их нет, профили банков не пишутся.
