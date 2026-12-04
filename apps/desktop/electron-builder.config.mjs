// electron-builder configuration. The homepage (required for .deb) comes from the root package.json,
// the single place that names the repository.
import { readFileSync } from "node:fs";

const root = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
// Linux packages install to /opt/<productName>; a space there breaks Chromium's setuid sandbox.
// Each OS is packaged on its own runner, so the host decides.
const linux = process.platform === "linux";

/** @type {import("electron-builder").Configuration} */
export default {
  appId: "org.pdfproc.desktop",
  productName: linux ? "pdf-proc" : "PDF Proc",
  copyright: "Copyright (c) 2026 Nadiia Semenova and pdf-proc contributors",
  artifactName: "pdf-proc-${version}-${os}-${arch}.${ext}",
  directories: { output: "release", buildResources: "build" },
  // Everything is bundled by electron-vite; the app ships no node_modules.
  files: ["out/**/*"],
  extraResources: [
    { from: "../../LICENSE", to: "LICENSE.txt" },
    { from: "../../THIRD_PARTY_NOTICES.md", to: "THIRD_PARTY_NOTICES.md" },
  ],
  asarUnpack: ["out/main/chunks/*.wasm"],
  npmRebuild: false,
  publish: null,
  // Static AppImage runtime: no libfuse2 needed, and --no-sandbox only where user namespaces are blocked.
  toolsets: { appimage: "1.0.3" },
  extraMetadata: { main: "out/main/index.js", homepage: root.repository.url },
  mac: {
    category: "public.app-category.productivity",
    target: [{ target: "dmg", arch: ["x64", "arm64"] }],
    // No Apple Developer ID yet: ad-hoc signature so arm64 builds can start.
    identity: "-",
    hardenedRuntime: false,
    gatekeeperAssess: false,
  },
  win: {
    // x64 only: a multi-arch NSIS installer bundles both builds; Windows on ARM runs x64 apps.
    target: [{ target: "nsis", arch: ["x64"] }],
  },
  nsis: { oneClick: false, allowToChangeInstallationDirectory: true },
  linux: {
    syncDesktopName: true,
    category: "Office",
    maintainer: "pdf-proc contributors <noreply@github.com>",
    synopsis: "Automatic stamps on free space of PDF pages",
    desktop: { entry: { Name: "PDF Proc" } },
    target: [
      { target: "AppImage", arch: ["x64", "arm64"] },
      { target: "deb", arch: ["x64", "arm64"] },
      { target: "rpm", arch: ["x64", "arm64"] },
    ],
  },
  // electron-builder defaults plus ALSA and GBM, which Electron needs but minimal systems lack;
  // libasound2t64 first, or apt may pick an OSS emulation that provides "libasound2".
  deb: {
    depends: [
      "libgtk-3-0", "libnotify4", "libnss3", "libxss1", "libxtst6", "xdg-utils", "libatspi2.0-0", "libuuid1",
      "libsecret-1-0", "libasound2t64 | libasound2", "libgbm1",
    ],
  },
  rpm: {
    depends: [
      "gtk3", "libnotify", "nss", "libXScrnSaver", "(libXtst or libXtst6)", "xdg-utils", "at-spi2-core",
      "(libuuid or libuuid1)", "(alsa-lib or libasound2)", "(mesa-libgbm or libgbm1)",
    ],
  },
};
