import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../api/client.ts'
import { requestPasswordReset } from '../api/endpoints.ts'
import { AlertBanner } from '../components/AlertBanner.tsx'
import { AuthVisualPanel } from '../components/AuthVisualPanel.tsx'
import { ArrowLeftIcon, KeyIcon } from '../components/Icons.tsx'
import { ThemeToggle } from '../components/ThemeToggle.tsx'
import { useToast } from '../context/useToast.ts'
import { usePageTitle } from '../hooks/usePageTitle.ts'
import { validateEmail } from '../utils/validation.ts'

export default function ForgotPassword() {
  usePageTitle('Forgot Password')
  const { pushToast } = useToast()

  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [resultMessage, setResultMessage] = useState<string | null>(null)
  const [smtpConfigured, setSmtpConfigured] = useState<boolean | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setResultMessage(null)

    const validationErr = validateEmail(email)
    setEmailError(validationErr)
    if (validationErr) return

    setSubmitting(true)
    try {
      const res = await requestPasswordReset(email.trim().toLowerCase())
      setSmtpConfigured(Boolean(res.emailDeliveryConfigured && res.emailSent))
      setResultMessage(
        res.message ??
          'If an account exists for that email, a reset link has been generated.'
      )
      pushToast('info', 'Password reset request processed.')
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to reach the server. Make sure the backend is running.'
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-split-shell">
      <AuthVisualPanel
        headline="Secure account recovery built for developers."
        copy="Reset tokens are cryptographically random, SHA-256 hashed at rest in MongoDB, and automatically expire after 15 minutes."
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
                Forgot password?
              </h2>
              <p className="auth-subheading" style={{ marginTop: 2 }}>
                Enter your email to generate a one-time reset link.
              </p>
            </div>
          </div>

          {error && <AlertBanner variant="error" message={error} />}

          {resultMessage && (
            <AlertBanner
              variant={smtpConfigured ? 'success' : 'info'}
              title={
                smtpConfigured
                  ? 'Check your email'
                  : 'Reset link generated (local mode)'
              }
              message={resultMessage}
              action={
                <Link to="/reset-password" className="btn btn-secondary btn-sm">
                  Enter token
                </Link>
              }
            />
          )}

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <div className="form-group">
              <label htmlFor="forgot-email" className="form-label">
                Registered email address
              </label>
              <input
                id="forgot-email"
                type="email"
                className={`input${emailError ? ' is-invalid' : ''}`}
                placeholder="you@example.com"
                autoComplete="email"
                value={email}
                aria-invalid={Boolean(emailError)}
                aria-describedby={emailError ? 'forgot-email-error' : undefined}
                onChange={(e) => {
                  setEmail(e.target.value)
                  if (emailError) setEmailError(validateEmail(e.target.value))
                }}
                onBlur={() => setEmailError(validateEmail(email))}
                required
              />
              {emailError && (
                <span id="forgot-email-error" className="form-error">
                  {emailError}
                </span>
              )}
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-lg btn-full"
              disabled={submitting}
            >
              {submitting && <span className="spinner" aria-hidden="true" />}
              <span>
                {submitting ? 'Generating reset link...' : 'Request reset link'}
              </span>
            </button>
          </form>

          <p className="auth-form-footer">
            Already have a reset token?{' '}
            <Link to="/reset-password">Reset password</Link>
          </p>
        </div>

        <div className="auth-form-bottom-note">
          One-time SHA-256 tokens expire automatically after 15 minutes
        </div>
      </main>
    </div>
  )
}
