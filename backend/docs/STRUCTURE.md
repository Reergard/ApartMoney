# Структура бэкенда

```
backend/
├── manage.py
├── config/
│   ├── settings/base.py    общие настройки, без секретов
│   ├── settings/dev.py     локально, ALLOWED_HOSTS=*
│   ├── settings/prod.py    ключ и хосты из окружения
│   ├── urls.py
│   ├── wsgi.py
│   └── asgi.py
├── apps/
│   ├── accounts/           аккаунт, этап 16
│   ├── backups/            зашифрованный blob, этап 16
│   ├── sharing/            общий кошелёк, этап 17
│   └── billing/            оплата, этап 19
├── requirements/
│   ├── base.txt
│   ├── dev.txt
│   └── prod.txt
└── tests/
```

Финансовые операции в эти приложения не добавляются. Сервер знает пользователя и непрозрачный бэкап.

Запуск тестов из корня репозитория:

```powershell
.\.venv\Scripts\python.exe -m pytest backend
```
