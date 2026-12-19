# Куда класть файл

Повторяет таблицу из `docs/ROADMAP.md`. Папка фичи создаётся вместе с первым файлом, пустые каталоги не заводим.

| Что это? | Куда |
|---|---|
| Расчёт, формула, правило | `packages/core/src/<модуль>/` |
| SQL, миграции, репозиторий | `frontend/src/db/` |
| Склейка core и базы, хуки запросов | `frontend/src/services/` |
| Экран | папка фичи: `timeline/`, `payments/`, `accounts/`… |
| Мелкий компонент, хук, утилита | `frontend/src/shared/` |
| Крупный блок экрана | `frontend/src/widgets/` |
| Запрос к Django | `frontend/src/api/` |
| Профиль банка | `packages/core/src/importers/<банк>/` и инструкция в `frontend/src/import/` |
| Решение | `docs/DECISIONS.md` |
| Служебный экран спайков (только `--mode spike`) | `frontend/src/diagnostics/` |

Компонент получает уже посчитанный результат. Светофор, лимит и «переведи сумму» считаются в core.

## Что где сейчас

| Папка | Что внутри |
|---|---|
| `app/` | `Base.tsx` (вкладки + таб-бар, отправляет на онбординг), `router.tsx`, `providers.tsx` (база и QueryClient), `StatusScreen.tsx` (загрузка и ошибки) |
| `services/` | `database.tsx` и `databaseContext.ts` (база открывается один раз, `useDatabase()`), `queryKeys.ts`, `settings.service.ts`, `accounts.service.ts`, `period.service.ts`, `onboarding.service.ts` |
| `onboarding/` | Первый запуск, шаги в `steps/` |
| `timeline/` | Главная |
| `payments/`, `transactions/` | Вкладки-заглушки |
| `settings/` | Вкладка «Ещё» |
| `shared/` | Компоненты из `COMPONENTS.md` |
| `widgets/` | `TabBar` |

## Маршруты

| Путь | Экран |
|---|---|
| `/onboarding` | Первый запуск, без таб-бара. После прохождения отправляет на `/` |
| `/` | Главная (лента до зарплаты) |
| `/payments` | Платежи |
| `/transactions` | Операции |
| `/more` | Ещё |

## Данные на экране

Экран берёт данные через хук из `services/` (`useSettings`, `useAccounts`), а тот — из репозитория через TanStack Query. Запись идёт через `useMutation` в сервисе, после неё сервис сбрасывает ключи из `queryKeys.ts`. Экраны не импортируют `db/` напрямую.

## Стили

CSS Modules рядом с компонентом и токены в `main.css`, как в FanVers. Цвета, отступы, размеры шрифта и радиусы — только через токены. Тёмная тема меняет значения токенов по `prefers-color-scheme`. Макет только мобильный, колонка до `--content-max`. Отступы под вырез и полосу жестов — `--safe-top` и `--safe-bottom`.

Слой базы описан в `DB_LAYER.md`, компоненты — в `COMPONENTS.md`. Документы, которые появятся вместе с фичами: `NOTIFICATIONS_FRONTEND.md`, `IMPORT_FRONTEND.md`, `PAYMENTS_FRONTEND.md`, `TIMELINE_FRONTEND.md`.
