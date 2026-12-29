import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import express from 'express';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { trySolveEquationLocally } from '../utils/latexSolver';
import { sanitizeRichHtml, sanitizeSafeUrl } from '../utils/htmlSanitizer';
import {
  clearServerAuthCapabilities,
  canUseCloudStorage,
  getServerAuthCapabilities,
  isDeveloperAccount,
  isProGrantedAccount,
  syncServerAuthCapabilities,
} from '../lib/supabase';
import { registerStudioRoutes } from '../server/studioRoutes';

describe('Security Hardening Safeguards', () => {
  describe('Deterministic Safe Math Parser (no eval/Function)', () => {
    it('evaluates valid arithmetic, fractions, powers, and functions accurately', () => {
      expect(trySolveEquationLocally('2 + 3 * 4')?.solution).toBe('14');
      expect(trySolveEquationLocally('\\frac{12}{4} + \\sqrt{16}')?.solution).toBe('7');
      expect(trySolveEquationLocally('2^{5} - 2')?.solution).toBe('30');
      expect(trySolveEquationLocally('2x + 6 = 14')?.solution).toBe('x = 4');
      expect(trySolveEquationLocally('x^2 - 5x + 6 = 0')?.solution).toContain('x = 3');
    });

    it('rejects arbitrary identifier or script-like inputs without executing them', () => {
      expect(trySolveEquationLocally('window.location')).toBeNull();
      expect(trySolveEquationLocally('Math.constructor')).toBeNull();
      expect(trySolveEquationLocally('(() => 1)()')).toBeNull();
      expect(trySolveEquationLocally('1 + '.repeat(200) + '1')).toBeNull();
    });
  });

  describe('HTML & URL Sanitization', () => {
    it('strips executable tags and event handlers from rich HTML', () => {
      const cleaned = sanitizeRichHtml(
        '<p>Hello</p><script>window.__ran = true</script><img src="x" onerror="window.__ran = true" />'
      );
      expect(cleaned).not.toContain('<script');
      expect(cleaned.toLowerCase()).not.toContain('onerror');
      expect(cleaned).toContain('Hello');
    });

    it('blocks unsafe URL protocols while allowing safe https and relative paths', () => {
      expect(sanitizeSafeUrl('javascript:alert(1)')).toBe('');
      expect(sanitizeSafeUrl('vbscript:msgbox(1)')).toBe('');
      expect(sanitizeSafeUrl('data:text/html,<script></script>')).toBe('');
      expect(sanitizeSafeUrl('https://jottinglabs.com/docs')).toBe('https://jottinglabs.com/docs');
      expect(sanitizeSafeUrl('/admin')).toBe('/admin');
    });
  });

  describe('Server-Verified Developer & Pro Capability Gating', () => {
    const originalFetch = globalThis.fetch;

    beforeEach(() => {
      clearServerAuthCapabilities();
    });

    afterEach(() => {
      clearServerAuthCapabilities();
      globalThis.fetch = originalFetch;
    });

    it('denies developer and pro flags until verified by /api/auth/capabilities and isolates mismatched emails', async () => {
      expect(isDeveloperAccount('dev@example.com')).toBe(false);
      expect(isProGrantedAccount('pro@example.com')).toBe(false);

      globalThis.fetch = vi.fn(async () =>
        new Response(
          JSON.stringify({
            authenticated: true,
            email: 'dev@example.com',
            isDeveloper: true,
            isAdmin: true,
            isProGranted: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      ) as any;

      const caps = await syncServerAuthCapabilities('test-jwt-token', 'dev@example.com');
      expect(caps.isDeveloper).toBe(true);
      expect(getServerAuthCapabilities().email).toBe('dev@example.com');
      expect(isDeveloperAccount('DEV@example.com')).toBe(true);
      expect(isDeveloperAccount('attacker@example.com')).toBe(false);
      expect(isProGrantedAccount('dev@example.com')).toBe(false);

      clearServerAuthCapabilities();
      expect(isDeveloperAccount('dev@example.com')).toBe(false);
    });

    it('only enables storage for the verified paid user ID and disables on downgrade', async () => {
      const uid = '55555555-5555-4555-8555-555555555555';
      const reply = (cloudPlan: string) => vi.fn(async () => new Response(JSON.stringify({
        authenticated: true, email: 'paid@example.com', userId: uid, cloudPlan,
      }), { status: 200 })) as any;
      expect(canUseCloudStorage(uid)).toBe(false);
      globalThis.fetch = reply('pro');
      await syncServerAuthCapabilities('paid-token', 'paid@example.com');
      expect(canUseCloudStorage(uid)).toBe(true);
      expect(canUseCloudStorage('44444444-4444-4444-8444-444444444444')).toBe(false);
      globalThis.fetch = reply('free');
      await syncServerAuthCapabilities('paid-token', 'paid@example.com');
      expect(canUseCloudStorage(uid)).toBe(false);
    });

    it('rejects capability sync if expectedEmail disagrees with server-verified email', async () => {
      globalThis.fetch = vi.fn(async () =>
        new Response(
          JSON.stringify({
            authenticated: true,
            email: 'someone@example.com',
            isDeveloper: true,
            isAdmin: false,
            isProGranted: true,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      ) as any;

      const caps = await syncServerAuthCapabilities('test-jwt-token', 'spoofed@example.com');
      expect(caps.isDeveloper).toBe(false);
      expect(isDeveloperAccount('spoofed@example.com')).toBe(false);
      expect(isDeveloperAccount('someone@example.com')).toBe(false);
    });
  });

  describe('JottingLabs Developer-Only Out-of-Bounds HTTP Gate', () => {
    it('blocks unauthenticated (401) and non-developer (403 JOTTINGLABS_OUT_OF_BOUNDS) access across all JottingLabs endpoints', async () => {
      const app = express();
      app.use(express.json());
      registerStudioRoutes(app, {
        requireAuth: (req, res, next) => {
          const email = req.headers['x-test-email'];
          if (!email) {
            return res.status(401).json({ error: 'Authentication required.' });
          }
          req.authUser = { id: 'u-1', email: String(email) };
          return next();
        },
        isDeveloperAccount: (email) => String(email || '').toLowerCase() === 'dev@example.com',
      });

      const server = http.createServer(app);
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
      const addr = server.address() as AddressInfo;
      const base = `http://127.0.0.1:${addr.port}`;

      try {
        const protectedRoutes = [
          { method: 'GET', path: '/api/studio/projects' },
          { method: 'GET', path: '/api/studio/shared/any-slug' },
          { method: 'POST', path: '/api/studio/apps/sync-file' },
          { method: 'GET', path: '/api/studio/bridge/bundle' },
        ];

        for (const route of protectedRoutes) {
          const unauthRes = await fetch(`${base}${route.path}`, { method: route.method });
          expect(unauthRes.status).toBe(401);

          const nonDevRes = await fetch(`${base}${route.path}`, {
            method: route.method,
            headers: { 'x-test-email': 'regular@example.com', 'Content-Type': 'application/json' },
            body: route.method === 'POST' ? JSON.stringify({}) : undefined,
          });
          expect(nonDevRes.status).toBe(403);
          const payload: any = await nonDevRes.json();
          expect(payload.code).toBe('JOTTINGLABS_OUT_OF_BOUNDS');
        }

        const devRes = await fetch(`${base}/api/studio/projects`, {
          headers: { 'x-test-email': 'dev@example.com' },
        });
        expect(devRes.status).toBe(200);
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    });
  });
});
