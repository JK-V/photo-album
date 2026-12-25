# Lumina — Implementation Plan

Each numbered milestone is delivered as its own commit after the build, typecheck, and
relevant tests pass.

## M0 — Design and plan (docs)
- Write `docs/DESIGN.md` and `docs/PLAN.md`.
- Document architecture, data model, storage strategy, smart-shift rules, UI, and security.

## M1 — Monorepo scaffold and base UI shell
- npm workspaces: `apps/api`, `apps/web`.
- Web: React 19 + Vite + TypeScript + Tailwind CSS v4 + shadcn/ui, dark-first theme, Inter.
- Base shell: sidebar navigation, glass top bar, placeholder pages, routing, TanStack Query.
- API: Fastify, env/config loader, health endpoint, Drizzle + Postgres connection,
  migration runner, graceful shutdown.
- Docker Compose for Postgres, `.env.example`, gitignore for env/data.
- Verify: DB up, migrations apply, `GET /api/health` OK, web dev/build succeeds.

## M2 — Storage registry and provider adapters
- Schema: `storage_locations`, `app_settings`; migrations.
- AES-256-GCM credential encryption + tests.
- `LocalStorageAdapter` and `S3StorageAdapter` (put/get stream/delete/exists/test, Range reads).
- Storage routes: list, create, update, delete, test, set primary.
- Seed default local primary location (`Local Vault`, hot) on first run.
- Unit tests for encryption and key generation.

## M3 — Storage management UI
- `/storage` page: overview stat cards, location cards with provider/tier/usage/cost badges,
  capacity bars, primary highlight.
- Add/edit location dialog (local or S3 with endpoint, bucket, region, path-style, credentials,
  tier, cost, capacity) and connection test.
- Set primary, delete, empty state.
- Verify with local locations and screenshot.

## M4 — Smart shift engine
- Schema: `storage_policy`, `shift_runs`, `shift_run_items`.
- Planner implementing eligibility, destination selection, capacity, savings (pure functions
  + Vitest coverage for age, favorites, target/auto, capacity, cost ties).
- Run executor with Postgres queue job: copy → update DB → delete source; per-item results.
- Endpoints: policy get/put, plan preview, run, run list/detail; scheduler for automatic runs.
- Verify with two local tiers: plan preview, execute, asset moves, bytes on disk, derivatives
  stay hot; test all planner cases.

## M5 — Import pipeline and media jobs
- Schema: `assets`, `asset_derivatives`, `jobs`; migrations.
- Upload endpoint: multipart stream, SHA-256 while writing temp file, duplicate detection,
  primary storage write, job enqueue.
- Worker loop with `FOR UPDATE SKIP LOCKED`, retries, crash recovery.
- Image processing: sharp thumbnail 640 WebP, preview 1600 WebP, exifr metadata/GPS, pHash.
- Video processing: ffprobe metadata, ffmpeg poster frame, duration, video preview.
- Derivative and original streaming endpoints (Range support, caching); soft delete,
  restore, permanent delete, empty trash.
- Asset list/detail/patch endpoints with filters (favorite, archived, deleted, media type,
  album, search, date range, sort, cursor/limit).
- Verify: upload JPEG + video via curl, observe derivatives, dedupe skip, Range playback.

## M6 — Gallery UI (Immich-style)
- Global upload via drag-and-drop anywhere and upload dialog with per-file progress/status.
- Timeline page with date-grouped justified grid, lazy thumbnail loading, hover overlays,
  video duration, favorite toggle.
- Favorites, Archive, Trash views with restore/delete actions.
- Selection mode + floating action bar (favorite, archive, trash, download, add to album).
- Full-screen asset viewer: keyboard nav, info panel, camera/EXIF info, storage tier badge,
  original download, video playback, add-to-album, archive/delete/restore.
- Verify: upload real images, browse timeline, search/filter, favorite, trash/restore,
  screenshot review in browser.

## M7 — Albums
- Schema and routes: list, create, detail, rename/description, delete, add/remove assets,
  automatic cover (most recent asset in album).
- UI: albums grid with cover art, create/rename/delete dialogs, album detail page,
  add-photos picker dialog, remove from album.
- Verify via API + browser.

## M8 — Duplicate detection and cleanup
- Exact duplicate grouping by SHA-256 (robust even if dedupe bypassed) and similar grouping
  with BK-tree over pHash.
- Duplicates API + resolve endpoint (keep one, trash others).
- UI: cleanup summary, exact/similar tabs, group cards with keep/trash actions.
- Unit tests for pHash hamming/BK-tree.
- Verify by uploading duplicates and similar images.

## M9 — Smart shift and storage dashboard UI
- Storage page integration: policy editor (enable, age/inactive thresholds, favorites,
  videos, target), dry-run preview dialog with per-asset details and estimated savings,
  run button, run history with progress.
- Tier/cost visualization, capacity bars, storage insights.
- Verify end-to-end in browser with hot/warm/cold local tiers.

## M10 — Polish, docs, verification, release
- Responsive/mobile sidebar, empty/loading skeletons, error states, a11y/keyboard checks,
  theme toggle polish, toasts.
- README with setup, env vars, storage/S3 guide, smart-shift explanation, security notes.
- Final typecheck, build, unit tests, end-to-end smoke test, screenshots.
- Commit each milestone; push all commits to `origin/master`.
