# Куда класть файл

Повторяет таблицу из `docs/ROADMAP.md`. Папка фичи создаётся вместе с первым файлом, пустые каталоги не заводим.

| Что это? | Куда |
|---|---|
| Расчёт, формула, правило | `packages/core/src/<модуль>/` |
| SQL, миграции, репозиторий | `frontend/src/db/` |
| Склейка core и базы | `frontend/src/services/` |
| Экран | папка фичи: `timeline/`, `payments/`, `accounts/`… |
| Мелкий компонент, хук, утилита | `frontend/src/shared/` |
| Крупный блок экрана | `frontend/src/widgets/` |
| Запрос к Django | `frontend/src/api/` |
| Профиль банка | `packages/core/src/importers/<банк>/` и инструкция в `frontend/src/import/` |
| Решение | `docs/DECISIONS.md` |

Компонент получает уже посчитанный результат. Светофор, лимит и «переведи сумму» считаются в core.

Стили — CSS Modules и токены в `main.css`, как в FanVers. Макет — только мобильный. Каркас шапки и нижней панели будет в `app/Base.tsx`.

Документы этой папки, которые появятся вместе с фичами: `COMPONENTS.md`, `DB_LAYER.md`, `NOTIFICATIONS_FRONTEND.md`, `IMPORT_FRONTEND.md`, `PAYMENTS_FRONTEND.md`, `TIMELINE_FRONTEND.md`.
