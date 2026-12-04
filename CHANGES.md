# Changes

All notable changes to PDF Proc. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
versions follow [Semantic Versioning](https://semver.org/). Every pull request into `dev` that changes
behaviour adds a line under **Unreleased**; at release time that section becomes the version section
(see [RELEASING.md](RELEASING.md)).

## [Unreleased]

## [0.1.2] - 2026-12-04

First release of PDF Proc, a TypeScript re-implementation of
[PDF Stamping](https://github.com/NadiiaSe/pdf-stamping) by Nadiia Semenova.

### Added

- Desktop app for Windows (x64 installer), macOS (Apple Silicon and Intel `.dmg`) and Linux (`.AppImage`, `.deb`,
  `.rpm` for x64 and arm64). Documents are processed locally, nothing leaves the computer.
- Self-hosted web app: standalone server executables for Windows, macOS and Linux, and a Docker image
  `ghcr.io/<owner>/pdf-proc` for linux/amd64 and linux/arm64.
- Automatic stamp placement on free page space: empty area first, then crossing thin table rules, then areas
  with at most 10% and 20% occupancy. Handles text, scans, vector drawings, tables and rotated pages.
- Stamp of up to four lines with an editable date in four formats; page selection like `1-3, 5, 8-12`.
- Side-by-side preview of the original and stamped pages, per-page report, download of the result.
- Interface in English, Italian and Russian; stamp settings are remembered locally.
- Web server limits (upload size, pages, timeout, concurrency, per-IP rate limit) configurable via environment.

### Changed (compared with PDF Stamping)

- No Python: TypeScript on Bun, PDF engine PDFium (WebAssembly).
- License: MIT.

### Fixed (compared with PDF Stamping)

- Cyrillic and Greek stamp text is printed (the original printed dots instead of non-Latin letters).
- On rotated pages the text-overlap check now uses the same coordinates as the placement search.
- Interface strings that were English-only are translated; "Clear settings" keeps the chosen language.

## [0.1.1] - 2026-12-04

Not published: packing the web server archives failed in the release build. Docker image
`ghcr.io/<owner>/pdf-proc:0.1.1` exists and has the same contents as 0.1.2.

## [0.1.0] - 2026-12-04

Not published: packing the web server archives failed in the release build. Docker image
`ghcr.io/<owner>/pdf-proc:0.1.0` exists and has the same contents as 0.1.2.
