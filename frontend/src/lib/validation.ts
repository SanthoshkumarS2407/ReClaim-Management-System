const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[+\d\s().-]{6,25}$/;

export const validateEmailField = (email: string): string | null => {
  const trimmed = email.trim();
  if (!trimmed) return 'Email address is required.';
  if (!EMAIL_REGEX.test(trimmed) || trimmed.length > 254) {
    return 'Please enter a valid email address.';
  }
  return null;
};

export const validateFullNameField = (fullName: string): string | null => {
  const trimmed = fullName.trim();
  if (!trimmed) return 'Full name is required.';
  if (trimmed.length < 2 || trimmed.length > 100) {
    return 'Full name must be between 2 and 100 characters.';
  }
  return null;
};

export const validateOptionalPhoneField = (phone: string): string | null => {
  const trimmed = phone.trim();
  if (!trimmed) return null;
  if (!PHONE_REGEX.test(trimmed)) {
    return 'Enter a valid phone number (6-25 digits/symbols).';
  }
  return null;
};

export const validatePasswordStrength = (password: string): string | null => {
  if (!password) return 'Password is required.';
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (password.length > 128) return 'Password must be at most 128 characters.';
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password)) {
    return 'Password must include uppercase, lowercase, and a number.';
  }
  return null;
};

export const validatePasswordRequired = (password: string): string | null => {
  if (!password) return 'Password is required.';
  return null;
};
