export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

/**
 * University password complexity policy validator (US34):
 * Requires minimum 8 characters, at least one letter, and at least one digit.
 */
export function validatePasswordPolicy(password) {
  if (typeof password !== 'string') {
    return {
      valid: false,
      reason: 'Password must be a valid string.',
    };
  }

  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      reason: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long and include both letters and digits.`,
    };
  }

  if (password.length > MAX_PASSWORD_LENGTH) {
    return {
      valid: false,
      reason: `Password must not exceed ${MAX_PASSWORD_LENGTH} characters.`,
    };
  }

  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return {
      valid: false,
      reason: 'Password must contain at least one letter and at least one digit.',
    };
  }

  return {
    valid: true,
    reason: null,
  };
}

/**
 * Defends exported CSV reports against OWASP Formula Injection (=, +, -, @, \t, \r)
 * and applies RFC-4180 CSV escaping.
 */
export function sanitizeCsvCell(rawValue) {
  if (rawValue === null || rawValue === undefined) {
    return '';
  }

  if (typeof rawValue === 'number' || typeof rawValue === 'boolean') {
    return String(rawValue);
  }

  let str = String(rawValue);

  // Neutralize spreadsheet formula prefixes unless the string is a plain negative number
  if (/^[=+\-@\t\r]/.test(str) && !/^-\d+(\.\d+)?$/.test(str.trim())) {
    str = `'${str}`;
  }

  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

export function formatCsvRow(cells = []) {
  return cells.map((cell) => sanitizeCsvCell(cell)).join(',');
}
