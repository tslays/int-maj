/**
 * The page's own error log for problem reports: the latest uncaught errors,
 * unhandled rejections and failed table requests, kept in memory only (never
 * stored, never sent on their own). The Report button prints them on its
 * `Errors:` line, so a report says whether the page broke before the tester
 * noticed something wrong.
 */

/** How many entries are kept; a report prints the latest few. */
export const MAX_CAUGHT = 10;
/** Each entry is cut to this many characters. */
const ENTRY_LIMIT = 200;

export interface ErrorLog {
  /** Keep one entry: `kind` says where it came from, `message` what it said. */
  note(kind: string, message: unknown): void;
  /** The entries kept, oldest first. */
  entries(): readonly string[];
}

function text(value: unknown): string {
  if (value instanceof Error) {
    // The first stack frame says where; the rest is noise in a one-line report.
    const where = value.stack?.split("\n").find((line) => /:\d+:\d+/.test(line))?.trim();
    return where === undefined ? value.message : `${value.message} (${where})`;
  }
  return String(value);
}

export function createErrorLog(now: () => number = Date.now, started: number = now()): ErrorLog {
  const kept: string[] = [];
  return {
    note(kind, message) {
      const seconds = Math.max(0, Math.round((now() - started) / 1000));
      const entry = `${kind} at ${seconds}s: ${text(message)}`.replace(/\s+/g, " ").slice(0, ENTRY_LIMIT);
      kept.push(entry);
      if (kept.length > MAX_CAUGHT) kept.splice(0, kept.length - MAX_CAUGHT);
    },
    entries() {
      return [...kept];
    },
  };
}

/** This page's log. */
export const errorLog = createErrorLog();

/** Listen for what the page itself does not catch; called once from `main.ts`. */
export function watchErrors(target: Pick<Window, "addEventListener"> = window, log: ErrorLog = errorLog): void {
  target.addEventListener("error", (event) => {
    const error = event as ErrorEvent;
    // A resource that failed to load (an image, a sound) has no message: it says which element.
    const element = String((error.target as Element | null)?.tagName ?? "unknown").toLowerCase();
    log.note("error", error.error ?? (error.message || `a resource (${element}) failed to load`));
  });
  target.addEventListener("unhandledrejection", (event) => {
    log.note("unhandled", (event as PromiseRejectionEvent).reason);
  });
}
