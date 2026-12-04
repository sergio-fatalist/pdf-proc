import { join } from "node:path";
import { app, BrowserWindow, ipcMain, shell, utilityProcess } from "electron";
import type { Job } from "./stamp-worker.ts";

const TIMEOUT_MS = 10 * 60 * 1000;

function runJob(job: Job): Promise<unknown> {
  const child = utilityProcess.fork(join(import.meta.dirname, "stamp-worker.js"), [], { serviceName: "pdf-proc-stamp" });
  return new Promise((resolve) => {
    const done = (value: unknown) => {
      clearTimeout(timer);
      child.kill();
      resolve(value);
    };
    const timer = setTimeout(() => done({ ok: false, error: { code: "TIMEOUT", params: {} } }), TIMEOUT_MS);
    child.once("message", done);
    child.once("exit", (code) => done({ ok: false, error: { code: "INTERNAL", params: {} }, detail: `worker exited: ${code}` }));
    child.postMessage(job);
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 960,
    minWidth: 900,
    minHeight: 640,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(import.meta.dirname, "../preload/index.cjs"),
      sandbox: true,
      contextIsolation: true,
    },
  });
  win.once("ready-to-show", () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else win.loadFile(join(import.meta.dirname, "../renderer/index.html"));
}

ipcMain.handle("pdfproc:stamp", (_e, job: Job) => runJob(job));

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
