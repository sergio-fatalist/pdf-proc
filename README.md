# PDF Proc

Free, open-source tool that adds a text stamp (up to four lines, the last one a date) to PDF pages.
It finds free space on every page automatically: empty area first, then crossing thin table rules,
then areas with at most 10% and 20% occupancy. Text, scans, vector drawings, tables and rotated pages are handled.

Runs as a **desktop app** (Windows, macOS, Linux) or as a **self-hosted web app**.
Interface in English, Italian and Russian; stamp text supports Latin, Cyrillic and Greek.

Based on [PDF Stamping](https://github.com/NadiiaSe/pdf-stamping) by Nadiia Semenova:
the placement algorithm is a faithful TypeScript port, verified against the original on the test set.

## Download

[Releases](https://github.com/sergio-fatalist/pdf-proc/releases) contain:

| Platform | Desktop app | Web server (standalone executable) |
|---|---|---|
| Windows | `pdf-proc-<v>-win-x64.exe` (installer) | `pdf-proc-web-<v>-windows-x64.zip` |
| macOS | `pdf-proc-<v>-mac-arm64.dmg`, `-x64.dmg` | `pdf-proc-web-<v>-darwin-arm64.tar.gz`, `-x64` |
| Linux | `.AppImage`, `.deb` (x64, arm64) | `pdf-proc-web-<v>-linux-x64.tar.gz`, `-arm64` |

Docker image: `ghcr.io/sergio-fatalist/pdf-proc:<version>` (linux/amd64, linux/arm64).

Desktop builds are not code-signed yet. macOS: after copying the app to Applications run
`xattr -dr com.apple.quarantine "/Applications/PDF Proc.app"`. Windows SmartScreen: "More info" → "Run anyway".

## Self-hosting the web app

```bash
docker compose up -d            # http://localhost:8080
# or without Docker:
./pdf-proc-web                  # PORT, HOST and the variables below are read from the environment
```

| Variable | Default | Meaning |
|---|---|---|
| `PORT` / `HOST` | `8080` / `0.0.0.0` | Listen address |
| `PDF_MAX_UPLOAD_MB` | `50` | Upload size limit |
| `PDF_MAX_PAGES` | `200` | Page limit |
| `PDF_TASK_TIMEOUT` | `60` | Seconds per job; the worker is killed after that |
| `PDF_MAX_CONCURRENT` | `2` | Parallel jobs; extra requests get HTTP 503 |
| `PDF_RATE_LIMIT_REQUESTS` / `PDF_RATE_LIMIT_WINDOW_SECONDS` | `30` / `60` | Per-IP limit for `/api/*` |
| `TRUST_PROXY` | `0` | `1` behind a reverse proxy that overwrites `X-Forwarded-For` |

Documents are processed in memory in an isolated worker and are never stored or logged.
Use HTTPS (a reverse proxy) for public deployments.

API: `GET /api/limits`, `POST /api/stamp` (multipart: `file`, `line1`..`line4`, `pages` like `1-3,5`)
returns `multipart/form-data` with `pdf` and `report` (JSON); errors are `{"error": {"code", "params"}}`.

## Development

Requires [Bun](https://bun.com) (version in `.bun-version`).

```bash
bun install
bun test                 # core (incl. parity with the Python original) and API tests
bun run typecheck
bun run dev:web          # Vite on :5173 + API on :8080
bun run dev:desktop      # Electron with hot reload
bun run compile:web      # apps/web/release/pdf-proc-web for this machine
bun run dist:desktop     # installers for this OS in apps/desktop/release
```

Layout:

- `packages/core` — stamping engine on [MuPDF.js](https://mupdf.readthedocs.io/) (WASM): placement, stamp, validation.
- `packages/ui` — shared interface (TypeScript, pdf.js preview, translations in `src/i18n`).
- `apps/web` — Bun server (`server/`) + Vite client; `scripts/compile.ts` builds standalone executables.
- `apps/desktop` — Electron (electron-vite, electron-builder); stamping runs in a utility process.

## Branches and releases

- `dev` — development; pull requests go here. `main` — release branch, updated by pull requests from `dev`.
- CI (`.github/workflows/ci.yml`) runs on pushes and pull requests to both; pull requests into `main`
  additionally package the desktop app on Linux, Windows and macOS.
- A release is built only from a tag `vX.Y.Z` (or `vX.Y.Z-rc.N`, published as a pre-release) that points at a commit on `main`:

  ```bash
  git checkout main && git pull
  git tag v0.2.0 && git push origin v0.2.0
  ```

  `.github/workflows/release.yml` checks the tag, runs the tests, builds all desktop installers, standalone
  web servers and the Docker image, and publishes a GitHub release with `SHA256SUMS.txt`.
  The version comes from the tag; `package.json` versions are not used for releases.

## License

AGPL-3.0-or-later, see [LICENSE](LICENSE).
Copyright (C) 2026 Nadiia Semenova (original PDF Stamping) and pdf-proc contributors.
If you run a modified version as a network service, you must offer its source code to its users.
