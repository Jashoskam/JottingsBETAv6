import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  CANVAS_PLAN_QUOTAS,
  CANVAS_WIDGET_CATALOG,
  VALID_CANVAS_WIDGETS,
  isPlanEligibleForCanvasApi,
  isValidOriginEntry,
  normalizeOrigin,
} from '../utils/canvasApiConfig';
import { UI_COMPONENT_SHOWCASE } from '../utils/uiComponentShowcase';
import { createCanvasClient, JOTTING_BRIDGE_CHANNEL } from '../sdk/jottingCanvasSdk';

describe('Canvas API Plan Quotas & Eligibility', () => {
  it('restricts Free plan and enables Pro, Team, and Developer plans with tiered quotas', () => {
    expect(isPlanEligibleForCanvasApi('free')).toBe(false);
    expect(isPlanEligibleForCanvasApi('pro')).toBe(true);
    expect(isPlanEligibleForCanvasApi('team')).toBe(true);
    expect(isPlanEligibleForCanvasApi('developer')).toBe(true);

    expect(CANVAS_PLAN_QUOTAS.free.monthlyRequests).toBe(0);
    expect(CANVAS_PLAN_QUOTAS.pro.monthlyRequests).toBe(25000);
    expect(CANVAS_PLAN_QUOTAS.pro.monthlyEmbedSessions).toBe(500);
    expect(CANVAS_PLAN_QUOTAS.team.monthlyRequests).toBe(150000);
    expect(CANVAS_PLAN_QUOTAS.team.monthlyEmbedSessions).toBe(3000);
    expect(CANVAS_PLAN_QUOTAS.developer.monthlyRequests).toBe(1000000);
    expect(CANVAS_PLAN_QUOTAS.developer.monthlyEmbedSessions).toBe(25000);
  });
});

describe('Origin Validation & Normalization', () => {
  it('accepts strict http/https origins and rejects wildcards or dangerous schemes', () => {
    expect(isValidOriginEntry('https://app.example.com')).toBe(true);
    expect(isValidOriginEntry('http://localhost:3000')).toBe(true);
    expect(isValidOriginEntry('*')).toBe(false);
    expect(isValidOriginEntry('https://*.example.com')).toBe(false);
    expect(isValidOriginEntry('javascript:alert(1)')).toBe(false);
    expect(isValidOriginEntry('data:text/html,hi')).toBe(false);
    expect(isValidOriginEntry('not-a-url')).toBe(false);
  });

  it('normalizes full URLs down to scheme + host + port origin', () => {
    expect(normalizeOrigin('https://docs.example.com/path/to/page?foo=1')).toBe('https://docs.example.com');
    expect(normalizeOrigin('http://localhost:5173/')).toBe('http://localhost:5173');
    expect(normalizeOrigin('invalid')).toBe('');
  });
});

describe('Embeddable Widget Catalog & UI Showcase', () => {
  it('exposes all 7 requested embeddable widgets', () => {
    const ids = CANVAS_WIDGET_CATALOG.map((w) => w.id);
    expect(ids).toEqual(['canvas', 'latex', 'code', 'table', 'callout', 'diagram', 'mindmap']);
    expect([...VALID_CANVAS_WIDGETS]).toEqual(ids);
  });

  it('includes visual showcase metadata for Canvas, LaTeX, Code/Tables, Diagrams, and Usage Profile', () => {
    expect(UI_COMPONENT_SHOWCASE.length).toBeGreaterThanOrEqual(5);
    const ids = UI_COMPONENT_SHOWCASE.map((item) => item.id);
    expect(ids).toContain('canvas');
    expect(ids).toContain('latex');
    expect(ids).toContain('code');
    expect(ids).toContain('diagram');
    expect(ids).toContain('usage-profile');
  });
});

describe('Canvas SDK Client & Bridge Constants', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses a versioned postMessage bridge channel identifier', () => {
    expect(JOTTING_BRIDGE_CHANNEL).toBe('jottinglabs:canvas-bridge:v1');
  });

  it('strips trailing slashes and sends Bearer auth headers when minting embed sessions', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          sessionId: 'csess_test123',
          sessionToken: 'signed.token',
          embedUrl: 'https://jottinglabs.app/?embed=canvas&session=signed.token',
          widget: 'canvas',
          allowedOrigin: 'https://partner.example.com',
          expiresAt: '2026-12-12T00:00:00.000Z',
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const client = createCanvasClient({
      baseUrl: 'https://jottinglabs.app///',
      apiKey: 'jl_canvas_secret_test',
    });

    const res = await client.sessions.create({
      widget: 'canvas',
      allowedOrigin: 'https://partner.example.com',
      toolboxEnabled: true,
    });

    expect(res.data.sessionId).toBe('csess_test123');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe('https://jottinglabs.app/api/v1/canvas/sessions');
    expect(calledInit.method).toBe('POST');
    expect(calledInit.headers.Authorization).toBe('Bearer jl_canvas_secret_test');
  });
});
