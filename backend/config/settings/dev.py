"""Локальная разработка. Этот модуль не используется на сервере."""

import os

from .base import *  # noqa: F403

DEBUG = True
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "dev-only-not-for-production")
# Телефон в той же сети должен открывать healthcheck. В проде список хостов задаётся явно.
ALLOWED_HOSTS = ["*"]
