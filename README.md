# ApartMoney

Личные финансы. Главный вопрос приложения: хватит ли денег на каждом счёте до следующей зарплаты и что куда перевести.

Название — ApartMoney, id приложения `app.apartmoney`. См. `docs/DECISIONS.md`.

## Как устроено

- `packages/core` — расчёты на чистом TypeScript. Интерфейс деньги не считает.
- `frontend` — Vite, React, TypeScript. Позже оборачивается в Capacitor.
- `backend` — Django: аккаунт, зашифрованный бэкап, позже оплата. Балансы и операции на сервере не живут.
- `docs` — общая документация. Прогресс ведётся в `docs/ROADMAP.md`.

**Не знаешь, что где в документации? Начни с [путеводителя](docs/README.md).**

## Запуск

Нужны Node.js 20 и Python 3.12.

```powershell
npm install
npm test
npm run dev
```

Бэкенд, из корня:

```powershell
.\.venv\Scripts\python.exe -m pip install -r backend\requirements\dev.txt
.\.venv\Scripts\python.exe -m pytest backend
.\.venv\Scripts\python.exe backend\manage.py runserver
```

Фронтенд проксирует `/api` на `http://127.0.0.1:8000`. Страница на `http://127.0.0.1:5173` показывает, отвечает ли healthcheck.

Виртуальное окружение Python лежит в `.venv` в корне и в git не входит.
