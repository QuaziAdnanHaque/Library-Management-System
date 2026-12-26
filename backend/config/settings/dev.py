import os

from .base import *  # noqa: F401, F403

DEBUG = True

if not SECRET_KEY:
    SECRET_KEY = "dev-only-insecure-secret-key-lms-local-2026-change-before-deploying"

if not os.environ.get("DJANGO_ALLOWED_HOSTS"):
    ALLOWED_HOSTS = ["localhost", "127.0.0.1", "backend"]

if not CSRF_TRUSTED_ORIGINS:
    CSRF_TRUSTED_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173"]

SESSION_COOKIE_SECURE = False
CSRF_COOKIE_SECURE = False

# Use SQLite for local (non-Docker) dev when USE_SQLITE=true or POSTGRES_HOST is unset.
# Docker Compose sets POSTGRES_HOST=db explicitly, so containers continue using PostgreSQL.
if env_bool("USE_SQLITE", False) or not os.environ.get("POSTGRES_HOST"):
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
        }
    }
