import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ApiError } from '../api/client.ts'
import { AlertBanner } from '../components/AlertBanner.tsx'
import { AuthVisualPanel } from '../components/AuthVisualPanel.tsx'
import { ArrowLeftIcon } from '../components/Icons.tsx'
import { PasswordInput } from '../components/PasswordInput.tsx'
import { ThemeToggle } from '../components/ThemeToggle.tsx'
import { useAuth } from '../context/useAuth.ts'
import { useToast } from '../context/useToast.ts'
import { usePageTitle } from '../hooks/usePageTitle.ts'
import {
  validateEmail,
  validateLoginPassword,
} from '../utils/validation.ts'

export default function Login() {
  usePageTitle('Sign In')
  const { login } = useAuth()
  const { pushToast } = useToast()
  const navigate = useNavigate()
  const location = useLocation()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string | null
    password?: string | null
  }>({})

  const redirectTo =
    (location.state as { from?: string } | null)?.from || '/dashboard'

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)

    const emailErr = validateEmail(email)
    const passwordErr = validateLoginPassword(password)
    setFieldErrors({ email: emailErr, password: passwordErr })

    if (emailErr || passwordErr) return

    setSubmitting(true)
    try {
      await login(email.trim().toLowerCase(), password)
      pushToast('success', 'Welcome back to DevVista!')
      navigate(redirectTo, { replace: true })
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
      } else {
        setError('Unable to reach the server. Make sure the backend is running.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-split-shell">
      <AuthVisualPanel
        headline="Turn daily commits into a standout online presence."
        copy="Connect GitHub, generate tailored LinkedIn & X updates with branded project cards, schedule releases, and showcase your real engineering work."
      />

      <main className="auth-form-side">
        <div className="auth-form-topbar">
          <Link to="/" className="auth-back-link">
            <ArrowLeftIcon size={15} />
            <span>Back to Explore</span>
          </Link>
          <ThemeToggle compact />
        </div>

        <div className="auth-form-container">
          <div>
            <h2 className="auth-heading">Welcome back</h2>
            <p className="auth-subheading">
              Sign in to manage your projects, drafts, and scheduled posts.
            </p>
          </div>

          {error && <AlertBanner variant="error" message={error} />}

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <div className="form-group">
              <label htmlFor="login-email" className="form-label">
                Email address
              </label>
              <input
                id="login-email"
                type="email"
                className={`input${fieldErrors.email ? ' is-invalid' : ''}`}
                placeholder="you@example.com"
                autoComplete="email"
                value={email}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
                onChange={(e) => {
                  setEmail(e.target.value)
                  if (fieldErrors.email) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      email: validateEmail(e.target.value),
                    }))
                  }
                }}
                onBlur={() =>
                  setFieldErrors((prev) => ({
                    ...prev,
                    email: validateEmail(email),
                  }))
                }
                required
              />
              {fieldErrors.email && (
                <span id="login-email-error" className="form-error">
                  {fieldErrors.email}
                </span>
              )}
            </div>

            <div className="form-group">
              <div className="auth-label-row">
                <label htmlFor="login-password" className="form-label">
                  Password
                </label>
                <Link to="/forgot-password" className="auth-inline-link">
                  Forgot password?
                </Link>
              </div>
              <PasswordInput
                id="login-password"
                value={password}
                placeholder="Enter your password"
                autoComplete="current-password"
                invalid={Boolean(fieldErrors.password)}
                describedBy={
                  fieldErrors.password ? 'login-password-error' : undefined
                }
                onChange={(next) => {
                  setPassword(next)
                  if (fieldErrors.password) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      password: validateLoginPassword(next),
                    }))
                  }
                }}
                onBlur={() =>
                  setFieldErrors((prev) => ({
                    ...prev,
                    password: validateLoginPassword(password),
                  }))
                }
                required
              />
              {fieldErrors.password && (
                <span id="login-password-error" className="form-error">
                  {fieldErrors.password}
                </span>
              )}
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-lg btn-full"
              disabled={submitting}
            >
              {submitting && <span className="spinner" aria-hidden="true" />}
              <span>{submitting ? 'Signing in...' : 'Sign in'}</span>
            </button>
          </form>

          <p className="auth-form-footer">
            Don&apos;t have an account? <Link to="/register">Create one</Link>
          </p>
        </div>

        <div className="auth-form-bottom-note">
          Protected with bcrypt hashing &amp; JWT authentication
        </div>
      </main>
    </div>
  )
}
