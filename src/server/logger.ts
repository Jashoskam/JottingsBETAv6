import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";

export type LogLevel = "info" | "warn" | "error";

export interface CorrelatedRequest extends Request {
  requestId?: string;
}

const SENSITIVE_KEY_PATTERN =
  /(authorization|api[-_]?key|secret|token|password|cookie|credential|service[-_]?role)/i;

/**
 * Recursively redacts sensitive fields so secrets or tokens never leak into structured logs.
 */
export function redactLogMeta(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[Truncated]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    if (value.startsWith("Bearer ") && value.length > 16) {
      return "Bearer [REDACTED]";
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 25).map((item) => redactLogMeta(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = "[REDACTED]";
      } else {
        out[key] = redactLogMeta(val, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export function formatLogEntry(
  level: LogLevel,
  message: string,
  meta?: Record<string, unknown>
): string {
  const payload: Record<string, unknown> = {
    timestamp: new Date().toISOString(),
    level,
    service: "jottinglabs-api",
    message,
  };
  if (meta && Object.keys(meta).length > 0) {
    payload.meta = redactLogMeta(meta);
  }
  return JSON.stringify(payload);
}

export const logger = {
  info(message: string, meta?: Record<string, unknown>) {
    console.log(formatLogEntry("info", message, meta));
  },
  warn(message: string, meta?: Record<string, unknown>) {
    console.warn(formatLogEntry("warn", message, meta));
  },
  error(message: string, meta?: Record<string, unknown>) {
    console.error(formatLogEntry("error", message, meta));
  },
};

/**
 * Attaches an X-Request-Id correlation identifier to every request and logs API latency/status.
 */
export function requestCorrelationMiddleware(
  req: CorrelatedRequest,
  res: Response,
  next: NextFunction
): void {
  const incoming = req.headers["x-request-id"];
  const rawId = Array.isArray(incoming) ? incoming[0] : incoming;
  const sanitized =
    typeof rawId === "string" && /^[a-zA-Z0-9._-]{4,64}$/.test(rawId.trim())
      ? rawId.trim()
      : crypto.randomUUID();

  req.requestId = sanitized;
  res.setHeader("X-Request-Id", sanitized);

  if (req.path.startsWith("/api/")) {
    const startMs = Date.now();
    res.on("finish", () => {
      const durationMs = Date.now() - startMs;
      const level: LogLevel =
        res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info";
      logger[level]("api_request", {
        requestId: sanitized,
        method: req.method,
        path: req.path,
        statusCode: res.statusCode,
        durationMs,
      });
    });
  }

  next();
}
