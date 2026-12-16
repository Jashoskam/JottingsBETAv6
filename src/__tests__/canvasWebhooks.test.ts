import { describe, expect, it } from 'vitest';
import {
  generateWebhookSecret,
  isBlockedIpAddress,
  maskWebhookSecret,
  signWebhookPayload,
  validateWebhookDestinationUrl,
  verifyWebhookSignature,
} from '../server/canvasWebhookEngine';
import { isValidWebhookUrlFormat } from '../utils/canvasApiConfig';

describe('Canvas Webhook Security & Signing Engine', () => {
  it('blocks loopback, private, link-local metadata, CGNAT, and IPv4-mapped IPv6 addresses', () => {
    const blockedIps = [
      '127.0.0.1',
      '127.0.0.53',
      '10.0.0.1',
      '172.16.5.20',
      '192.168.1.100',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '224.0.0.1',
      '::1',
      '::',
      'fe80::1',
      'fc00::1',
      'fd12:3456:789a::1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
      '::ffff:10.1.2.3',
    ];

    for (const ip of blockedIps) {
      expect(isBlockedIpAddress(ip), `Expected ${ip} to be blocked`).toBe(true);
    }

    const publicIps = ['1.1.1.1', '8.8.8.8', '93.184.216.34', '2606:4700:4700::1111'];
    for (const ip of publicIps) {
      expect(isBlockedIpAddress(ip), `Expected ${ip} to be allowed`).toBe(false);
    }
  });

  it('rejects insecure or internal webhook destination URLs', async () => {
    const httpRes = await validateWebhookDestinationUrl('http://example.com/hook');
    expect(httpRes.valid).toBe(false);

    const credRes = await validateWebhookDestinationUrl('https://user:pass@example.com/hook');
    expect(credRes.valid).toBe(false);

    const localhostRes = await validateWebhookDestinationUrl('https://localhost/hook');
    expect(localhostRes.valid).toBe(false);

    const metadataRes = await validateWebhookDestinationUrl('https://169.254.169.254/latest/meta-data');
    expect(metadataRes.valid).toBe(false);

    const privateRes = await validateWebhookDestinationUrl('https://192.168.1.1/webhook');
    expect(privateRes.valid).toBe(false);

    const localTldRes = await validateWebhookDestinationUrl('https://printer.local/hook');
    expect(localTldRes.valid).toBe(false);
  });

  it('validates client-side HTTPS URL format helper', () => {
    expect(isValidWebhookUrlFormat('https://api.example.com/webhooks/canvas')).toBe(true);
    expect(isValidWebhookUrlFormat('http://api.example.com/webhooks/canvas')).toBe(false);
    expect(isValidWebhookUrlFormat('https://user:secret@api.example.com/hook')).toBe(false);
    expect(isValidWebhookUrlFormat('not-a-url')).toBe(false);
  });

  it('generates masked whsec_ secrets and verifies HMAC-SHA256 signatures with replay protection', () => {
    const secret = generateWebhookSecret();
    expect(secret.startsWith('whsec_')).toBe(true);
    expect(secret.length).toBeGreaterThan(24);
    expect(maskWebhookSecret(secret)).toMatch(/^whsec_.+••••.+$/);

    const body = JSON.stringify({
      id: 'whd_test_1',
      event: 'document.updated',
      data: { documentId: 'doc_123', title: 'Architecture Spec', blockCount: 7 },
    });
    const nowSec = Math.floor(Date.now() / 1000);
    const signed = signWebhookPayload(body, secret, nowSec);

    expect(signed.header).toMatch(/^t=\d+,v1=[0-9a-f]{64}$/);
    expect(verifyWebhookSignature(body, signed.header, secret, 300, nowSec)).toBe(true);

    // Tampered payload must fail
    expect(verifyWebhookSignature(`${body} `, signed.header, secret, 300, nowSec)).toBe(false);

    // Wrong secret must fail
    expect(verifyWebhookSignature(body, signed.header, generateWebhookSecret(), 300, nowSec)).toBe(
      false
    );

    // Stale replay outside tolerance window must fail
    expect(verifyWebhookSignature(body, signed.header, secret, 300, nowSec + 600)).toBe(false);
  });
});
