import type { ErrorCode, ErrorParams, Limits, StampLines, StampResult } from "@pdf-proc/core/types";

export type StampRequest = { pdf: Uint8Array; lines: StampLines; pages: string };

/** How the UI reaches the stamping core: HTTP in the web app, IPC in the desktop app. */
export interface Backend {
  mode: "web" | "desktop";
  limits(): Promise<Limits>;
  stamp(req: StampRequest): Promise<StampResult>;
}

/** Error shape crossing HTTP/IPC boundaries; the UI translates it by code. */
export class BackendError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly params: ErrorParams = {},
  ) {
    super(code);
  }
}
