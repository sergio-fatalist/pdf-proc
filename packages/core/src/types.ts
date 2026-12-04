export type Rect = { x: number; y: number; width: number; height: number };

export type Stage = "EMPTY" | "LINES_ALLOWED" | "OCCUPANCY_10" | "OCCUPANCY_20";

export type PageStatus = "STAMPED" | "NO_SAFE_SPACE" | "NEEDS_REVIEW";

export type PageReport = {
  page: number;
  status: PageStatus;
  rect?: Rect;
  stage?: Stage;
  error?: string;
};

export type StampLines = [string, string, string, string];

export type StampResult = { pdf: Uint8Array; report: PageReport[] };

export type Limits = {
  maxUploadBytes: number | null;
  maxPages: number | null;
  timeoutSeconds: number | null;
};

export type ErrorCode =
  | "NOT_PDF"
  | "ENCRYPTED"
  | "NO_PAGES"
  | "TOO_MANY_PAGES"
  | "TOO_LARGE"
  | "BAD_PAGES"
  | "PAGES_OUT_OF_RANGE"
  | "EMPTY_STAMP"
  | "LINE_TOO_LONG"
  | "UNSUPPORTED_CHARS"
  | "TIMEOUT"
  | "BUSY"
  | "RATE_LIMITED"
  | "INTERNAL";

export type ErrorParams = Record<string, string | number>;

export class StampError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly params: ErrorParams = {},
  ) {
    super(code);
    this.name = "StampError";
  }

  toJSON() {
    return { code: this.code, params: this.params };
  }
}

export function toErrorPayload(err: unknown): { code: ErrorCode; params: ErrorParams } {
  if (err instanceof StampError) return err.toJSON();
  return { code: "INTERNAL", params: {} };
}

export function isPdfHeader(bytes: Uint8Array): boolean {
  return bytes.length >= 5 && String.fromCharCode(...bytes.subarray(0, 5)) === "%PDF-";
}
