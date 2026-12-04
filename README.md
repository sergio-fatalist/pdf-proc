# PDF Proc

Free, open-source tool that adds a text stamp (up to four lines, the last one a date) to PDF pages.
It finds free space on every page automatically: empty area first, then crossing thin table rules,
then areas with at most 10% and 20% occupancy. Text, scans, vector drawings, tables and rotated pages are handled.

Runs as a **desktop app** (Windows, macOS, Linux) or as a **self-hosted web app**.
Interface in English, Italian and Russian; stamp text supports Latin, Cyrillic and Greek.

Idea and original implementation: [PDF Stamping](https://github.com/NadiiaSe/pdf-stamping) by Nadiia Semenova.

## Download

Get the latest version from [Releases](../../releases/latest):

| Platform | Desktop app | Web server (single executable) |
|---|---|---|
| Windows | `pdf-proc-<version>-win-x64.exe` (installer) | `pdf-proc-web-<version>-windows-x64.zip` |
| macOS | `pdf-proc-<version>-mac-arm64.dmg` (Apple Silicon), `-mac-x64.dmg` (Intel) | `pdf-proc-web-<version>-darwin-arm64.tar.gz`, `-darwin-x64` |
| Linux | `.deb`, `.rpm` or `.AppImage`, x64 and arm64 ([see below](#linux)) | `pdf-proc-web-<version>-linux-x64.tar.gz`, `-linux-arm64` |

Docker image: `ghcr.io/<owner>/pdf-proc:<version>` (linux/amd64, linux/arm64); see the release notes.

The apps are not code-signed yet:

- **macOS**: drag the app to Applications, then run `xattr -dr com.apple.quarantine "/Applications/PDF Proc.app"`
  once (or System Settings → Privacy & Security → Open Anyway).
- **Windows**: SmartScreen → "More info" → "Run anyway".

### Linux

Pick the package for your distribution; `x86_64`/`amd64` is a regular PC, `arm64`/`aarch64` is ARM
(Raspberry Pi 4/5 with a 64-bit OS, ARM laptops). Check with `uname -m`.

| Distribution | File | Install |
|---|---|---|
| Debian 12+, Ubuntu 22.04+, Linux Mint 21+, Pop!_OS | `.deb` | `sudo apt install ./pdf-proc-<version>-linux-amd64.deb` |
| Fedora, RHEL / Rocky / Alma 9+ | `.rpm` | `sudo dnf install ./pdf-proc-<version>-linux-x86_64.rpm` |
| openSUSE | `.rpm` | `sudo zypper install ./pdf-proc-<version>-linux-x86_64.rpm` |
| Any other, or no admin rights | `.AppImage` | `chmod +x pdf-proc-*.AppImage && ./pdf-proc-*.AppImage` |

- `.deb` and `.rpm` install to `/opt/pdf-proc`, add "PDF Proc" to the applications menu and the `pdf-proc`
  command, and pull in the required libraries. Remove with `sudo apt remove pdf-proc` / `sudo dnf remove pdf-proc`.
  Updates are not automatic: install the new file over the old one.
- `.AppImage` is a single file that runs without installation and does not need `libfuse2`. It does not add a
  menu entry by itself; use your desktop's "add to menu" or a tool such as Gear Lever / AppImageLauncher.
- Ubuntu 24.04 and newer restrict the Chromium sandbox through AppArmor. The `.deb` installs an AppArmor
  profile for the app, so the sandbox stays on. The `.AppImage` cannot do that and starts without the sandbox
  there; the app opens only your local files, but prefer the `.deb` on Ubuntu.
- The app needs a graphical session (X11 or Wayland). In containers or minimal systems it also needs the GTK 3,
  NSS and ALSA libraries that desktop distributions already have.

Checksums are in `SHA256SUMS.txt`; build provenance can be checked with
`gh attestation verify <file> --repo <owner>/pdf-proc`.

## Self-hosting the web app

```bash
docker compose up -d            # http://localhost:8080
# or the single executable:
./pdf-proc-web                  # reads the variables below from the environment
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
Use HTTPS (a reverse proxy) for public deployments; see [SECURITY.md](SECURITY.md).

API: `GET /api/limits`; `POST /api/stamp` (multipart: `file`, `line1`..`line4`, `pages` like `1-3,5`) returns
`multipart/form-data` with `pdf` and `report` (JSON); errors are `{"error": {"code", "params"}}`.

## Documentation

- [CHANGES.md](CHANGES.md) — what changed in each version
- [CONTRIBUTING.md](CONTRIBUTING.md) — setup, branches, pull requests, code rules
- [RELEASING.md](RELEASING.md) — how a release is made, artifacts, repository transfer
- [docs/architecture.md](docs/architecture.md) — structure, engine and placement algorithm
- [SECURITY.md](SECURITY.md) — reporting vulnerabilities, document handling

## License

[MIT](LICENSE). Third-party components and their licenses: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
