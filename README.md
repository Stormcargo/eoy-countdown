# eoy-countdown

Personal end-of-year countdown tracker. Plan lunches and dinners, tick off daily habits, and keep an eye on events until the holiday starts.

- **Phone view:** Day (meals, habits, events; swipe between days), Plan (fill in meals for the days ahead), Events, Manage.
- **Desktop view:** calendar grid of the tracked weeks plus a side panel with Day, Exclude, Habits, Events and Dates tabs.
- **Advent calendar:** 24 doors, one per day, ending on the last tracked day. Door 24 falls on the end date, so with 26 Nov → 19 Dec door 1 is 26 Nov. Open a door on its day or early, and note what was inside. Swipe or use the arrows to reach other days' doors. The doors move with the end date.
- **Exclusions:** switch off a whole day or just its lunch or dinner. Excluded slots drop out of the meal count, and excluded days drop out of habit stats.
- **Variable dates:** the first day, the last day before the holiday and the holiday name can all be changed in the Dates tab. Each one falls back to an env var, then to a built-in default.

The stack is Node 24 + Fastify + built-in `node:sqlite` for the API, and Vite + Preact + TypeScript for the UI. Everything is served from one container.

## Run it locally

Needs Node 24+.

```sh
npm install
```

| Option | Command | URL | Use it for |
| --- | --- | --- | --- |
| Dev (hot reload) | `npm run dev` | <http://localhost:5173> | Working on the code. API on :8080, Vite proxies `/api`. |
| Local production | `npm run local` | <http://localhost:8080> | Builds the UI and serves it the same way the container does. |
| Docker | `npm run docker:up` (`docker compose up --build`) | <http://localhost:8080> | Testing the exact image before pushing. Data goes in the `tracker-data` volume. `npm run docker:down` to stop. |

Local data is stored in `./data/tracker.db` (git-ignored). Delete it to start fresh.

Checks run by CI (run them before pushing):

```sh
npm test          # API tests
npm run typecheck # frontend types
npm run build
```

### Testing on your phone

The dev server and the local production server listen on all interfaces, so on the same Wi-Fi you can open `http://<your-PC-LAN-IP>:5173` (dev) or `:8080`. On WSL2 the Windows host doesn't forward these ports by default. Either turn on mirrored networking (`networkingMode=mirrored` in `%UserProfile%\.wslconfig`), or add a port proxy from an admin PowerShell:

```powershell
netsh interface portproxy add v4tov4 listenport=8080 listenaddress=0.0.0.0 connectport=8080 connectaddress=(wsl hostname -I).Split()[0]
```

You can also allow the port through Windows Firewall. In the phone browser, use *Add to Home Screen* to get an app-like icon.

### Docker on WSL

`docker` needs Docker Desktop's WSL integration (Settings → Resources → WSL integration → enable for this distro).

## Configuration

| Env var | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8080` | HTTP port |
| `DB_PATH` | `./data/tracker.db` (image: `/data/tracker.db`) | SQLite file |
| `TRACK_START` | `2026-11-26` | First tracked day |
| `TRACK_END` | `2026-12-19` | Last tracked day; the holiday starts after this |
| `HOLIDAY_NAME` | `Holiday` | Shown in the countdown |
| `AWAY_START` / `AWAY_END` | `2026-12-03` / `2026-12-06` | Seeds a "Weekend away" event, **first run only** (edit it in the app afterwards) |
| `LOG_LEVEL` | `info` | Fastify log level |

Precedence for the dates and holiday name: **value saved in the app → env var → built-in default**. Each saved value has a *Reset* button in the Dates tab that goes back to the env/default value. Changing the range never deletes data. Meals, notes and ticks outside the range are hidden, not removed.

## Container image

`.github/workflows/docker.yml` runs the tests, type check and build, then builds a `linux/amd64` image and pushes it to GHCR:

| Trigger | Tags |
| --- | --- |
| Push to `main` | `ghcr.io/stormcargo/eoy-countdown:latest`, `:sha-<short>` |
| Tag `v1.2.3` | `:1.2.3`, `:1.2`, `:sha-<short>` |
| Pull request | builds only, nothing pushed |

The first push creates the package as **private**. Make it public, or give the cluster a pull secret: GitHub → your profile → Packages → eoy-countdown → Package settings.

### Notes for deploying

- Mount a PVC at **`/data`**. The DB is `/data/tracker.db` (plus `-wal` and `-shm` files).
- The container runs as uid/gid **1000**. Set `securityContext.fsGroup: 1000` (or make sure the volume is writable by 1000).
- Run **1 replica** with strategy **`Recreate`**, because SQLite on a ReadWriteOnce volume can't be shared by two pods.
- Probes: `GET /healthz` on port 8080.
- There's no built-in auth. Restrict access at the ingress, VPN or network level.
- Set `TZ` if you like. "Today" is always worked out in the browser, so the server time zone doesn't affect it.

## API

All JSON. `GET /api/state` returns everything (settings, meals, exclusions, habits, checks, events, advent).

The schema is versioned with `PRAGMA user_version`. On startup the server runs any pending steps in `server/db.js` (`MIGRATIONS`), so an existing database on the PVC upgrades in place.

| Method & path | Body |
| --- | --- |
| `PUT /api/settings` | `{ startDate?, endDate?, holidayName? }` |
| `DELETE /api/settings/:key` | `key` = `startDate`, `endDate`, `holidayName` or `all`. Resets to env/default |
| `PUT /api/meals/:date/:slot` | `{ plan?, notes? }`. `slot` = `lunch` or `dinner`. Empty both to delete |
| `PUT /api/exclusions` | `{ dates: [...], scope: "day"\|"lunch"\|"dinner", excluded: bool }` |
| `POST /api/habits` · `PATCH /api/habits/:id` · `DELETE /api/habits/:id` | `{ name }` · `{ name?, archived?, sort? }` |
| `PUT /api/habits/:id/checks/:date` | `{ done: bool }` |
| `PUT /api/advent/:door` | `{ opened?, note? }`. `door` is 1–24, and door 24 is the last tracked day. Clearing both removes the entry |
| `POST /api/events` · `PATCH /api/events/:id` · `DELETE /api/events/:id` | `{ title, startDate, endDate?, notes? }` |

## Layout

```text
server/         Fastify app, SQLite schema/seed, config, tests
web/            Vite root: index.html, public/ (icon, manifest), src/ (Preact UI)
Dockerfile      multi-stage, non-root, DB at /data
compose.yaml    local container test
```
