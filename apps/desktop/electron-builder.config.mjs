// electron-builder configuration. The homepage (required for .deb) comes from the root package.json,
// the single place that names the repository.
import { readFileSync } from "node:fs";

const root = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));

/** @type {import("electron-builder").Configuration} */
export default {
  appId: "org.pdfproc.desktop",
  productName: "PDF Proc",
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
    target: [
      { target: "AppImage", arch: ["x64", "arm64"] },
      { target: "deb", arch: ["x64", "arm64"] },
    ],
  },
};
