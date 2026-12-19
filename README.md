# Personal Coach

A training and nutrition tracker for runners and cyclists, split into three apps that share one login:

| App | Host | What it does |
| :--- | :--- | :--- |
| **Core** (`cmd/core`) | personal-trainer.jonasg.be | Login (OIDC), profile and goals, body measurements, progress photos, Apple Health import, AI coach chat, progress charts |
| **Food** (`cmd/food`) | food.jonasg.be | Food log, saved meals, water, barcode / search / AI photo analysis, monthly overview and PDF report |
| **Coach** (`cmd/coach`) | coach.jonasg.be | Exercise library (1,300+ exercises plus running/cycling-specific ones), plans, builder, guided sessions, history, gear |

Food and Coach each work on their own; Core pulls a daily summary from both but degrades gracefully if either is down.

## Architecture

- **Backend:** Go 1.22+ `net/http`, GORM on one shared PostgreSQL database. Each service migrates only its own tables (`internal/core`, `internal/food`, `internal/coach`); shared plumbing is in `internal/platform` and `internal/auth`.
- **Auth:** Core is the only OIDC relying party (Authentik); Food and Coach trust the shared session cookie Core sets. See [Authentication](#authentication-authentik).
- **Cross-app calls:** browsers call the other apps with `credentials: include`; CORS allows only the three app origins. Core's AI chat fetches `/api/summary/today` from Food and Coach server-side (in-cluster URLs).
- **Frontend:** one Vite project (`frontend/`) with three apps in `frontend/apps/{core,food,coach}` and shared code in `frontend/shared` (design tokens, UI kit, API client, i18n EN/NL). Each service serves only its own build.
- **AI:** any OpenAI-compatible chat completions API (e.g. a LiteLLM gateway in front of local Ollama models; `internal/llm`) for food photo/barcode analysis (Food) and the chat coach (Core). The model must accept images.

### Exercise dataset

`internal/coach/dataset/exercises.json` is generated from [hasaneyldrm/exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset) (MIT, see `internal/coach/dataset/LICENSE`) by `scripts/import_exercises.py`. Only the text fields are used; the dataset's images and videos are not licensed for reuse, so they are not referenced. Instructions are English only.

## Authentication (Authentik)

Only Core talks to Authentik. Food and Coach never do: they trust a shared, encrypted session cookie that Core sets after login. The code is in `internal/auth` (`handlers.go` for the OIDC flow, `auth.go` for the session and middleware).

### Login flow

1. A request without a session reaches any app. The shared `RequireAuth` middleware answers API calls (`/api/...` and non-GET requests) with a `401` JSON body containing `login_url`, and redirects page loads to `https://personal-trainer.jonasg.be/auth/login?return_to=<original URL>`.
2. Core's `/auth/login` starts an Authorization Code flow with PKCE (S256), `state` and `nonce`. Each is kept in a short-lived (10 min), host-only, HttpOnly, Secure cookie. `return_to` is stored the same way, but only if it points at one of the three app hosts, so the login endpoint can't be used as an open redirect. Scopes: `openid profile email`.
3. Authentik redirects to Core's `/auth/callback`. Core checks `state`, exchanges the code with the PKCE verifier, verifies the ID token (signature, issuer, audience) and `nonce`, takes `preferred_username` (falling back to `email`) and `name`, and creates the local user on first login.
4. Core sets `pt_session`: encrypted and signed with gorilla/securecookie (keys derived from `SESSION_SECRET`), HttpOnly, Secure, SameSite=Lax, valid for 7 days, on `COOKIE_DOMAIN` (`.jonasg.be`). It holds user ID, username, name, email and expiry. Core then redirects to `return_to`, or `/`.
5. Because the cookie is on `.jonasg.be`, Food and Coach receive it too. They decrypt it with the same `SESSION_SECRET` and scope every query to that user ID. They hold no Authentik credentials and do no OIDC discovery.

**Logout:** "Sign Out" in every app goes to Core's `/auth/logout`, which clears the cookie and does RP-initiated logout at `<OIDC_ISSUER>/end-session/?post_logout_redirect_uri=<APP_BASE_URL>`.

### Authentik configuration

- One OAuth2/OIDC provider and application (issuer `https://authentik.jonasg.be/application/o/personal-trainer/`). Food and Coach need nothing in Authentik.
- Redirect URI: `https://personal-trainer.jonasg.be/auth/callback` (= `OIDC_REDIRECT_URL`).
- Allow the post-logout redirect to `https://personal-trainer.jonasg.be` if the provider restricts it.
- Only Core gets `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET` (from the `app-secrets` Secret). All three services must share the same `SESSION_SECRET`.

### Things to know

- Moving from the monolith changes the cookie format and domain, so everyone is logged out once at cutover.
- There are no refresh tokens or back-channel logout. Disabling a user in Authentik doesn't end an existing session; it stays valid until it expires (up to 7 days) or the user signs out.
- Rotating `SESSION_SECRET` logs everyone out of all three apps at once. It is also the emergency kill switch.
- If Core is down, Food and Coach keep working for anyone who already has a session, but nobody new can log in.
- `internal/auth/auth_test.go` covers the `return_to` allowlist, session round-trip and expiry, and the 401/redirect behaviour. The Authentik handshake itself is not covered by automated tests.

## Running locally

Prerequisites: Go 1.22+, Node 20+, PostgreSQL, an OpenAI-compatible LLM endpoint with a vision model (e.g. Ollama's `/v1`) and an OIDC client (Authentik or any OIDC provider) whose redirect URL is `http://localhost:5173/auth/callback`.

```bash
docker run --name pt-postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=personal_trainer -p 5432:5432 -d postgres:15
```

Common environment for all three services (keep secrets in your shell's secret store or a local `.env` that is not committed):

```bash
export DB_HOST=localhost DB_USER=postgres DB_PASSWORD=... DB_NAME=personal_trainer
export SESSION_SECRET=...                       # >= 32 random bytes, same for all three
export CORE_URL=http://localhost:5173 FOOD_URL=http://localhost:5174 COACH_URL=http://localhost:5175
export LLM_BASE_URL=http://localhost:11434/v1 LLM_MODEL=qwen4   # core and food; LLM_API_KEY=... for a gateway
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

## Food data

Food lookups never depend on one external service:

- **Barcodes** (`GET /api/nutrition/barcode?barcode=&lang=nl|en`): the `barcode_products` table first, else the Open Food Facts v2 API (5 s timeout). Every Open Food Facts hit is cached (`source = off`) and refreshed after 30 days; if a refresh fails the cached row is served. Products a user logged with a portion weight are stored per 100 g as `source = user` and are never overwritten by Open Food Facts.
- **Text search** (`GET /api/nutrition/search?q=&lang=nl|en`): the user's own earlier foods, then NEVO, then Open Food Facts (Search-a-licious, falling back to the classic search; 4 s timeout) only when there are fewer than 8 local results. Matching uses `pg_trgm` when the database allows `CREATE EXTENSION pg_trgm`, otherwise plain `LIKE`.
- **Labels** (`POST /api/nutrition/analyze?mode=label`): the vision model transcribes the printed per-100 g/ml values; nothing is estimated, unreadable values are reported in `missing`.

Outbound requests to Open Food Facts send only the barcode or search words, with a generic `User-Agent: PersonalTrainer/1.0 (self-hosted)`.

### NEVO (generic foods)

NEVO is the Dutch food composition table from RIVM. Its licence is free but the file is not redistributed here: download the CSV from [nevo-online.rivm.nl](https://nevo-online.rivm.nl) yourself. The app must cite the source as **"NEVO online version 2025/9.0, RIVM, Bilthoven"** and may not charge users for the data.

The importer finds columns by header (`NEVO-code`, `Voedingsmiddelnaam/Dutch food name`, `Engelse naam/Food name`, food group, and the component codes `ENERCC`, `ENERCJ`, `PROT`, `CHO`, `FAT`, `FIBT`, `SUGAR`, `NA`), accepts `|`, `;`, `,` or tab as delimiter, decimal commas, blank values and UTF-8 or Windows-1252. The import replaces the whole `nevo_foods` table and is idempotent.

```bash
# local, one-off
go run ./cmd/food -import-nevo ~/Downloads/NEVO2025_v9.0.csv
# or set NEVO_CSV=/path/to/file.csv and the food service imports it on start when it changed

# Kubernetes: the data lives in Postgres, so the file only needs to exist during the import
POD=$(kubectl -n personal-trainer get pod -l app=personal-trainer-food -o name | head -1)
kubectl -n personal-trainer cp NEVO2025_v9.0.csv ${POD#pod/}:/tmp/nevo.csv
kubectl -n personal-trainer exec $POD -- ./server -import-nevo /tmp/nevo.csv
```

## Environment variables

| Variable | Services | Description |
| :--- | :--- | :--- |
| `PORT` | all | Listen port (default `8080`) |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | all | PostgreSQL connection |
| `SESSION_SECRET` | all | Key for the shared session cookie. **Must be identical** across services |
| `CORE_URL`, `FOOD_URL`, `COACH_URL` | all | Public base URLs (app switcher, CORS, login redirects) |
| `COOKIE_DOMAIN` | all | Parent domain for the session cookie, e.g. `.jonasg.be`. Empty = host-only (local dev) |
| `STATIC_DIR` | all | Frontend build to serve (default `./static`) |
| `LLM_BASE_URL` | core, food, coach | OpenAI-compatible API base incl. `/v1`, e.g. `http://litellm:4000/v1`. AI features are off when unset |
| `LLM_API_KEY` | core, food, coach | Bearer token for the gateway (optional) |
| `LLM_MODEL` | core, food, coach | Model name (default `qwen4`); must support images for photo analysis |
| `LLM_TIMEOUT` | core, food, coach | Request timeout (default `180s`; event-plan generation always allows 6 minutes) |
| `LLM_PLAN_REASONING` | coach | Reasoning effort for event plans (default `none`: thinking off, ~45 s instead of 4+ minutes with qwen4; set `low`/`medium`/`high` or empty for the model default) |
| `NEVO_CSV` | food | Optional path to the NEVO-online CSV. Imported in the background on start when the file changed since the last import (see [Food data](#food-data)) |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_REDIRECT_URL`, `APP_BASE_URL` | core | OIDC login |
| `FOOD_INTERNAL_URL`, `COACH_INTERNAL_URL` | core | In-cluster URLs for the chat's daily summary (default: the public URLs) |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_USE_SSL`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | core | Progress-photo storage (feature off when unset) |

Secrets belong in a secrets manager (e.g. HashiCorp Vault) or, for the homelab, Kubernetes Secrets created out of band. `k8s/secret.yaml` is a template with placeholders only.

## Apple Health

Core exposes `POST /api/health/ingest` for the Health Auto Export app. Generate a key under Settings → Apple Health and send it in the `X-API-Key` header. Keys in the URL are not accepted.

## Event plans (AI)

On the Schedule page, *Plan for an event* asks for the event (name, date, running, cycling or run + bike, distance, goal), the current training and the available days, and lets the AI (`LLM_*`, same gateway as the other AI features) write a periodised plan up to the event (at most the last 20 weeks). The server turns the AI's weekdays into dates, drops sessions on unavailable days, before the start or on/after the event day, validates each session like a manual one, and always adds the event itself as a `race` session on the event date. A run + bike event (`multisport`, e.g. a duathlon; put the legs in the goal) gets both sports every week, sessions sized to the legs, and brick workouts as one `multisport` session (ride straight into a run). The plan is a preview until saved; saved sessions are normal planned sessions linked to the event (`event_id`). Deleting an event removes its sessions that are not done yet and keeps completed ones.

Plans start from the recorded training: coach reads core's Apple Health workouts (`health_activities`, read-only) and gives the AI the last 8 weeks and 6 months per sport, a computed week-1 volume (recent volume + 30 %, at least 3.5 km per run / 20 km per ride, at most the best week of 6 months) and estimated running pace zones. The zones come from the fastest outdoor run of 4.5-15 km in the last 120 days, used as 5-10 km race pace (easy 1.18-1.30x, steady 1.09-1.15x, tempo 1.03-1.07x, intervals 0.96-1.00x); training runs are rarely all-out, so they err on the slow side.

API: `GET /api/events`, `POST /api/events/preview` (generate, nothing stored), `POST /api/events` (event + sessions), `DELETE /api/events/{id}`. `GET /api/activities?days=` lists the Apple Health workouts (History page), `GET /api/training-summary` the summary and pace zones.

## MCP server

The coach service also speaks the Model Context Protocol ("Streamable HTTP", stateless JSON) so the Hermes agent can read the training data through the LiteLLM MCP gateway. It is for internal use only and must not be exposed publicly.

- **Endpoint:** `POST /mcp` on coach (bearer auth; the endpoint returns 404 when `MCP_TOKEN` is empty, i.e. MCP is disabled).
- **Environment:** `MCP_TOKEN` (bearer token required; MCP off when empty) and `MCP_USERNAME` (optional; which user row to act as, required when more than one user exists).
- **Tools:**
  - `get_daily_brief` — daily overview for one date: profile, goals, food eaten, planned training, completed activities, and a calorie budget suggestion.
  - `get_planned_sessions` — planned training sessions in a date range (default: given start date or today, to +6 days) with an estimated calorie cost each.
  - `add_planned_session` — add a planned session (running, cycling, strength, mobility or rest) for a date.
  - `complete_planned_session` — mark a planned session as completed or not.
  - `generate_event_plan` — let the AI write a multi-week running or cycling plan towards an event (name, date, sport, distance, goal, current volume, sessions per week, available days). Returns a compact week-by-week proposal; `save: true` stores the event and its sessions. Takes about a minute.

  `get_daily_brief` also lists upcoming events with days to go and plan progress, and the estimated running pace zones.

## Docker and deployment

One Dockerfile builds any of the three services:

```bash
docker build --build-arg SERVICE=food -t personal-trainer-food .
```

CI (`.github/workflows/docker-publish.yml`) builds all three for amd64 and arm64 and, on pushes to `latest`, publishes `ghcr.io/<owner>/<repo>-core`, `-food` and `-coach`. Pull requests build without pushing.

Kubernetes manifests in `k8s/`: a shared ConfigMap (`config.yaml`), one Deployment + Service per app (`core.yaml`, `food.yaml`, `coach.yaml`), Postgres, and one Ingress for all hosts.
