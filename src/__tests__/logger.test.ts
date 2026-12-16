import { describe, it, expect, vi } from 'vitest';
import { formatLogEntry, redactLogMeta, requestCorrelationMiddleware } from '../server/logger';

describe('server structured logger & correlation middleware', () => {
  it('redacts sensitive keys and Bearer tokens recursively', () => {
    const redacted = redactLogMeta({
      requestId: 'req-123',
      authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.secretpayload',
      nested: {
        apiKey: 'AIzaSyFakeSecret',
        supabase_secret_key: 'sb_secret_123',
        safeLabel: 'ok',
        bearerString: 'Bearer very-secret-token-value',
      },
    }) as Record<string, any>;

    expect(redacted.requestId).toBe('req-123');
    expect(redacted.authorization).toBe('[REDACTED]');
    expect(redacted.nested.apiKey).toBe('[REDACTED]');
    expect(redacted.nested.supabase_secret_key).toBe('[REDACTED]');
    expect(redacted.nested.safeLabel).toBe('ok');
    expect(redacted.nested.bearerString).toBe('Bearer [REDACTED]');
  });

  it('formats structured JSON log entries with timestamp, level, service, and redacted meta', () => {
    const raw = formatLogEntry('warn', 'rate_limit_hit', {
      token: 'secret-token',
      path: '/api/code/execute',
    });
    const parsed = JSON.parse(raw);

    expect(parsed.level).toBe('warn');
    expect(parsed.service).toBe('jottinglabs-api');
    expect(parsed.message).toBe('rate_limit_hit');
    expect(parsed.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(parsed.meta.token).toBe('[REDACTED]');
    expect(parsed.meta.path).toBe('/api/code/execute');
  });

  it('attaches X-Request-Id header and reuses safe incoming correlation IDs', () => {
    const headersSet: Record<string, string> = {};
    const req: any = {
      headers: { 'x-request-id': 'trace-abc-999' },
      path: '/api/health',
      method: 'GET',
    };
    const res: any = {
      statusCode: 200,
      setHeader: (k: string, v: string) => {
        headersSet[k] = v;
      },
      on: vi.fn(),
    };
    const next = vi.fn();

    requestCorrelationMiddleware(req, res, next);

    expect(req.requestId).toBe('trace-abc-999');
    expect(headersSet['X-Request-Id']).toBe('trace-abc-999');
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('generates a fresh UUID when incoming X-Request-Id is missing or unsafe', () => {
    const headersSet: Record<string, string> = {};
    const req: any = {
      headers: { 'x-request-id': 'bad\r\nheader injection' },
      path: '/',
      method: 'GET',
    };
    const res: any = {
      statusCode: 200,
      setHeader: (k: string, v: string) => {
        headersSet[k] = v;
      },
      on: vi.fn(),
    };
    const next = vi.fn();

    requestCorrelationMiddleware(req, res, next);

    expect(req.requestId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(headersSet['X-Request-Id']).toBe(req.requestId);
    expect(next).toHaveBeenCalledTimes(1);
  });
});
