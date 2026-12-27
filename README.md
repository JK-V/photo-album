# Lumina — Self-Hosted Photo Library

Lumina is a self-hosted Google Photos / Immich alternative for people who are tired of paying
for photo storage. It keeps the library metadata in PostgreSQL, stores originals on storage you
choose (local disk or any S3-compatible provider), and keeps small WebP previews on the primary
tier for fast browsing. A smart tier-shifting engine is planned to move cold originals to cheaper
storage later.

> **Current status:** the backend import pipeline and storage management are working. The
> Immich-style gallery UI is the next milestone; until then, upload and browse assets through the
> API commands below. The `/storage` management page is already available in the web app.

## Quick Start

Requirements: Node.js 20+, npm, Docker Desktop (for PostgreSQL and optional S3 mock).

```powershell
npm install
Copy-Item .env.example .env
```

Edit `.env` before continuing:

- Set `DATABASE_URL` (keep it consistent with `POSTGRES_*`).
- Generate `STORAGE_ENCRYPTION_KEY` with:
  `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
- Keep `.env` private; it is gitignored. Never commit real credentials.

Start the database, apply migrations, and run both servers:

```powershell
npm run db:up
npm run db:migrate
npm run dev
```

- Web app: http://localhost:5173
- API health check: http://localhost:4000/api/health
- API runs the media processing worker in the same process, so keep `npm run dev` running while
  uploading.

The default local storage location (`Local Vault`, hot tier) is seeded automatically on first
start under `./data/storage`.

## What You Can Do Today

### 1. Manage storage locations in the web UI

Open http://localhost:5173/storage to:

- Add a local folder or S3-compatible location (tier, cost/GB-month, optional capacity).
- Test connections, edit settings, set the primary location, and delete unused locations.
- See live asset counts, original bytes, preview bytes, and estimated cost.

S3 credentials are encrypted at rest with AES-256-GCM (`STORAGE_ENCRYPTION_KEY`) and are never
returned by the API.

### 2. Upload photos and videos

Supported uploads: images `jpg`, `jpeg`, `png`, `webp`, `avif`, `gif`, `tif`, `tiff`; videos
`mp4`, `m4v`, `mov`, `webm`, `mkv`, `avi`, `mpeg`, `mpg`, `3gp`, `ts`, `m2ts`. Maximum size is
500 MB per file. Upload one file per request.

PowerShell example (use `curl.exe`, not the PowerShell `curl` alias):

```powershell
curl.exe -F "file=@C:\path\to\photo.jpg;type=image/jpeg" http://localhost:4000/api/assets/upload
curl.exe -F "file=@C:\path\to\clip.mp4;type=video/mp4" http://localhost:4000/api/assets/upload
```

- `HTTP 201` means a new asset was stored and queued for processing.
- `HTTP 200` with `"duplicate": true` means the same bytes (SHA-256) already exist. Uploading a
  trashed duplicate restores it (`"restored": true`) instead of storing a second copy.
- The asset starts as `processing`; within a few seconds the worker sets it to `ready` (with
  dimensions, EXIF fields, perceptual hash, and derivatives) or `failed` (with
  `processingError`).

The worker writes:

- Original: `originals/<first-2-sha-chars>/<sha256>.<ext>`
- Thumbnail: `derivatives/<asset-id>/thumbnail.webp` (up to 640 px)
- Preview: `derivatives/<asset-id>/preview.webp` (up to 1600 px)

Derivatives are always written to the currently selected primary storage location.

### 3. Inspect and serve assets

```powershell
# List active, non-archived assets (newest first by default)
Invoke-RestMethod "http://localhost:4000/api/assets?deleted=false&archived=false"

# List supported filters: favorite, archived, deleted, mediaType, search, from, to,
# sort=newest|oldest|largest|smallest|name|name_desc, limit (1-200), cursor
Invoke-RestMethod "http://localhost:4000/api/assets?mediaType=image&search=sunset&limit=24"

# Single asset
Invoke-RestMethod "http://localhost:4000/api/assets/<asset-id>"

# Media endpoints
curl.exe -o thumbnail.webp "http://localhost:4000/api/assets/<asset-id>/thumbnail"
curl.exe -o preview.webp "http://localhost:4000/api/assets/<asset-id>/preview"
curl.exe -o original.jpg "http://localhost:4000/api/assets/<asset-id>/original"
curl.exe -o original.jpg "http://localhost:4000/api/assets/<asset-id>/original?download=true"

# Range requests are supported for originals and derivatives (needed for video seeking)
curl.exe -o part.bin -H "Range: bytes=0-99" "http://localhost:4000/api/assets/<asset-id>/original"
```

List responses include `assets` and `nextCursor` (pass it back as `cursor` for the next page).

### 4. Organize, trash, restore, and delete

```powershell
# Favorite + description
Invoke-RestMethod -Method Patch -Uri "http://localhost:4000/api/assets/<id>" `
  -ContentType "application/json" -Body '{"isFavorite":true,"description":"Golden hour"}'

# Archive / unarchive
Invoke-RestMethod -Method Patch -Uri "http://localhost:4000/api/assets/<id>" `
  -ContentType "application/json" -Body '{"archived":true}'

# Move to Trash (soft delete)
Invoke-RestMethod -Method Delete -Uri "http://localhost:4000/api/assets/<id>"

# Restore from Trash (preserves archived state)
curl.exe -X POST -H "Content-Type: application/json" -d '{}' "http://localhost:4000/api/assets/<id>/restore"

# Permanently delete one trashed asset (also removes original + derivatives)
curl.exe -X DELETE "http://localhost:4000/api/assets/<id>/permanent"

# Permanently delete everything in Trash
curl.exe -X POST -H "Content-Type: application/json" -d '{}' "http://localhost:4000/api/assets/trash/empty"
```

An asset must be in Trash before permanent deletion (`409 NOT_IN_TRASH` otherwise). Processing
assets are skipped until processing finishes.

### 5. Test with S3-compatible storage

The repository includes an S3 mock profile for development:

```powershell
npm run s3:up
```

In `/storage`, add an S3 location with endpoint `http://localhost:9090`, bucket `lumina`, region
`us-east-1`, path-style enabled, and credentials `foo` / `bar`. Set it as primary to send new
uploads and derivatives there. To stop the mock:

```powershell
docker compose --profile s3 stop s3mock
```

Real providers (MinIO, Cloudflare R2, Backblaze B2, AWS S3, Wasabi) use the same form with their
endpoint, region, bucket, and access keys.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start API (with worker) and web dev servers |
| `npm run dev:api` / `npm run dev:web` | Start one server |
| `npm run db:up` / `npm run db:down` | Start/stop the Postgres container |
| `npm run db:migrate` | Apply Drizzle migrations |
| `npm run db:generate` | Generate a migration from schema changes |
| `npm run s3:up` | Start the S3 mock on port 9090 |
| `npm test` | Run API unit tests (Vitest) |
| `npm run typecheck` | Type-check API and web |
| `npm run build` | Production build for API and web |

## Current Milestone Status

- M0–M3: docs, monorepo scaffold, storage registry/adapters, storage management UI — done.
- M4: smart shift engine — planned after the import pipeline.
- M5: import pipeline, media jobs, derivatives, metadata, range streaming, asset APIs — backend
  complete and verified.
- M6: Immich-style gallery UI (timeline, viewer, drag-and-drop upload, selection actions) — next.
- M7–M10: albums, duplicate cleanup, smart shift UI, polish/docs/release — planned. See
  `docs/PLAN.md` and `docs/DESIGN.md`.

## Security Notes

- Version 1 has no built-in user accounts. Do not expose the API directly to the internet; use
  TLS and an authenticating reverse proxy if remote access is needed.
- Root `.env` and `data/` are gitignored. Storage credentials are encrypted in the database.
- Uploads are validated by extension and MIME type before storage; storage keys and filenames
  are generated or sanitized server-side.

## Troubleshooting

- **Asset stays `processing`** — make sure the API process (`npm run dev` or `npm run dev:api`) is
  running; the worker is in-process and recovers orphaned jobs on restart.
- **Asset is `failed`** — read `processingError` from `GET /api/assets/<id>`; re-uploading the
  same file after a transient failure re-queues it.
- **PowerShell POST returns 415** — `Invoke-RestMethod -Method Post` sends a form content type by
  default. Use `curl.exe -X POST` with no body, or send `-ContentType 'application/json' -Body '{}'`.
- **No derivatives after switching primary storage** — derivatives for already-processed assets
  stay on the location where they were created; new processing uses the current primary.
