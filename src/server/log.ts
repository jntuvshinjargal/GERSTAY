/**
 * Structured server logging. One JSON object per line in production (or with
 * LOG_FORMAT=json), so any log collector can index it; readable lines in
 * development. LOG_LEVEL=debug|info|warn|error (default info).
 *
 * Fields whose names look secret or personal (passwords, tokens, cookies,
 * emails, phone numbers) are replaced with "[redacted]": log ids, not people.
 * No Next.js imports, so the booking and review cores can use it in tests.
 */

type Level = "debug" | "info" | "warn" | "error";
type Fields = Record<string, unknown>;

const order: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const SENSITIVE = /pass(word)?|secret|token|authorization|cookie|api[-_]?key|e-?mail|phone|contact|card/i;
const MAX_DEPTH = 4;

function threshold(): number {
  const l = process.env.LOG_LEVEL as Level | undefined;
  return order[l && l in order ? l : "info"];
}

const asJson = () => process.env.LOG_FORMAT === "json" || (process.env.LOG_FORMAT !== "pretty" && process.env.NODE_ENV === "production");

/** Errors become {name, message, stack, cause}; secrets and personal data are redacted. */
export function sanitize(value: unknown, depth = 0): unknown {
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      ...(value.stack ? { stack: value.stack.split("\n").slice(0, 8).join("\n") } : {}),
      ...("code" in value && value.code ? { code: value.code } : {}),
      ...(value.cause !== undefined && depth < MAX_DEPTH ? { cause: sanitize(value.cause, depth + 1) } : {}),
    };
  }
  if (value === null || typeof value !== "object") return value;
  if (depth >= MAX_DEPTH) return "[…]";
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => sanitize(v, depth + 1));
  const out: Fields = {};
  for (const [k, v] of Object.entries(value)) out[k] = SENSITIVE.test(k) ? "[redacted]" : sanitize(v, depth + 1);
  return out;
}

function write(level: Level, event: string, fields?: Fields) {
  if (order[level] < threshold()) return;
  const clean = fields ? (sanitize(fields) as Fields) : {};
  const sink = level === "error" ? console.error : level === "warn" ? console.warn : console.log;
  if (asJson()) {
    sink(JSON.stringify({ time: new Date().toISOString(), level, event, ...clean }));
  } else {
    const rest = Object.keys(clean).length ? " " + JSON.stringify(clean) : "";
    sink(`${level.toUpperCase().padEnd(5)} ${event}${rest}`);
  }
}

export const log = {
  debug: (event: string, fields?: Fields) => write("debug", event, fields),
  info: (event: string, fields?: Fields) => write("info", event, fields),
  warn: (event: string, fields?: Fields) => write("warn", event, fields),
  error: (event: string, fields?: Fields) => write("error", event, fields),
};
