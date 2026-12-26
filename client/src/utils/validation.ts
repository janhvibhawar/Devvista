// Practical RFC-compliant email format check (requires valid domain & >=2-char TLD)
const EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/

const SLUG_REGEX = /^[a-z0-9_-]{3,30}$/

export const validateEmail = (raw: string): string | null => {
  const email = raw.trim()
  if (!email) return 'Email address is required.'
  if (email.length > 254) return 'Email address must be 254 characters or fewer.'
  if (email.includes('..')) return 'Please enter a valid email address.'
  if (!EMAIL_REGEX.test(email)) return 'Please enter a valid email address (e.g. name@example.com).'

  const parts = email.split('@')
  const domain = parts[1] ?? ''
  const tld = domain.split('.').pop() ?? ''
  if (tld.length < 2 || !/^[a-zA-Z]+$/.test(tld)) {
    return 'Please enter a valid email domain (e.g. .com, .org, .in).'
  }

  return null
}

export const validateName = (raw: string): string | null => {
  const name = raw.trim()
  if (!name) return 'Full name is required.'
  if (name.length < 2) return 'Full name must be at least 2 characters.'
  if (name.length > 80) return 'Full name must be 80 characters or fewer.'
  if (!/[a-zA-Z]/.test(name)) return 'Full name must contain letters.'
  return null
}

export const validateNewPassword = (password: string): string | null => {
  if (!password) return 'Password is required.'
  if (password.length < 8) return 'Password must be at least 8 characters long.'
  if (password.length > 72) return 'Password must be 72 characters or fewer.'
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
    return 'Password must include at least one letter and one number.'
  }
  return null
}

export const validateLoginPassword = (password: string): string | null => {
  if (!password) return 'Password is required.'
  return null
}

export const validateConfirmPassword = (
  password: string,
  confirmPassword: string
): string | null => {
  if (!confirmPassword) return 'Please confirm your password.'
  if (password !== confirmPassword) return 'Passwords do not match.'
  return null
}

export const validateProfileSlug = (raw: string): string | null => {
  const cleaned = raw.trim().toLowerCase()
  if (!cleaned) return null
  if (!SLUG_REGEX.test(cleaned)) {
    return 'Handle must be 3–30 characters using lowercase letters, numbers, hyphens, or underscores.'
  }
  return null
}

export const validateBio = (raw: string): string | null => {
  if (raw.trim().length > 300) {
    return 'Bio must be 300 characters or fewer.'
  }
  return null
}
