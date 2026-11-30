/**
 * Structured logger. On the server it emits one JSON object per line (Cloud Logging /
 * Vercel friendly). In the browser it prints readable output and never logs in tests.
 * Never pass secrets (tokens, private keys) in `context` — keys matching SENSITIVE_KEYS
 * are redacted defensively.
 */
export type LogLevel = "debug" | "info" | "warn" | "error";

export interface LogContext {
  [key: string]: unknown;
}

const LEVEL_ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const SENSITIVE_KEYS = /token|secret|password|private.?key|authorization|cookie|credential/i;

function minLevel(): LogLevel {
  const configured = (typeof process !== "undefined" && process.env.LOG_LEVEL) as
    LogLevel | undefined;
  if (configured && configured in LEVEL_ORDER) return configured;
  return process.env.NODE_ENV === "production" ? "info" : "debug";
}

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 5 || value === null || typeof value !== "object") return value;
  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack };
  }
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = SENSITIVE_KEYS.test(k) ? "[REDACTED]" : redact(v, depth + 1);
  }
  return out;
}

function emit(level: LogLevel, scope: string, message: string, context?: LogContext) {
  if (process.env.NODE_ENV === "test" && !process.env.LOG_IN_TESTS) return;
  if (LEVEL_ORDER[level] < LEVEL_ORDER[minLevel()]) return;

  const isServer = typeof window === "undefined";
  if (isServer) {
    const entry = {
      severity: level.toUpperCase(),
      time: new Date().toISOString(),
      scope,
      message,
      ...(context ? (redact(context) as LogContext) : {}),
    };
    const line = JSON.stringify(entry);
    if (level === "error") console.error(line);
    else if (level === "warn") console.warn(line);
    else console.log(line);
    return;
  }

  const payload = context ? redact(context) : undefined;
  const prefix = `[${scope}] ${message}`;
  if (level === "error") console.error(prefix, payload ?? "");
  else if (level === "warn") console.warn(prefix, payload ?? "");
  else if (process.env.NODE_ENV !== "production") console.info(prefix, payload ?? "");
}

export interface Logger {
  debug(message: string, context?: LogContext): void;
  info(message: string, context?: LogContext): void;
  warn(message: string, context?: LogContext): void;
  error(message: string, context?: LogContext): void;
  child(scope: string): Logger;
}

export function createLogger(scope: string): Logger {
  return {
    debug: (m, c) => emit("debug", scope, m, c),
    info: (m, c) => emit("info", scope, m, c),
    warn: (m, c) => emit("warn", scope, m, c),
    error: (m, c) => emit("error", scope, m, c),
    child: (sub) => createLogger(`${scope}:${sub}`),
  };
}

export const logger = createLogger("app");
