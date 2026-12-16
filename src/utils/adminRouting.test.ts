import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildAdminPortalUrl,
  buildConsumerAppUrl,
  detectAdminPortalContext,
  formatBytesCompact,
  isAdminSubdomainHost,
  normalizeRootDomainInput,
  validateSafeHttpUrl,
} from './adminRouting';
import {
  appendAdminAuditLog,
  claimFirstRunStepUpPin,
  classifyRequestEgressCategory,
  getPrimaryOwnerEmail,
  getStepUpPinStatus,
  grantAdminEmail,
  isGrantedAdminEmail,
  issueAdminElevationToken,
  loadAdminState,
  resetAdminStoreForTests,
  revokeAdminElevationToken,
  revokeAdminEmail,
  verifyAdminElevationToken,
  verifyStepUpPin,
} from '../server/adminStore';

describe('adminRouting utilities', () => {
  it('detects admin.* subdomains accurately on custom domains and localhost', () => {
    expect(isAdminSubdomainHost('admin.myapp.com')).toBe(true);
    expect(isAdminSubdomainHost('admin.localhost:3000')).toBe(true);
    expect(isAdminSubdomainHost('myapp.com')).toBe(false);
    expect(isAdminSubdomainHost('myadmin.com')).toBe(false);

    const sub = detectAdminPortalContext('admin.myapp.com', '/');
    expect(sub.isAdminPortal).toBe(true);
    expect(sub.mode).toBe('subdomain');
    expect(sub.rootDomain).toBe('myapp.com');
    expect(sub.isCustomDomain).toBe(true);
  });

  it('supports /admin and ?portal=admin fallback on preview hosts', () => {
    const previewPath = detectAdminPortalContext(
      'ais-dev-demo-123.asia-east1.run.app',
      '/admin'
    );
    expect(previewPath.isAdminPortal).toBe(true);
    expect(previewPath.mode).toBe('path');
    expect(previewPath.isPreviewHost).toBe(true);

    const previewQuery = detectAdminPortalContext(
      'ais-dev-demo-123.asia-east1.run.app',
      '/',
      '?portal=admin'
    );
    expect(previewQuery.isAdminPortal).toBe(true);
    expect(previewQuery.mode).toBe('query');

    const consumer = detectAdminPortalContext('myapp.com', '/workspace');
    expect(consumer.isAdminPortal).toBe(false);
    expect(consumer.mode).toBe('consumer');
  });

  it('builds admin.myapp.com on custom domains and /admin on preview URLs', () => {
    const customDest = buildAdminPortalUrl({
      currentOrigin: 'https://myapp.com',
      currentHostname: 'myapp.com',
    });
    expect(customDest.url).toBe('https://admin.myapp.com/');
    expect(customDest.external).toBe(true);
    expect(customDest.mode).toBe('subdomain');

    const previewDest = buildAdminPortalUrl({
      currentOrigin: 'https://ais-dev-demo.run.app',
      currentHostname: 'ais-dev-demo.run.app',
    });
    expect(previewDest.url).toBe('/admin');
    expect(previewDest.external).toBe(false);
    expect(previewDest.mode).toBe('path');

    const backToApp = buildConsumerAppUrl({
      currentOrigin: 'https://admin.myapp.com',
      currentHostname: 'admin.myapp.com',
    });
    expect(backToApp.url).toBe('https://myapp.com/');
    expect(backToApp.external).toBe(true);
  });

  it('normalizes custom root domains and validates safe banner URLs', () => {
    expect(normalizeRootDomainInput('https://admin.MyApp.com/path')).toBe('myapp.com');
    expect(normalizeRootDomainInput('www.jottinglabs.io')).toBe('jottinglabs.io');
    expect(normalizeRootDomainInput('not a domain')).toBe('');

    expect(validateSafeHttpUrl('https://status.myapp.com')).toBe(true);
    expect(validateSafeHttpUrl('/docs/maintenance')).toBe(true);
    expect(validateSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(validateSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(validateSafeHttpUrl('//evil.com')).toBe(false);

    expect(formatBytesCompact(512)).toBe('512 B');
    expect(formatBytesCompact(2.5 * 1024 * 1024)).toBe('2.50 MB');
  });
});

describe('adminStore security & telemetry', () => {
  beforeEach(() => {
    delete process.env.ADMIN_STEP_UP_PIN;
    resetAdminStoreForTests();
  });

  it('enforces one-time first-run PIN claim with scrypt verification and rejects second claim', () => {
    expect(getStepUpPinStatus()).toBe('unclaimed');
    const badClaim = claimFirstRunStepUpPin('123', 'owner@myapp.com');
    expect(badClaim.ok).toBe(false);

    const claimed = claimFirstRunStepUpPin('482910', 'owner@myapp.com');
    expect(claimed.ok).toBe(true);
    expect(getStepUpPinStatus()).toBe('claimed');

    // Second claim must be rejected (locked once claimed)
    const secondClaim = claimFirstRunStepUpPin('999999', 'attacker@myapp.com');
    expect(secondClaim.ok).toBe(false);

    expect(verifyStepUpPin('482910', 'owner@myapp.com').ok).toBe(true);
    expect(verifyStepUpPin('000000', 'owner@myapp.com').ok).toBe(false);
  });

  it('issues, verifies, and revokes short-lived signed elevation tokens', () => {
    const { token } = issueAdminElevationToken('owner@myapp.com', 'uid_123');
    expect(token.startsWith('jla_')).toBe(true);

    const verified = verifyAdminElevationToken(token, 'owner@myapp.com');
    expect(verified?.uid).toBe('uid_123');

    // Wrong email cannot reuse token
    expect(verifyAdminElevationToken(token, 'other@myapp.com')).toBeNull();

    // Tampered token fails signature check
    expect(verifyAdminElevationToken(`${token}x`, 'owner@myapp.com')).toBeNull();

    // Revoked token is rejected immediately
    revokeAdminElevationToken(token);
    expect(verifyAdminElevationToken(token, 'owner@myapp.com')).toBeNull();
  });

  it('classifies egress routes and appends audit logs chronologically', () => {
    expect(classifyRequestEgressCategory('/api/v1/canvas/sessions')).toBe('canvasApi');
    expect(classifyRequestEgressCategory('/api/ai/chat')).toBe('ai');
    expect(classifyRequestEgressCategory('/api/execute')).toBe('codeRunner');
    expect(classifyRequestEgressCategory('/api/profile')).toBe('authProfile');
    expect(classifyRequestEgressCategory('/api/documents/123')).toBe('documents');

    appendAdminAuditLog({
      actorEmail: 'owner@myapp.com',
      action: 'flag.toggled',
      category: 'controls',
      targetType: 'platform_config',
      targetId: 'codeRunner',
      summary: 'Disabled codeRunner flag',
    });
    const state = loadAdminState();
    expect(state.auditLogs.length).toBeGreaterThanOrEqual(1);
    expect(state.auditLogs[0].action).toBe('flag.toggled');
  });

  it('locks env-configured primary owner and supports dynamic admin grants', () => {
    const prevPrimary = process.env.PRIMARY_OWNER_EMAIL;
    try {
      process.env.PRIMARY_OWNER_EMAIL = 'primary@myapp.com';
      resetAdminStoreForTests();
      expect(getPrimaryOwnerEmail()).toBe('primary@myapp.com');
      expect(isGrantedAdminEmail('primary@myapp.com')).toBe(true);
      const blockedRevoke = revokeAdminEmail('primary@myapp.com');
      expect(blockedRevoke.ok).toBe(false);

      grantAdminEmail('ops-backup@myapp.com');
      expect(isGrantedAdminEmail('ops-backup@myapp.com')).toBe(true);

      const allowedRevoke = revokeAdminEmail('ops-backup@myapp.com');
      expect(allowedRevoke.ok).toBe(true);
      expect(isGrantedAdminEmail('ops-backup@myapp.com')).toBe(false);
    } finally {
      if (prevPrimary === undefined) delete process.env.PRIMARY_OWNER_EMAIL;
      else process.env.PRIMARY_OWNER_EMAIL = prevPrimary;
      resetAdminStoreForTests();
    }
  });
});
