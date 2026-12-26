import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ApiError } from '../api/client.ts'
import { AlertBanner } from '../components/AlertBanner.tsx'
import { CheckIcon, SparklesIcon } from '../components/Icons.tsx'
import { PublicLayout } from '../components/PublicLayout.tsx'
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

    if (emailErr || passwordErr) {
      return
    }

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
    <PublicLayout>
      <div className="auth-page">
        <div className="auth-split">
          <aside className="auth-showcase">
            <div>
              <span className="auth-showcase-eyebrow">
                <SparklesIcon size={13} />
                GitHub → AI → LinkedIn &amp; X
              </span>
              <h1>Showcase real engineering work effortlessly.</h1>
              <p>
                Connect your repositories, generate tailored social posts and
                branded project cards, schedule releases, and publish a clean
                recruiter-ready developer portfolio.
              </p>
            </div>

            <ul className="auth-feature-list">
              <li className="auth-feature-item">
                <span className="auth-feature-check">
                  <CheckIcon size={12} />
                </span>
                <span>Grounded in real GitHub commits &amp; languages</span>
              </li>
              <li className="auth-feature-item">
                <span className="auth-feature-check">
                  <CheckIcon size={12} />
                </span>
                <span>Manual review &amp; optional automatic publishing</span>
              </li>
              <li className="auth-feature-item">
                <span className="auth-feature-check">
                  <CheckIcon size={12} />
                </span>
                <span>Server-side scheduling for LinkedIn &amp; X</span>
              </li>
            </ul>
          </aside>

          <section className="auth-form-panel">
            <div>
              <h2 className="auth-form-title">Sign in</h2>
              <p className="auth-form-subtitle">
                Access your DevVista workspace and drafts.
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
                <label htmlFor="login-password" className="form-label">
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  className={`input${fieldErrors.password ? ' is-invalid' : ''}`}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  value={password}
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
                  onChange={(e) => {
                    setPassword(e.target.value)
                    if (fieldErrors.password) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        password: validateLoginPassword(e.target.value),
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

            <p className="auth-footer-text">
              New to DevVista? <Link to="/register">Create an account</Link>
            </p>
          </section>
        </div>
      </div>
    </PublicLayout>
  )
}
