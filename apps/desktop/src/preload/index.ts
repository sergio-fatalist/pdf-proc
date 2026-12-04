import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("pdfProc", {
  stamp: (job: { pdf: Uint8Array; lines: string[]; pages: string }) => ipcRenderer.invoke("pdfproc:stamp", job),
});
