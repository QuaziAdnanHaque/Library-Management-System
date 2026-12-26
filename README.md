# Athenaeum — Library Management System

Production-quality full-stack **Library Management System** built with **Django 5.2 LTS**, **Django REST Framework**, **PostgreSQL 16**, **React 19 + TypeScript (strict)**, **TanStack Query**, and **Docker Compose**.

## Features

- **JWT Authentication & Security**
  - Access token lifetime: `10 minutes`; refresh token lifetime: `1 day` with rotation and blacklisting (`djangorestframework-simplejwt`).
  - Tokens stored in `sessionStorage` and sent via `Authorization: Bearer <token>`.
  - Single-flight automatic token refresh (`refreshPromise` deduplication + `authEpoch` logout-race protection) so parallel `401` responses trigger only **one** refresh request.
  - Logout blacklists the refresh token and clears client storage and query cache.
  - Rate-limited login, registration, and refresh (`DatabaseCache`-backed `ScopedRateThrottle`, shared across Gunicorn workers).
  - Django Admin retains session authentication and CSRF protection; `/api/v1/` accepts JWT only.
  - Strict Content Security Policy (`default-src 'self'; script-src 'self'; style-src 'self'; ...`) in Nginx, dedicated CSP blocks for `/admin/` and `/api/docs/`, zero `dangerouslySetInnerHTML` (enforced via ESLint), and `drf-spectacular-sidecar` for offline Swagger UI assets.
- **Role-Based Access Control (Custom `User` model from migration `0001`)**
  - **Member**: self-registers, browses catalog, requests/renews/cancels loans, joins FIFO reservation queues, submits/tracks donations, views only their own records.
  - **Librarian**: manages categories/authors/books/copies, issues and receives books, processes returns and records copy conditions, marks fines paid or waived, reviews and receives donations.
  - **Admin**: manages librarians and singleton `LibrarySettings` through Django Admin (`/admin/`), plus staff API/UI access.
- **Catalog & Search**
  - Normalized `Category`, `Author`, `Book` (validated ISBN-10/13), and `BookCopy` (unique barcode, condition, status: `available`, `on_hold`, `borrowed`, `lost`, `damaged`).
  - Search by title, author, or hyphenated/normalized ISBN; filter by category and availability; paginate (`page_size` up to 100).
  - Exact copy counts and waitlist counts computed via correlated SQL subqueries (no N+1 queries).
- **Borrowing, Returns & Fines**
  - Service-layer logic inside `transaction.atomic()` with consistent `select_for_update()` lock ordering (`User` → `Book` → `BookCopy` → `Loan`) plus PostgreSQL partial unique constraints (`unique_active_loan_per_copy`, `unique_open_loan_per_member_book`).
  - Configurable loan period (`14` days), loan limit (`3` active + pending), renewals (`1` if no member is waiting), overdue blocking, fine rate (`$1.00/day`), fine block limit (`$10.00`), and hold window (`48` hours).
  - Late fines snapshot `rate_per_day` at return time; librarians mark fines `paid` or `waived` (no online payments).
- **Reservations Queue & Scheduler**
  - First-come, first-served queue when no copy is available, with SQL-computed 1-indexed `queue_position`.
  - Good-condition returns, newly added copies, repaired copies, and received donations automatically hold copies for the oldest waiting member for `48` hours.
  - Dedicated `scheduler` Docker service runs `python manage.py expire_reservations` periodically (signal-safe loop with heartbeat healthcheck), rotating expired holds to the next waiting member or back to `available`.
- **Book Donations**
  - Strict flow: `pending` → `approved` / `rejected` → `received`.
  - `Book` (if new by ISBN) and `BookCopy` (`acquisition_source="donation"`) are created **only** when marked `received`.
- **Role Dashboards**
  - Member dashboard: active loans, due dates, overdue/fine blocks, unpaid fines, active reservations, and donation summary.
  - Librarian dashboard: KPI counts plus actionable tables for pending requests, overdue books, donations queue, and expiring holds.

## Quick Start (Development)

```bash
cp .env.example .env
# Edit .env if desired (dev defaults work out of the box)

docker compose up --build
```

Services started by `docker compose up --build`:
- `db` — PostgreSQL 16 with persistent volume `postgres_data` and `pg_isready` healthcheck
- `backend` — Django 5.2 LTS + DRF (`http://localhost:8000`, healthcheck `/api/v1/health/`)
- `frontend` — Vite dev server proxying `/api`, `/admin`, and `/static` on the **same origin** (`http://localhost:5173`)
- `scheduler` — Periodic reservation hold expiry (`manage.py run_scheduler`)

### Seed Demo Data (Optional)

Run inside the backend container (idempotent — safe to run repeatedly):

```bash
docker compose exec backend python manage.py seed_demo_data --password "YourDemoPassword123!"
```

Seeded accounts:
- Admin: `admin@athenaeum.local`
- Librarian: `librarian@athenaeum.local`
- Member (clean, ready to borrow): `member@athenaeum.local`
- Member (with sample overdue loan & `$5.00` fine): `reader@athenaeum.local`

## API Documentation & Admin

- React App (same origin): `http://localhost:5173/`
- Swagger UI: `http://localhost:5173/api/docs/`
- ReDoc: `http://localhost:5173/api/redoc/`
- OpenAPI 3 Schema: `http://localhost:5173/api/schema/`
- Django Admin: `http://localhost:5173/admin/`

All REST endpoints are versioned under `/api/v1/` and return consistent errors:

```json
{
  "error": {
    "code": "loan_limit_exceeded",
    "message": "You have reached the maximum of 3 active and pending loans.",
    "details": {}
  }
}
```

### Endpoint Groups (`/api/v1/`)
- **Health & Settings**: `GET /health/`, `GET /settings/public/`
- **Auth**: `POST /auth/register/`, `POST /auth/login/`, `POST /auth/refresh/`, `POST /auth/logout/`, `GET /auth/me/`
- **Catalog**: `/categories/`, `/authors/`, `/books/`, `/books/{id}/copies/`, `/copies/`
- **Circulation**: `/loans/`, `/loans/my-status/`, `/loans/{id}/issue|reject|cancel|renew|return/`, `/fines/`, `/fines/{id}/pay|waive/`
- **Reservations**: `/reservations/`, `/reservations/{id}/cancel/`
- **Donations**: `/donations/`, `/donations/{id}/approve|reject|receive/`
- **Dashboards**: `GET /dashboard/member/`, `GET /dashboard/librarian/`

## Running Tests & Quality Checks

### Backend (PostgreSQL 16 inside Docker)
```bash
docker compose exec backend python manage.py check
docker compose exec backend python manage.py makemigrations --check --dry-run
docker compose exec backend pytest --cov=apps --cov-report=term-missing
```

### Frontend
```bash
cd frontend
npm run typecheck
npm run lint
npm run test
npm run build
```

### Reservation Expiry Command (Manual Trigger)
```bash
docker compose exec backend python manage.py expire_reservations
```

## Production Deployment

Production uses multi-stage builds with **Gunicorn** (non-root `appuser`) and **unprivileged Nginx** (`nginxinc/nginx-unprivileged:1.27-alpine`) serving the built SPA, static Django Admin / Swagger assets from a shared volume, and strict CSP headers:

```bash
cp .env.example .env
# Set strong DJANGO_SECRET_KEY (>=50 chars), POSTGRES_PASSWORD, DJANGO_ALLOWED_HOSTS,
# CSRF_TRUSTED_ORIGINS, NUM_PROXIES=1, and SECURE_COOKIES=true / SECURE_SSL_REDIRECT=true behind TLS.

docker compose -f docker-compose.prod.yml up --build -d
```

## Environment Variables

See [.env.example](.env.example) for all configuration options. Production settings (`config/settings/prod.py`) fail fast if `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS`, or `POSTGRES_PASSWORD` are missing or weak.

Dynamic library policies (`loan_days`, `max_active_loans`, `max_renewals`, `fine_per_day`, `fine_block_limit`, `reservation_hold_hours`) are stored in the singleton `LibrarySettings` table and edited by Admins in Django Admin.
