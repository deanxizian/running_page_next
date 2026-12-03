# Running Page Next

A public Strava running dashboard built with Vite, React, and MapCN.

## Local Development

Requires Node 24 and pnpm 8.9.0.

```bash
pnpm install
pnpm dev
```

Local URL: http://127.0.0.1:5173/

Full checks also require the Python dependencies and Playwright:

```bash
pip install -r requirements.txt
pnpm test:e2e:install
```

## Commands

```bash
pnpm check              # Frontend checks, tests, and build
pnpm check:ci           # Full CI checks
pnpm test               # Frontend unit tests
pnpm test:e2e           # Playwright tests
pnpm python:check       # Python formatting and linting
pnpm python:test        # Python tests
pnpm data:sync:strava   # Sync Strava data
pnpm data:validate      # Validate activity data
```

## Structure

```text
src/app        Routes and layout
src/entities   Activity domain logic
src/features   Home, heatmap, and event pages
src/shared     Shared UI, maps, config, and hooks
src/static     Geographic assets
run_page       Strava sync and data validation
```

## Data

```text
Strava API → private sync database → validated public snapshot → GitHub Pages
```

Each sync checks the complete Strava activity listing. A run enters the snapshot only when its visibility is explicitly `everyone` and its private flag allows publication. Removing a run, restricting it or changing its sport removes it from the next successful publication. A sharply smaller listing is fetched a second time before replacement.

The site loads `data/activities.json` at runtime. Race routes and yearly route files are fetched separately. The status records the last successful upstream check and the most recent change to the public snapshot. Race PBs use elapsed time. Relative times use the UTC instant and calendar dates use the activity's local time.

For local data, supply the three Strava client credentials through the environment and run `pnpm data:sync:strava`. Subsequent syncs read the latest token from the owner-only `.local/strava-refresh-token` file. The database and `public/data/` are ignored by Git. Browser tests supply synthetic activities.

## Configuration

Repository Secrets:

```text
STRAVA_CLIENT_ID
STRAVA_CLIENT_SECRET
STRAVA_CLIENT_REFRESH_TOKEN
STRAVA_TOKEN_ROTATION_PAT
```

Optional Repository Variables:

```text
NOMINATIM_USER_AGENT       optional application contact for reverse geocoding
IGNORE_START_END_RANGE     defaults to 10 metres
```

Maps use the token-free MapCN stack with MapLibre GL and the CARTO dark-matter basemap.

## Deployment

- GitHub Pages publishes the app and the current validated snapshot from `.github/workflows/run_data_sync.yml`. The workflow runs on pushes to main, manually, and at 00:17 and 12:17 Asia/Shanghai. GitHub can delay scheduled starts.
- Vercel builds the app shell and proxies `/data/` to the current Pages snapshot. Activity data stays out of the source history and Vercel build artifacts.
- Actions keeps an encrypted cache of coarse locations and race-weather inputs for the next sync. After publication it deletes superseded caches and Pages artifacts. Local route exports trim both ends by the configured distance.
