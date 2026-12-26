import os

from .base import *  # noqa: F401, F403

DEBUG = False
SECRET_KEY = "test-only-secret-key-not-used-in-production-at-all-1234567890"
ALLOWED_HOSTS = ["testserver", "localhost", "127.0.0.1"]

# Speed up user creation during tests while still exercising Django password hashers
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.MD5PasswordHasher",
]

CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        "LOCATION": "lms-test-cache",
    }
}

DATABASES["default"]["CONN_MAX_AGE"] = 0

if os.environ.get("POSTGRES_HOST"):
    DATABASES["default"]["HOST"] = os.environ["POSTGRES_HOST"]
