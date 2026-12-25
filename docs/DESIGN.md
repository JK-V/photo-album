# Lumina — Design Document

Lumina is a self-hosted, low-cost Google Photos / Immich-style photo library delivered as a
React web application backed by PostgreSQL. It keeps the expensive parts of a photo platform
(originals) on storage you choose, while keeping browsing fast through small derivatives.

## 1. Goals

- **Own your library**: import, browse, organize, search, and clean up photos and videos.
- **Immich-quality UI**: dark-first, fast justified timeline, immersive viewer, command-driven
  selection, polished storage dashboard, built with shadcn/ui.
- **Bring-your-own storage**: local disk or any S3-compatible provider (Cloudflare R2,
  Backblaze B2, AWS S3, MinIO, Wasabi).
- **Smart shift**: automatically move cold originals to cheaper/colder storage tiers while
  keeping thumbnails and previews on the hot primary tier. Always previewable before running.
- **Low operating cost**: PostgreSQL holds only metadata; blobs live in object storage.
  Thumbnails and previews are small WebP derivatives.
- **Personal and private**: credentials are encrypted at rest and never returned by the API.

## 2. Non-goals (v1)

- Multi-user sharing, social feeds, and mobile native apps.
- Server-side machine-learning training. The data model leaves room for embeddings and tags.
- Full non-destructive photo editing.
- Automatic background sync agents for phones/desktops.

## 3. Architecture

```
Browser (React + Vite + shadcn/ui + TanStack Query)
        │  /api  (JSON, multipart upload, media streaming with Range support)
        ▼
Fastify API (TypeScript)
  ├─ REST routes: assets, albums, storage, duplicates, stats
  ├─ Postgres-backed job queue + single in-process worker
  ├─ Image pipeline: sharp (thumbnails/previews), exifr (EXIF)
  ├─ Video pipeline: ffprobe/ffmpeg (metadata + poster frame)
  ├─ Duplicate detection: SHA-256 + 64-bit DCT perceptual hash
  ├─ Smart shift planner/executor
  └─ Storage service
        ├─ LocalStorageAdapter (filesystem)
        └─ S3StorageAdapter (AWS SDK v3, path-style support)
        ▼
PostgreSQL (metadata, storage registry, policy, runs, jobs)
Object storage (originals + derivatives)
```

### Repository layout

```
apps/
  api/   Fastify + Drizzle ORM + sharp/exifr/ffmpeg + storage adapters
  web/   React + Vite + Tailwind CSS v4 + shadcn/ui + TanStack Query
docs/    DESIGN.md, PLAN.md
docker-compose.yml   Postgres (+ optional MinIO profile for S3 testing)
```

## 4. Data model

- `storage_locations` — user-configured backends: provider (`local` | `s3`), tier
  (`hot` | `warm` | `cold` | `archive`), primary flag, non-secret `config` JSONB,
  AES-256-GCM encrypted credentials, estimated `cost_per_gb_month`, optional capacity.
- `assets` — one row per unique original: SHA-256 (unique), filename, MIME type, media type,
  dimensions, duration, EXIF fields, status, current storage location + key, perceptual hash,
  favorite/archive/trash timestamps, last-access timestamp, description.
- `asset_derivatives` — `thumbnail` and `preview` WebP files stored on the primary hot tier;
  each row records its own location/key.
- `albums` + `album_assets` — manual collections.
- `storage_policy` — singleton smart-shift policy.
- `shift_runs` + `shift_run_items` — previewable/auditable shift jobs.
- `jobs` — durable Postgres queue (`FOR UPDATE SKIP LOCKED`), used for media processing and
  smart-shift runs.

### Storage keys

- Originals: `originals/<sha[0:2]>/<sha>.<ext>`
- Derivatives: `derivatives/<assetId>/thumbnail.webp`, `derivatives/<assetId>/preview.webp`

Original bytes are stored once per library. Uploading an existing SHA-256 returns the existing
asset (and restores it if it was in Trash) instead of writing duplicate bytes.

## 5. Storage strategy and smart shift

Each storage location has a tier rank: `hot (0) < warm (1) < cold (2) < archive (3)`.
Cost is an estimated monthly $/GB configured per location.

Smart shift selects eligible assets and moves their **originals** to a lower tier:

1. Candidate: `status = ready`, not deleted, present on a location with at least one
   colder-available destination (explicit target or auto).
2. Age: asset has been in the library at least `min_age_days`.
3. Inactivity: `max(last_accessed_at, created_at)` is older than `inactive_days`.
4. Favorites are protected when `protect_favorites` is enabled.
5. Videos are excluded when `move_videos` is disabled.
6. Destination:
   - explicit `target_location_id` when configured (must be a lower tier), otherwise
   - auto: the lowest estimated-cost lower-tier location with remaining capacity
     (evaluated cumulatively during planning), preferring the coldest tier on ties.
7. Savings estimate: `bytes / 1e9 * (source $/GB-month − destination $/GB-month)`.

Execution per asset is copy → update asset location in Postgres → delete source object.
Derivatives remain on the hot primary tier so the gallery stays fast and cheap to browse.
A run is first computed as a plan (`POST /api/storage/shift/plan`) and can be executed
(`POST /api/storage/shift/run`) with progress and per-item results. A lightweight scheduler
runs automatic shifts at most once per configured interval when the policy is enabled.

**Why this saves money:** originals are 95%+ of bytes. Moving them to a cheaper tier (or local
disk) while keeping 5–100 KB WebP previews hot avoids paying hot-tier prices and egress for
browsing. Because storage is pluggable, a user can start local-only and add cloud tiers later
without changing the library.

## 6. Import pipeline

1. Browser streams files to `POST /api/assets/upload` (multipart, up to 500 MB per file).
2. API streams to a temp file while computing SHA-256; existing hash → skip/restore.
3. Unique originals are written to the primary storage location, asset row created as
   `processing`, and a `process_asset` job is enqueued.
4. Worker:
   - probes image via sharp / video via ffprobe,
   - reads EXIF (captured date, camera, lens, exposure, GPS),
   - writes 640 px thumbnail and 1600 px preview WebP to the primary storage,
   - computes a 64-bit perceptual hash,
   - marks asset `ready` (or `failed` with an error message).
5. UI polls upload completion and invalidates library queries.

## 7. Duplicate detection

- **Exact duplicates** are prevented at upload. For legacy/imported overlaps, the duplicates
  view groups by SHA-256.
- **Similar photos** are grouped with a 64-bit perceptual hash (DCT-based pHash) using a
  Hamming-distance BK-tree (threshold 8). Exact duplicates are excluded from similar groups.
- Resolution keeps one asset and moves the others to Trash (restorable), never hard-deletes
  immediately.

## 8. UI design (shadcn/ui, Immich-inspired)

- **Theme**: dark-first slate/ink surfaces, soft borders, blue-violet primary accent, rounded
  2xl cards, subtle glows and glass top bar. Light theme available via CSS variables.
- **Fonts**: Inter Variable self-hosted via `@fontsource-variable/inter`.
- **Shell**: fixed left sidebar (brand, library navigation, mini storage meter, theme toggle)
  and glass top bar (page title/count, global search, upload, select). Mobile uses a sheet
  sidebar.
- **Timeline**: date-grouped justified rows rendered with a lightweight flex algorithm
  (`flex-grow = aspect ratio`), hover overlays for favorite/select, video duration badges,
  fixed-size image requests for fast scrolling.
- **Viewer**: full-screen overlay, keyboard navigation, metadata info panel, favorite/archive/
  download/delete, original video playback (HTTP Range).
- **Selection**: floating action bar for favorite, add-to-album, archive, trash, download.
- **Upload**: drag-anywhere overlay + progress dialog with per-file status and duplicate count.
- **Storage**: stat cards, per-location usage bars, add/edit/test/primary actions, smart-shift
  policy editor, dry-run preview dialog, run history and cost/tier visualization.
- **Components**: shadcn/ui components generated from the free shadcn/ui registry
  (button, card, dialog, sheet, dropdown-menu, select, input, label, switch, badge, tabs,
  progress, tooltip, skeleton, alert-dialog, sonner, separator, scroll-area, textarea, checkbox).

## 9. Security and operations

- Secrets never committed. `.env` is gitignored; `.env.example` documents variables.
- S3 credentials encrypted with AES-256-GCM using `STORAGE_ENCRYPTION_KEY` before storage;
  API responses expose only `hasCredentials`.
- No credentials or access keys are logged.
- File type is validated by MIME + extension allowlist; storage paths are generated server-side
  (never derived from user paths).
- Database credentials come from environment variables.
- For internet exposure, deploy behind TLS and an authenticating reverse proxy (v1 has no
  built-in user accounts).
- Limits: request body 500 MB per file, allowed image/video MIME types only.

## 10. Cost expectations

At 500 GB, object storage list prices (Dec 2026): Backblaze B2 ≈ $3.48/month, Cloudflare R2
≈ $9.25/month at the 2027 rate with free egress, S3 Glacier Instant Retrieval ≈ $2/month
(+ retrieval), S3 Deep Archive ≈ $0.50/month. Because Lumina keeps only metadata and small
derivatives in hot storage by default, cloud spend is dominated by the originals location the
user deliberately chooses.
