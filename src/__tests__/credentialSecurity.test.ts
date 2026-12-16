import { describe, it, expect } from 'vitest';
import { validateEmailAddress, validateStrongPassword } from '../utils/credentialSecurity';

describe('credentialSecurity standard protocols', () => {
  it('validates email syntax, normalizes case, and rejects same email or malformed input', () => {
    expect(validateEmailAddress('  Alice.Dev@Example.COM ', 'bob@example.com')).toEqual({
      valid: true,
      normalized: 'alice.dev@example.com',
    });

    const sameEmail = validateEmailAddress('alice@example.com', 'ALICE@example.com');
    expect(sameEmail.valid).toBe(false);
    expect(sameEmail.error).toMatch(/different/i);

    expect(validateEmailAddress('bad..dots@example.com').valid).toBe(false);
    expect(validateEmailAddress('missing-tld@localhost').valid).toBe(false);
    expect(validateEmailAddress('space user@example.com').valid).toBe(false);
  });

  it('detects common email domain typos and offers correction suggestions', () => {
    const res = validateEmailAddress('alice.dev@gmal.com', 'alice.dev@gmail.com');
    expect(res.valid).toBe(true);
    expect(res.typoSuggestion).toBe('alice.dev@gmail.com');
  });

  it('enforces strong password policy, rejects reuse, common passwords, and email inclusion', () => {
    const weak = validateStrongPassword('simplepass', {
      currentPassword: 'OldPassword1!',
      currentEmail: 'alice.dev@gmail.com',
    });
    expect(weak.valid).toBe(false);

    const common = validateStrongPassword('Password123!', {
      currentPassword: 'OldPassword1!',
      currentEmail: 'alice.dev@gmail.com',
    });
    expect(common.valid).toBe(false);
    expect(common.error).toMatch(/common/i);

    const includesEmail = validateStrongPassword('Alice.Dev#2026!', {
      currentPassword: 'OldPassword1!',
      currentEmail: 'alice.dev@gmail.com',
    });
    expect(includesEmail.valid).toBe(false);
    expect(includesEmail.error).toMatch(/email/i);

    const reused = validateStrongPassword('Str0ng!Pass#99', {
      currentPassword: 'Str0ng!Pass#99',
      currentEmail: 'alice.dev@gmail.com',
    });
    expect(reused.valid).toBe(false);
    expect(reused.error).toMatch(/different/i);

    const strong = validateStrongPassword('N3w!Vault#Pass99', {
      currentPassword: 'Str0ng!Pass#99',
      currentEmail: 'alice.dev@gmail.com',
    });
    expect(strong.valid).toBe(true);
    expect(strong.score).toBe(4);
    expect(strong.strengthLabel).toBe('Strong');
  });
});
