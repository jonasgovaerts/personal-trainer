# Personal Trainer

A training and nutrition tracker for ice hockey players, split into three apps that share one login:

| App | Host | What it does |
| :--- | :--- | :--- |
| **Core** (`cmd/core`) | personal-trainer.jonasg.be | Login (OIDC), profile and goals, body measurements, progress photos, Apple Health import, AI coach chat, progress charts |
| **Food** (`cmd/food`) | food.jonasg.be | Food log, saved meals, water, barcode / search / AI photo analysis, monthly overview and PDF report |
| **Coach** (`cmd/coach`) | coach.jonasg.be | Exercise library (1,300+ exercises plus hockey-specific ones), plans, builder, guided sessions, history, gear |

Food and Coach each work on their own; Core pulls a daily summary from both but degrades gracefully if either is down.

## Architecture

- **Backend:** Go 1.22+ `net/http`, GORM on one shared PostgreSQL database. Each service migrates only its own tables (`internal/core`, `internal/food`, `internal/coach`); shared plumbing is in `internal/platform` and `internal/auth`.
- **Auth:** Core is the only OIDC relying party (Authentik). After login it sets an encrypted `pt_session` cookie on `COOKIE_DOMAIN` (`.jonasg.be`). Food and Coach verify that cookie with the same `SESSION_SECRET`. Unauthenticated page loads redirect to Core's `/auth/login?return_to=…` (allowlisted to the three hosts); API calls get a 401 with `login_url`.
- **Cross-app calls:** browsers call the other apps with `credentials: include`; CORS allows only the three app origins. Core's AI chat fetches `/api/summary/today` from Food and Coach server-side (in-cluster URLs).
- **Frontend:** one Vite project (`frontend/`) with three apps in `frontend/apps/{core,food,coach}` and shared code in `frontend/shared` (design tokens, UI kit, API client, i18n EN/NL). Each service serves only its own build.
- **AI:** Gemini (`gemini-2.5-flash`) for food photo/barcode analysis (Food) and the chat coach (Core).

### Exercise dataset

`internal/coach/dataset/exercises.json` is generated from [hasaneyldrm/exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset) (MIT, see `internal/coach/dataset/LICENSE`) by `scripts/import_exercises.py`. Only the text fields are used; the dataset's images and videos are not licensed for reuse, so they are not referenced. Instructions are English only.

## Running locally

Prerequisites: Go 1.22+, Node 20+, PostgreSQL, a Gemini API key and an OIDC client (Authentik or any OIDC provider) whose redirect URL is `http://localhost:5173/auth/callback`.

```bash
docker run --name pt-postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=personal_trainer -p 5432:5432 -d postgres:15
```

Common environment for all three services (keep secrets in your shell's secret store or a local `.env` that is not committed):

```bash
export DB_HOST=localhost DB_USER=postgres DB_PASSWORD=... DB_NAME=personal_trainer
export SESSION_SECRET=...                       # >= 32 random bytes, same for all three
export CORE_URL=http://localhost:5173 FOOD_URL=http://localhost:5174 COACH_URL=http://localhost:5175
export GEMINI_API_KEY=...                       # core and food
```

Start each backend on its own port (the Vite dev servers proxy `/api` and `/auth` to them):

```bash
PORT=8081 OIDC_ISSUER=... OIDC_CLIENT_ID=... OIDC_CLIENT_SECRET=... \
  OIDC_REDIRECT_URL=http://localhost:5173/auth/callback APP_BASE_URL=http://localhost:5173 \
  go run ./cmd/core
PORT=8082 go run ./cmd/food
PORT=8083 go run ./cmd/coach
```

Frontend:

```bash
cd frontend
npm ci
npm run dev:core    # http://localhost:5173
npm run dev:food    # http://localhost:5174
npm run dev:coach   # http://localhost:5175
```

`npm run build` type-checks and builds all three apps into `frontend/dist/{core,food,coach}`.

## Environment variables

| Variable | Services | Description |
| :--- | :--- | :--- |
| `PORT` | all | Listen port (default `8080`) |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | all | PostgreSQL connection |
| `SESSION_SECRET` | all | Key for the shared session cookie. **Must be identical** across services |
| `CORE_URL`, `FOOD_URL`, `COACH_URL` | all | Public base URLs (app switcher, CORS, login redirects) |
| `COOKIE_DOMAIN` | all | Parent domain for the session cookie, e.g. `.jonasg.be`. Empty = host-only (local dev) |
| `STATIC_DIR` | all | Frontend build to serve (default `./static`) |
| `GEMINI_API_KEY` | core, food | Gemini API key |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_REDIRECT_URL`, `APP_BASE_URL` | core | OIDC login |
| `FOOD_INTERNAL_URL`, `COACH_INTERNAL_URL` | core | In-cluster URLs for the chat's daily summary (default: the public URLs) |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_USE_SSL`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | core | Progress-photo storage (feature off when unset) |

Secrets belong in a secrets manager (e.g. HashiCorp Vault) or, for the homelab, Kubernetes Secrets created out of band. `k8s/secret.yaml` is a template with placeholders only.

## Apple Health

Core exposes `POST /api/health/ingest` for the Health Auto Export app. Generate a key under Settings → Apple Health and send it in the `X-API-Key` header. Keys in the URL are not accepted.

## Docker and deployment

One Dockerfile builds any of the three services:

```bash
docker build --build-arg SERVICE=food -t personal-trainer-food .
```

CI (`.github/workflows/docker-publish.yml`) builds all three for amd64 and arm64 and, on pushes to `latest`, publishes `ghcr.io/<owner>/<repo>-core`, `-food` and `-coach`. Pull requests build without pushing.

Kubernetes manifests in `k8s/`: a shared ConfigMap (`config.yaml`), one Deployment + Service per app (`core.yaml`, `food.yaml`, `coach.yaml`), Postgres, and one Ingress for all hosts.
