import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ApiError } from '../api/client.ts'
import { confirmPasswordReset } from '../api/endpoints.ts'
import { AlertBanner } from '../components/AlertBanner.tsx'
import { AuthVisualPanel } from '../components/AuthVisualPanel.tsx'
import { ArrowLeftIcon, CheckIcon, KeyIcon } from '../components/Icons.tsx'
import { PasswordInput } from '../components/PasswordInput.tsx'
import { ThemeToggle } from '../components/ThemeToggle.tsx'
import { useToast } from '../context/useToast.ts'
import { usePageTitle } from '../hooks/usePageTitle.ts'
import {
  validateConfirmPassword,
  validateNewPassword,
} from '../utils/validation.ts'

export default function ResetPassword() {
  usePageTitle('Reset Password')
  const { pushToast } = useToast()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const [token, setToken] = useState(() => searchParams.get('token') ?? '')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<{
    token?: string | null
    password?: string | null
    confirmPassword?: string | null
  }>({})

  const pwChecks = [
    { label: '8+ characters', met: password.length >= 8 },
    { label: 'Contains a letter', met: /[a-zA-Z]/.test(password) },
    { label: 'Contains a number', met: /\d/.test(password) },
    {
      label: 'Passwords match',
      met: Boolean(confirmPassword) && password === confirmPassword,
    },
  ]

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)

    const tokenErr = token.trim() ? null : 'Reset token is required.'
    const passwordErr = validateNewPassword(password)
    const confirmErr = validateConfirmPassword(password, confirmPassword)
    setFieldErrors({
      token: tokenErr,
      password: passwordErr,
      confirmPassword: confirmErr,
    })

    if (tokenErr || passwordErr || confirmErr) return

    setSubmitting(true)
    try {
      const res = await confirmPasswordReset({
        token: token.trim(),
        password,
      })
      pushToast(
        'success',
        res.message ?? 'Password updated! Sign in with your new password.'
      )
      navigate('/login', { replace: true })
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not reset password. Please try again.'
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-split-shell">
      <AuthVisualPanel
        headline="Choose a strong new password."
        copy="Once updated, your previous reset link is invalidated immediately and your new password is stored with bcrypt hashing."
      />

      <main className="auth-form-side">
        <div className="auth-form-topbar">
          <Link to="/login" className="auth-back-link">
            <ArrowLeftIcon size={15} />
            <span>Back to Sign in</span>
          </Link>
          <ThemeToggle compact />
        </div>

        <div className="auth-form-container">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <span
              style={{
                width: 42,
                height: 42,
                borderRadius: 10,
                background: 'var(--accent-soft)',
                color: 'var(--accent)',
                border: '1px solid var(--accent-border)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <KeyIcon size={19} />
            </span>
            <div>
              <h2 className="auth-heading" style={{ fontSize: '1.5rem' }}>
                Reset password
              </h2>
              <p className="auth-subheading" style={{ marginTop: 2 }}>
                Paste your reset token and set a new password.
              </p>
            </div>
          </div>

          {error && <AlertBanner variant="error" message={error} />}

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <div className="form-group">
              <label htmlFor="reset-token" className="form-label">
                Reset token
              </label>
              <input
                id="reset-token"
                type="text"
                className={`input mono${fieldErrors.token ? ' is-invalid' : ''}`}
                placeholder="Paste the token from your reset link"
                value={token}
                aria-invalid={Boolean(fieldErrors.token)}
                onChange={(e) => {
                  setToken(e.target.value)
                  if (fieldErrors.token) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      token: e.target.value.trim()
                        ? null
                        : 'Reset token is required.',
                    }))
                  }
                }}
                required
              />
              {fieldErrors.token && (
                <span className="form-error">{fieldErrors.token}</span>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="reset-password" className="form-label">
                New password
              </label>
              <PasswordInput
                id="reset-password"
                value={password}
                placeholder="At least 8 characters"
                autoComplete="new-password"
                maxLength={72}
                invalid={Boolean(fieldErrors.password)}
                onChange={(next) => {
                  setPassword(next)
                  if (fieldErrors.password) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      password: validateNewPassword(next),
                      confirmPassword: confirmPassword
                        ? validateConfirmPassword(next, confirmPassword)
                        : prev.confirmPassword,
                    }))
                  }
                }}
                onBlur={() =>
                  setFieldErrors((prev) => ({
                    ...prev,
                    password: validateNewPassword(password),
                  }))
                }
                required
              />
              {fieldErrors.password && (
                <span className="form-error">{fieldErrors.password}</span>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="reset-confirm" className="form-label">
                Confirm new password
              </label>
              <PasswordInput
                id="reset-confirm"
                value={confirmPassword}
                placeholder="Re-enter your new password"
                autoComplete="new-password"
                maxLength={72}
                invalid={Boolean(fieldErrors.confirmPassword)}
                onChange={(next) => {
                  setConfirmPassword(next)
                  if (fieldErrors.confirmPassword) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      confirmPassword: validateConfirmPassword(password, next),
                    }))
                  }
                }}
                onBlur={() =>
                  setFieldErrors((prev) => ({
                    ...prev,
                    confirmPassword: validateConfirmPassword(
                      password,
                      confirmPassword
                    ),
                  }))
                }
                required
              />
              {fieldErrors.confirmPassword && (
                <span className="form-error">
                  {fieldErrors.confirmPassword}
                </span>
              )}

              <ul className="pw-req-list" aria-label="Password requirements">
                {pwChecks.map((check) => (
                  <li
                    key={check.label}
                    className={`pw-req-item${check.met ? ' is-met' : ''}`}
                  >
                    <span className="pw-req-dot" aria-hidden="true">
                      {check.met && <CheckIcon size={9} />}
                    </span>
                    <span>{check.label}</span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-lg btn-full"
              disabled={submitting}
            >
              {submitting && <span className="spinner" aria-hidden="true" />}
              <span>{submitting ? 'Updating password...' : 'Update password'}</span>
            </button>
          </form>

          <p className="auth-form-footer">
            Need a new link? <Link to="/forgot-password">Request reset</Link>
          </p>
        </div>

        <div className="auth-form-bottom-note">
          DevVista Account Security
        </div>
      </main>
    </div>
  )
}
