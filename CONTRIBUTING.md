# Contributing

## Setup

Install [Bun](https://bun.com) (version in `.bun-version`), then:

```bash
bun install
bun test                 # engine, placement and web API tests
bun run typecheck
bun run dev:web          # web app: Vite on http://localhost:5173, API on :8080
bun run dev:desktop      # desktop app with hot reload (downloads Electron on first run)
```

Architecture and conventions: [docs/architecture.md](docs/architecture.md).

## Branches

| Branch | Purpose | How it changes |
|---|---|---|
| `dev` (default) | development | pull requests from feature branches (squash merge); small fixes may be pushed directly |
| `main` | released code | only pull requests from `dev` with a merge commit, after all checks pass |

- Work in a branch from `dev`: `feat/<topic>`, `fix/<topic>`, `chore/<topic>`, `docs/<topic>`.
- Open the pull request into `dev`. CI runs type checks, tests, both builds and the Docker build.
- Force-pushes and deletion are blocked on `dev` and `main`; release tags `v*` cannot be moved or deleted.
- Every push to `dev` also builds installers for Linux, Windows and macOS (Actions → CI → Artifacts, kept 7 days)
  for manual testing.

## Changes log

User-visible changes get a line in [CHANGES.md](CHANGES.md) under `## [Unreleased]`, in the matching group:
`Added`, `Changed`, `Fixed`, `Removed`, `Security`. Write for users, not for developers:
"Stamp text can use Greek letters", not "add Greek ranges to build-font.ts". Internal refactoring needs no entry.

## Commits and pull requests

- Commit messages: imperative mood, short subject (`Fix page range parsing for "3-1"`), details in the body.
- One topic per pull request; describe what changes for the user and how it was checked.
- New dependencies: only maintained packages (a release in the last few months), MIT/BSD/Apache/ISC-compatible
  licenses. Add notices to `THIRD_PARTY_NOTICES.md` when a dependency is shipped in the app.

## Code rules

- TypeScript, Bun APIs where possible; no Python.
- Source code is ASCII only: interface texts live in `packages/ui/src/i18n/*.json`, other non-ASCII characters
  are written as `\u` escapes. Comments are short and explain *why*, not *what*.
- Imports inside an app use `@/…`.
- Changes to stamp placement must keep `packages/core/test` green; if a placement intentionally changes,
  update the expectation in `stamp.test.ts` and explain it in the pull request and in `CHANGES.md`.

## Releases

See [RELEASING.md](RELEASING.md).
