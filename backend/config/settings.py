import os
import sys
from pathlib import Path

# Build paths inside the project like this: BASE_DIR / 'subdir'.
BASE_DIR = Path(__file__).resolve().parent.parent

# Read backend/.env (next to manage.py) so GOOGLE_CLIENT_ID etc. work without exporting variables
from dotenv import load_dotenv
load_dotenv(BASE_DIR / '.env')

# SECURITY WARNING: keep the secret key used in production secret!
SECRET_KEY = os.environ.get('SECRET_KEY', 'django-insecure-resqlink-dev-only-change-me')

# SECURITY WARNING: don't run with debug turned on in production!
DEBUG = os.environ.get('DEBUG', 'True').lower() in ('true', '1', 'yes')

ALLOWED_HOSTS = [host.strip() for host in os.environ.get('ALLOWED_HOSTS', '*').split(',') if host.strip()]

# Application definition
INSTALLED_APPS = [
    # 'daphne' MUST be the very first app. Its presence is what makes Django's own
    # `runserver` command serve WebSockets as well as normal HTTP in development —
    # without it, `channels` alone only works behind a separate ASGI server, and
    # `manage.py runserver` would silently keep ignoring every ws:// connection.
    'daphne',

    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',

    # Third-party apps
    'channels',
    'rest_framework',

    # Local apps
    'accounts.apps.AccountsConfig',
    'emergencies.apps.EmergenciesConfig',
]

# ---------------------------------------------------------------------------
# Channels (WebSockets)
# ---------------------------------------------------------------------------
# This tells Django "the real entry point is config/asgi.py", so daphne/runserver
# route plain HTTP to Django as usual AND ws:// connections to our consumers.
ASGI_APPLICATION = 'config.asgi.application'

# The "channel layer" is how one process (e.g. the request that just confirmed a
# volunteer offer) can tell another process (someone's open websocket connection)
# "send this out" — they are not the same Python process, so this needs a shared
# message bus. We reuse the same Redis instance Celery already uses; if Redis is
# down, broadcasts are simply skipped (see emergencies/realtime.py) rather than
# breaking the HTTP request that triggered them.
CHANNEL_LAYERS = {
    'default': {
        'BACKEND': 'channels_redis.core.RedisChannelLayer',
        'CONFIG': {
            'hosts': [os.environ.get('CELERY_BROKER_URL', 'redis://redis:6379/0')],
        },
    },
}

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'config.cors_middleware.SimpleCorsMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'config.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [BASE_DIR / 'templates'],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'config.wsgi.application'

# Custom User Model
AUTH_USER_MODEL = 'accounts.CustomUser'

# Database configuration: support PostgreSQL with SQLite fallback
DB_NAME = os.environ.get('DB_NAME')
DB_USER = os.environ.get('DB_USER')
DB_PASSWORD = os.environ.get('DB_PASSWORD')
DB_HOST = os.environ.get('DB_HOST')
DB_PORT = os.environ.get('DB_PORT', '5432')

use_postgres = bool(DB_NAME and DB_USER and DB_HOST)
if use_postgres:
    try:
        import psycopg2  # noqa: F401
    except ImportError:
        try:
            import psycopg  # noqa: F401
        except ImportError:
            use_postgres = False

if use_postgres:
    DATABASES = {
        'default': {
            'ENGINE': 'django.db.backends.postgresql',
            'NAME': DB_NAME,
            'USER': DB_USER,
            'PASSWORD': DB_PASSWORD,
            'HOST': DB_HOST,
            'PORT': DB_PORT,
        }
    }
else:
    DATABASES = {
        'default': {
            'ENGINE': 'django.db.backends.sqlite3',
            'NAME': BASE_DIR / 'db.sqlite3',
        }
    }

# Password validation
AUTH_PASSWORD_VALIDATORS = [
    {
        'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator',
        'OPTIONS': {'min_length': 8},
    },
]

# REST Framework settings
REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': [
        'accounts.jwt_auth.JWTAuthentication',
        'rest_framework.authentication.SessionAuthentication',
    ],
    'DEFAULT_PERMISSION_CLASSES': [
        'rest_framework.permissions.AllowAny',
    ],
    'DEFAULT_RENDERER_CLASSES': [
        'rest_framework.renderers.JSONRenderer',
        'rest_framework.renderers.BrowsableAPIRenderer',
    ],
}

# JWT Token Lifetime Settings
# Google Sign-In: OAuth 2.0 Web client id from Google Cloud Console (free)
GOOGLE_CLIENT_ID = os.environ.get('GOOGLE_CLIENT_ID', '')

# Optional free LLM layer for the emergency form AI suggestions (leave empty to use the built-in rules only)
GROQ_API_KEY = os.environ.get('GROQ_API_KEY', '')
GROQ_MODEL = os.environ.get('GROQ_MODEL', 'llama-3.1-8b-instant')

JWT_ACCESS_TOKEN_LIFETIME_SECONDS = int(os.environ.get('JWT_ACCESS_LIFETIME', 3600))  # 1 hour
JWT_REFRESH_TOKEN_LIFETIME_SECONDS = int(os.environ.get('JWT_REFRESH_LIFETIME', 604800))  # 7 days

# Internationalization
LANGUAGE_CODE = 'en-us'
TIME_ZONE = 'Asia/Kolkata'
USE_I18N = True
USE_TZ = True

# Email Configuration (Console backend for zero-cost instant local testing)
EMAIL_BACKEND = os.environ.get('EMAIL_BACKEND', 'django.core.mail.backends.console.EmailBackend')
EMAIL_HOST = os.environ.get('EMAIL_HOST', 'smtp.gmail.com')
EMAIL_PORT = int(os.environ.get('EMAIL_PORT', 587))
EMAIL_USE_TLS = os.environ.get('EMAIL_USE_TLS', 'True').lower() in ('true', '1', 'yes')
EMAIL_HOST_USER = os.environ.get('EMAIL_HOST_USER', '')
EMAIL_HOST_PASSWORD = os.environ.get('EMAIL_HOST_PASSWORD', '')
DEFAULT_FROM_EMAIL = os.environ.get('DEFAULT_FROM_EMAIL', 'ResQLink Emergency Network <no-reply@resqlink.org>')

# Celery (background jobs such as OTP e-mails). Redis is the message broker.
CELERY_BROKER_URL = os.environ.get('CELERY_BROKER_URL', 'redis://redis:6379/0')
CELERY_RESULT_BACKEND = None                  # results are never read, so nothing is stored in Redis
CELERY_TASK_IGNORE_RESULT = True
CELERY_TASK_ACKS_LATE = True                  # a task is re-delivered if the worker dies mid-way
CELERY_TASK_TIME_LIMIT = 60                   # hard stop for a stuck task (seconds)
CELERY_BROKER_CONNECTION_RETRY_ON_STARTUP = True
CELERY_BROKER_TRANSPORT_OPTIONS = {'socket_connect_timeout': 2}   # fail fast so the API can fall back to direct e-mail
# Run tasks immediately in the same process when testing, so tests need no Redis or worker
CELERY_TASK_ALWAYS_EAGER = 'test' in sys.argv or os.environ.get('CELERY_TASK_ALWAYS_EAGER', '').lower() in ('true', '1')

# Static files (CSS, JavaScript, Images)
STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'

MEDIA_URL = '/media/'
MEDIA_ROOT = BASE_DIR / 'media'

# ---------------------------------------------------------------------------
# Private file storage (emergency photos, profile avatars) — see
# config/storage_backends.py for the actual decision logic. Left blank
# (the default), all these env vars keep the project on local disk exactly
# as before. Set the three CLOUDINARY_* ones (only where you actually have a
# Cloudinary account — never committed to git) to switch private uploads to
# Cloudinary; the three AWS_* ones do the same for S3, for whenever that
# account is ready. If both sets happen to be set, Cloudinary wins.
# ---------------------------------------------------------------------------
CLOUDINARY_CLOUD_NAME = os.environ.get('CLOUDINARY_CLOUD_NAME', '')
CLOUDINARY_API_KEY = os.environ.get('CLOUDINARY_API_KEY', '')
CLOUDINARY_API_SECRET = os.environ.get('CLOUDINARY_API_SECRET', '')

AWS_ACCESS_KEY_ID = os.environ.get('AWS_ACCESS_KEY_ID', '')
AWS_SECRET_ACCESS_KEY = os.environ.get('AWS_SECRET_ACCESS_KEY', '')
AWS_STORAGE_BUCKET_NAME = os.environ.get('AWS_STORAGE_BUCKET_NAME', '')
AWS_S3_REGION_NAME = os.environ.get('AWS_S3_REGION_NAME', 'ap-south-1')

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------
# Without this, Django only prints uncaught exceptions to the console and
# throws away everything else (warnings, our own debug lines, Celery task
# failures that we catch and log ourselves). This gives us:
#   - console output always (so `docker compose logs backend` still works)
#   - a rotating file under logs/ so history survives container restarts
#   - our own app code (accounts, emergencies) logged at INFO so we can see
#     OTP sends, AI-assist fallbacks, offer confirmations etc. without DEBUG
#     being on in production
LOGS_DIR = BASE_DIR / 'logs'
LOGS_DIR.mkdir(exist_ok=True)

LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'formatters': {
        'verbose': {
            'format': '{asctime} {levelname} {name} - {message}',
            'style': '{',
        },
        'simple': {
            'format': '{levelname} {message}',
            'style': '{',
        },
    },
    'handlers': {
        'console': {
            'level': 'INFO',
            'class': 'logging.StreamHandler',
            'formatter': 'simple',
        },
        'file': {
            'level': 'INFO',
            'class': 'logging.handlers.RotatingFileHandler',
            'filename': LOGS_DIR / 'resqlink.log',
            'maxBytes': 5 * 1024 * 1024,   # 5 MB per file
            'backupCount': 3,               # keep 3 old files, then overwrite the oldest
            'formatter': 'verbose',
        },
    },
    'root': {
        'handlers': ['console'],
        'level': 'WARNING',
    },
    'loggers': {
        'django': {
            'handlers': ['console', 'file'],
            'level': os.environ.get('DJANGO_LOG_LEVEL', 'INFO'),
            'propagate': False,
        },
        'django.request': {
            # Every 500 error Django would otherwise only show in DEBUG mode
            'handlers': ['console', 'file'],
            'level': 'ERROR',
            'propagate': False,
        },
        # Our own apps: use `logging.getLogger(__name__)` inside any accounts/
        # or emergencies/ module and these settings apply automatically.
        'accounts': {
            'handlers': ['console', 'file'],
            'level': 'INFO',
            'propagate': False,
        },
        'emergencies': {
            'handlers': ['console', 'file'],
            'level': 'INFO',
            'propagate': False,
        },
    },
}
