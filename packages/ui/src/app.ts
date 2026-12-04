import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { isPageSpec } from "@pdf-proc/core/pages";
import type { Limits, PageReport, StampLines } from "@pdf-proc/core/types";
import { BackendError, type Backend } from "./backend.ts";
import { template } from "./template.ts";
import en from "./i18n/en.json";
import it from "./i18n/it.json";
import ru from "./i18n/ru.json";
import "./styles.css";

export type { Backend, StampRequest } from "./backend.ts";
export { BackendError } from "./backend.ts";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

type Lang = "en" | "it" | "ru";
type Dict = typeof en;
const dicts: Record<Lang, Dict> = { en, it, ru };
const SETTINGS_KEY = "pdfproc.settings";
const DATE_FORMATS = ["DD/MM/YYYY", "DD.MM.YYYY", "YYYY-MM-DD", "MM/DD/YYYY"];

type Settings = { line1: string; line2: string; line3: string; dateFormat: string; lang: Lang };

function format(text: string, params: Record<string, string | number> = {}): string {
  return text.replace(/\{(\w+)\}/g, (_, k) => String(params[k] ?? `{${k}}`));
}

function today(fmt: string): string {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = String(d.getFullYear());
  return fmt.replace("DD", dd).replace("MM", mm).replace("YYYY", yyyy);
}

function detectLang(): Lang {
  const nav = (navigator.language || "en").slice(0, 2);
  return nav in dicts ? (nav as Lang) : "en";
}

function loadSettings(): Settings {
  const base: Settings = { line1: "", line2: "", line3: "", dateFormat: DATE_FORMATS[0], lang: detectLang() };
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
    return {
      ...base,
      ...saved,
      dateFormat: DATE_FORMATS.includes(saved.dateFormat) ? saved.dateFormat : base.dateFormat,
      lang: saved.lang in dicts ? saved.lang : base.lang,
    };
  } catch {
    return base;
  }
}

export function mountApp(root: HTMLElement, backend: Backend): void {
  root.innerHTML = template;
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;
  const input = (id: string) => $<HTMLInputElement>(id);

  let settings = loadSettings();
  let limits: Limits = { maxUploadBytes: null, maxPages: null, timeoutSeconds: null };
  let fileName = "document.pdf";
  let originalBytes: Uint8Array | null = null;
  let originalDoc: PDFDocumentProxy | null = null;
  let resultDoc: PDFDocumentProxy | null = null;
  let resultBytes: Uint8Array | null = null;
  let lastReport: PageReport[] | null = null;
  let status: { key: string; params?: Record<string, string | number>; kind: string } | null = null;
  let currentPage = 1;
  let totalPages = 0;

  const t = () => dicts[settings.lang];

  function save() {
    settings = {
      ...settings,
      line1: input("line1").value,
      line2: input("line2").value,
      line3: input("line3").value,
      dateFormat: $<HTMLSelectElement>("dateFormat").value,
    };
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // storage may be unavailable (private mode); settings stay in memory
    }
  }

  function lookup(key: string): string {
    const value = key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], t());
    return typeof value === "string" ? value : key;
  }

  function setStatus(key: string | null, kind = "", params?: Record<string, string | number>) {
    status = key ? { key, kind, params } : null;
    renderStatus();
  }

  function renderStatus() {
    const el = $("status");
    el.className = `status ${status?.kind ?? ""}`;
    if (!status) {
      el.textContent = "";
      return;
    }
    const [head, detail] = status.key.split("|");
    el.textContent = [head, detail].filter(Boolean).map((k) => format(lookup(k!), status!.params)).join(" ");
  }

  function renderReport() {
    const box = $("report");
    box.replaceChildren();
    if (!lastReport) {
      box.classList.add("hidden");
      return;
    }
    const title = document.createElement("strong");
    title.textContent = t().reportTitle;
    box.append(title);
    for (const r of lastReport) {
      const row = document.createElement("div");
      row.className = "report-row";
      const page = document.createElement("span");
      page.textContent = format(t().reportPage, { n: r.page });
      const st = document.createElement("span");
      st.textContent = t().status[r.status];
      if (r.error) st.title = r.error;
      row.append(page, st);
      box.append(row);
    }
    box.classList.remove("hidden");
  }

  function applyLanguage() {
    const d = t();
    document.documentElement.lang = settings.lang;
    root.querySelectorAll<HTMLElement>("[data-i18n]").forEach((el) => (el.textContent = lookup(el.dataset.i18n!)));
    root.querySelectorAll<HTMLInputElement>("[data-i18n-placeholder]").forEach((el) => (el.placeholder = lookup(el.dataset.i18nPlaceholder!)));
    root.querySelectorAll<HTMLElement>("[data-i18n-aria]").forEach((el) => el.setAttribute("aria-label", lookup(el.dataset.i18nAria!)));
    root.querySelectorAll<HTMLElement>("[data-lang]").forEach((b) => b.classList.toggle("active", b.dataset.lang === settings.lang));
    $("fileMeta").textContent = limits.maxUploadBytes ? format(d.fileMeta, { mb: mb(limits.maxUploadBytes) }) : d.fileMetaNoLimit;
    $("privacyNote").textContent = backend.mode === "web" ? d.privacyWeb : d.privacyDesktop;
    $("pageCounter").textContent = totalPages ? format(d.pagesCount, { n: totalPages }) : "\u2014";
    renderStatus();
    renderReport();
  }

  const mb = (bytes: number) => Math.round(bytes / 1024 / 1024);

  async function renderPage(doc: PDFDocumentProxy, canvas: HTMLCanvasElement, pageNo: number) {
    const page = await doc.getPage(pageNo);
    const viewport = page.getViewport({ scale: 1 });
    const wrap = canvas.parentElement!;
    const scale = Math.min((wrap.clientWidth - 22) / viewport.width, (wrap.clientHeight - 22) / viewport.height, 1.35);
    const vp = page.getViewport({ scale });
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.floor(vp.width * ratio);
    canvas.height = Math.floor(vp.height * ratio);
    canvas.style.width = `${Math.floor(vp.width)}px`;
    canvas.style.height = `${Math.floor(vp.height)}px`;
    await page.render({ canvas, viewport: vp, transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined }).promise;
  }

  function clearCanvas(canvas: HTMLCanvasElement) {
    canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
  }

  async function renderBoth() {
    if (!originalDoc) return;
    await renderPage(originalDoc, $<HTMLCanvasElement>("originalCanvas"), currentPage);
    $("originalEmpty").classList.add("hidden");
    const resultCanvas = $<HTMLCanvasElement>("resultCanvas");
    if (resultDoc && currentPage <= resultDoc.numPages) {
      await renderPage(resultDoc, resultCanvas, currentPage);
      $("resultEmpty").classList.add("hidden");
    } else {
      clearCanvas(resultCanvas);
      $("resultEmpty").classList.toggle("hidden", !!resultDoc);
    }
    $("currentPage").textContent = `${currentPage} / ${totalPages}`;
    $("pageCounter").textContent = format(t().pagesCount, { n: totalPages });
    $<HTMLButtonElement>("prevPage").disabled = currentPage <= 1;
    $<HTMLButtonElement>("nextPage").disabled = currentPage >= totalPages;
  }

  async function acceptFile(file: File | undefined) {
    if (!file) return;
    if (limits.maxUploadBytes && file.size > limits.maxUploadBytes) {
      setStatus("errors.TOO_LARGE", "error", { mb: mb(limits.maxUploadBytes) });
      return;
    }
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setStatus("notPdfFile", "error");
      return;
    }
    fileName = file.name;
    originalBytes = new Uint8Array(await file.arrayBuffer());
    await resultDoc?.loadingTask.destroy();
    resultDoc = null;
    resultBytes = null;
    lastReport = null;
    renderReport();
    $<HTMLButtonElement>("downloadBtn").disabled = true;
    $("fileInfo").textContent = `${file.name} \u00b7 ${(file.size / 1024 / 1024).toFixed(2)} MB`;
    $("fileInfo").classList.remove("hidden");
    $("resultEmpty").classList.remove("hidden");
    try {
      await originalDoc?.loadingTask.destroy();
      originalDoc = await pdfjs.getDocument({ data: originalBytes.slice() }).promise;
      totalPages = originalDoc.numPages;
      currentPage = 1;
      await renderBoth();
      $<HTMLButtonElement>("processBtn").disabled = false;
      setStatus(null);
    } catch {
      setStatus("previewFailed", "error");
    }
  }

  async function processPdf() {
    if (!originalBytes) return;
    const pages = input("pages").value.trim();
    if (!isPageSpec(pages)) {
      setStatus("errors.BAD_PAGES", "error");
      return;
    }
    const lines = ["line1", "line2", "line3", "line4"].map((id) => input(id).value) as StampLines;
    $<HTMLButtonElement>("processBtn").disabled = true;
    setStatus("processing");
    try {
      const result = await backend.stamp({ pdf: originalBytes, lines, pages });
      resultBytes = result.pdf;
      await resultDoc?.loadingTask.destroy();
      resultDoc = await pdfjs.getDocument({ data: resultBytes.slice() }).promise;
      lastReport = result.report;
      $<HTMLButtonElement>("downloadBtn").disabled = false;
      await renderBoth();
      renderReport();
      setStatus("done", "success");
    } catch (e) {
      const err = e instanceof BackendError ? e : new BackendError("INTERNAL");
      setStatus(`failed|errors.${err.code}`, "error", err.params);
    } finally {
      $<HTMLButtonElement>("processBtn").disabled = false;
    }
  }

  function download() {
    if (!resultBytes) return;
    const url = URL.createObjectURL(new Blob([resultBytes as BlobPart], { type: "application/pdf" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName.replace(/\.pdf$/i, "") + "-stamped.pdf";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  input("line1").value = settings.line1;
  input("line2").value = settings.line2;
  input("line3").value = settings.line3;
  $<HTMLSelectElement>("dateFormat").value = settings.dateFormat;
  input("line4").value = today(settings.dateFormat);
  applyLanguage();

  input("fileInput").addEventListener("change", (e) => acceptFile((e.target as HTMLInputElement).files?.[0]));
  const drop = $("dropzone");
  drop.addEventListener("dragover", (e) => {
    e.preventDefault();
    drop.classList.add("drag");
  });
  drop.addEventListener("dragleave", () => drop.classList.remove("drag"));
  drop.addEventListener("drop", (e) => {
    e.preventDefault();
    drop.classList.remove("drag");
    acceptFile(e.dataTransfer?.files[0]);
  });
  $("prevPage").addEventListener("click", () => {
    if (currentPage > 1) {
      currentPage--;
      renderBoth();
    }
  });
  $("nextPage").addEventListener("click", () => {
    if (currentPage < totalPages) {
      currentPage++;
      renderBoth();
    }
  });
  $("dateFormat").addEventListener("change", () => {
    input("line4").value = today($<HTMLSelectElement>("dateFormat").value);
    save();
  });
  for (const id of ["line1", "line2", "line3"]) input(id).addEventListener("input", save);
  root.querySelectorAll<HTMLElement>("[data-lang]").forEach((b) =>
    b.addEventListener("click", () => {
      settings.lang = b.dataset.lang as Lang;
      save();
      applyLanguage();
    }),
  );
  $("clearBtn").addEventListener("click", () => {
    for (const id of ["line1", "line2", "line3", "pages"]) input(id).value = "";
    $<HTMLSelectElement>("dateFormat").value = DATE_FORMATS[0];
    input("line4").value = today(DATE_FORMATS[0]);
    save();
    setStatus(null);
  });
  $("processBtn").addEventListener("click", processPdf);
  $("downloadBtn").addEventListener("click", download);

  backend.limits().then((l) => {
    limits = l;
    applyLanguage();
  });
}
