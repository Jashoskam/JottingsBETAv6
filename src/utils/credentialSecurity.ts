/**
 * Shared credential validation & standard security protocol helpers
 * Used by both frontend Profile Security forms and backend Express routes.
 */

export interface EmailValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
  typoSuggestion?: string;
}

export interface PasswordRuleCheck {
  id: string;
  label: string;
  passed: boolean;
}

export interface PasswordValidationResult {
  valid: boolean;
  score: 0 | 1 | 2 | 3 | 4;
  strengthLabel: 'Weak' | 'Fair' | 'Good' | 'Strong';
  rules: PasswordRuleCheck[];
  error?: string;
}

// Strict RFC-aligned email format (disallows spaces, consecutive dots, missing TLD, or leading/trailing dots)
const STRICT_EMAIL_REGEX =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

const COMMON_DOMAIN_TYPOS: Record<string, string> = {
  'gmal.com': 'gmail.com',
  'gmial.com': 'gmail.com',
  'gmaill.com': 'gmail.com',
  'gmali.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmail.cm': 'gmail.com',
  'gmail.om': 'gmail.com',
  'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com',
  'yahoo.con': 'yahoo.com',
  'outlok.com': 'outlook.com',
  'outllok.com': 'outlook.com',
  'outlook.con': 'outlook.com',
  'hotmial.com': 'hotmail.com',
  'hotmal.com': 'hotmail.com',
  'hotmail.con': 'hotmail.com',
  'icoud.com': 'icloud.com',
  'iclould.com': 'icloud.com',
  'protonmial.com': 'protonmail.com',
};

const COMMON_WEAK_PASSWORDS = new Set([
  'password',
  'password1',
  'password123',
  'password123!',
  'p@ssw0rd',
  'p@ssword1',
  'qwerty123',
  'qwerty123!',
  'admin123',
  'admin@123',
  'welcome1',
  'welcome123!',
  'letmein123',
  '12345678',
  '123456789',
  '1234567890',
  'iloveyou1!',
  'changeme1!',
]);

export function validateEmailAddress(
  rawEmail: string,
  currentEmail?: string
): EmailValidationResult {
  const normalized = (rawEmail || '').trim().toLowerCase();

  if (!normalized) {
    return { valid: false, normalized, error: 'Enter a new email address.' };
  }
  if (normalized.length > 254) {
    return { valid: false, normalized, error: 'Email address exceeds maximum length (254 characters).' };
  }
  if (/\s/.test(normalized) || normalized.includes('..')) {
    return { valid: false, normalized, error: 'Email address contains invalid spaces or consecutive dots.' };
  }
  if (!STRICT_EMAIL_REGEX.test(normalized)) {
    return { valid: false, normalized, error: 'Enter a valid email address (e.g., name@domain.com).' };
  }

  const [localPart, domain] = normalized.split('@');
  if (!localPart || localPart.length > 64 || localPart.startsWith('.') || localPart.endsWith('.')) {
    return { valid: false, normalized, error: 'Invalid email username before the @ symbol.' };
  }

  const tld = domain.split('.').pop() || '';
  if (tld.length < 2 || !/^[a-z]{2,24}$/i.test(tld)) {
    return { valid: false, normalized, error: 'Email domain must end with a valid top-level domain.' };
  }

  if (currentEmail && normalized === currentEmail.trim().toLowerCase()) {
    return {
      valid: false,
      normalized,
      error: 'New email address must be different from your current email.',
    };
  }

  const typoDomain = COMMON_DOMAIN_TYPOS[domain];
  if (typoDomain) {
    const suggestion = `${localPart}@${typoDomain}`;
    return {
      valid: true,
      normalized,
      typoSuggestion: suggestion,
    };
  }

  return { valid: true, normalized };
}

export function validateStrongPassword(
  newPassword: string,
  options?: {
    currentPassword?: string;
    currentEmail?: string;
  }
): PasswordValidationResult {
  const pwd = newPassword || '';
  const lowerPwd = pwd.toLowerCase();
  const emailLocalPart = (options?.currentEmail || '')
    .trim()
    .toLowerCase()
    .split('@')[0];

  const hasMinLength = pwd.length >= 8;
  const hasMaxLength = pwd.length <= 128;
  const hasUppercase = /[A-Z]/.test(pwd);
  const hasLowercase = /[a-z]/.test(pwd);
  const hasNumber = /[0-9]/.test(pwd);
  const hasSpecial = /[^A-Za-z0-9\s]/.test(pwd);
  const notCommonWeak = !COMMON_WEAK_PASSWORDS.has(lowerPwd);
  const notContainsEmail =
    !emailLocalPart || emailLocalPart.length < 4 || !lowerPwd.includes(emailLocalPart);
  const differsFromCurrent =
    !options?.currentPassword || pwd !== options.currentPassword;

  const rules: PasswordRuleCheck[] = [
    { id: 'length', label: 'At least 8 characters', passed: hasMinLength && hasMaxLength },
    { id: 'upper', label: 'At least one uppercase letter (A-Z)', passed: hasUppercase },
    { id: 'lower', label: 'At least one lowercase letter (a-z)', passed: hasLowercase },
    { id: 'number', label: 'At least one number (0-9)', passed: hasNumber },
    { id: 'special', label: 'At least one special character (!@#$...)', passed: hasSpecial },
    { id: 'not-common', label: 'Not a commonly breached password', passed: notCommonWeak },
    { id: 'not-email', label: 'Does not contain your email username', passed: notContainsEmail },
  ];

  if (options?.currentPassword !== undefined) {
    rules.push({
      id: 'not-reused',
      label: 'Different from your current password',
      passed: differsFromCurrent,
    });
  }

  let rawScore = 0;
  if (hasMinLength) rawScore += 1;
  if (pwd.length >= 12) rawScore += 1;
  if (hasUppercase && hasLowercase) rawScore += 1;
  if (hasNumber && hasSpecial) rawScore += 1;
  if (!notCommonWeak || !notContainsEmail) rawScore = Math.min(rawScore, 1);

  const score = Math.max(0, Math.min(4, rawScore)) as 0 | 1 | 2 | 3 | 4;
  const strengthLabel: PasswordValidationResult['strengthLabel'] =
    score <= 1 ? 'Weak' : score === 2 ? 'Fair' : score === 3 ? 'Good' : 'Strong';

  const firstFailed = rules.find((r) => !r.passed);
  const valid = !firstFailed;

  let error: string | undefined;
  if (!valid) {
    if (!hasMinLength) error = 'New password must be at least 8 characters long.';
    else if (!hasMaxLength) error = 'New password must be at most 128 characters long.';
    else if (!hasUppercase || !hasLowercase || !hasNumber || !hasSpecial) {
      error =
        'Password must include uppercase, lowercase, a number, and a special character.';
    } else if (!notCommonWeak) {
      error = 'That password is too common. Choose a stronger, unique password.';
    } else if (!notContainsEmail) {
      error = 'Password must not contain your email address username.';
    } else if (!differsFromCurrent) {
      error = 'New password must be different from your current password.';
    }
  }

  return { valid, score, strengthLabel, rules, error };
}
