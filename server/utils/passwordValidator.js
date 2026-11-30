/**
 * Strict Password Policy Validator
 * Enforces:
 * - Minimum 8 characters
 * - At least one uppercase letter (A-Z)
 * - At least one lowercase letter (a-z)
 * - At least one digit (0-9)
 * - At least one special symbol (e.g. @, #, !, $, %, &, *)
 */
export const validateStrongPassword = (password) => {
  if (!password || typeof password !== 'string') {
    return {
      valid: false,
      message: 'Password is required.'
    };
  }

  if (password.length < 8) {
    return {
      valid: false,
      message: 'Password must be at least 8 characters long.'
    };
  }

  if (!/[A-Z]/.test(password)) {
    return {
      valid: false,
      message: 'Password must include at least one uppercase (Capital) letter (A-Z).'
    };
  }

  if (!/[a-z]/.test(password)) {
    return {
      valid: false,
      message: 'Password must include at least one lowercase (Small) letter (a-z).'
    };
  }

  if (!/[0-9]/.test(password)) {
    return {
      valid: false,
      message: 'Password must include at least one number (0-9).'
    };
  }

  if (!/[^A-Za-z0-9\s]/.test(password)) {
    return {
      valid: false,
      message: 'Password must include at least one special symbol (e.g. @, #, !, $, %).'
    };
  }

  return { valid: true, message: 'Strong password verified.' };
};
