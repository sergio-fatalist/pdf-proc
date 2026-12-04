# Releasing

A release is a git tag `vX.Y.Z` on a commit of `main`. Pushing the tag starts
[`.github/workflows/release.yml`](.github/workflows/release.yml), which builds and publishes everything.
Nothing has to be built locally.

## Versions

[Semantic Versioning](https://semver.org/): `MAJOR.MINOR.PATCH`.

- **PATCH** (`0.1.1`): bug fixes only.
- **MINOR** (`0.2.0`): new features, nothing removed or changed incompatibly.
- **MAJOR** (`1.0.0`): incompatible changes (removed features, changed web API or settings).
- **Release candidate** `vX.Y.Z-rc.N`: same pipeline, published as a GitHub pre-release; the Docker image
  gets only the exact version tag, not `latest`.

The version lives only in the tag and in `CHANGES.md`; `package.json` versions are not bumped.

## Steps

1. **On `dev`**: in [`CHANGES.md`](CHANGES.md) rename `## [Unreleased]` to `## [X.Y.Z] - YYYY-MM-DD`,
   add a new empty `## [Unreleased]` above it, commit (`Release X.Y.Z`) and push.
   Wait for CI on `dev` to pass; it also builds test installers (Actions → CI run → Artifacts).
2. **Pull request `dev` → `main`** titled `Release X.Y.Z`. Required checks: `check` and the three
   `desktop-package` jobs; they come from the CI run of the push to `dev` (same commit), so the pull request
   starts no extra run. Merge with a **merge commit** (squash would make `dev` and `main` diverge).
3. **Tag the merge commit on `main`**:

   ```bash
   git fetch origin
   git tag -a vX.Y.Z origin/main -m "PDF Proc X.Y.Z"
   git push origin vX.Y.Z
   ```

4. **Watch** Actions → Release (about 15 minutes). The workflow:
   - refuses tags that are not on `main` or are not `vX.Y.Z[-pre]`;
   - refuses the release if `CHANGES.md` has no `## [X.Y.Z]` section;
   - runs type checks and tests;
   - builds desktop installers on Linux, Windows and macOS, standalone web servers for five platforms,
     and the multi-arch Docker image;
   - publishes the GitHub release with the `CHANGES.md` section as notes, `SHA256SUMS.txt`, and build
     provenance attestations (`gh attestation verify <file> --repo <owner>/pdf-proc`).
5. **Check** the release page and try one installer.

Release tags are protected: they cannot be moved or deleted. If a release is broken, fix it on `dev` and
release the next PATCH version.

## Release artifacts

| File | What |
|---|---|
| `pdf-proc-X.Y.Z-win-x64.exe` | Windows installer |
| `pdf-proc-X.Y.Z-mac-arm64.dmg`, `-mac-x64.dmg` | macOS, Apple Silicon / Intel |
| `pdf-proc-X.Y.Z-linux-x86_64.AppImage`, `-linux-arm64.AppImage` | Linux, any distribution, no installation |
| `pdf-proc-X.Y.Z-linux-amd64.deb`, `-linux-arm64.deb` | Debian, Ubuntu, Linux Mint |
| `pdf-proc-X.Y.Z-linux-x86_64.rpm`, `-linux-aarch64.rpm` | Fedora, RHEL and clones, openSUSE |
| `pdf-proc-web-X.Y.Z-<os>-<arch>.tar.gz` / `.zip` | standalone web server |
| `ghcr.io/<owner>/pdf-proc:X.Y.Z`, `:X.Y`, `:latest` | Docker image |
| `SHA256SUMS.txt` | checksums of all files |

Desktop builds are not code-signed yet (macOS builds are ad-hoc signed so they start on Apple Silicon).
Signing options: Apple Developer ID with notarization (macOS), SignPath Foundation (free for open-source
projects, Windows).

## Transferring the repository

The repository can be moved to another GitHub account or organization (Settings → Transfer). Afterwards:

- update `repository.url` in the root `package.json` (the app's "Source code" and "License" links are built from it)
  and the default image in `compose.yaml`;
- rulesets, workflows and releases move with the repository; GitHub redirects old URLs;
- the GHCR package may need to be linked to the new repository (Package settings → Manage Actions access);
- publish a new release so the image appears under the new owner.
