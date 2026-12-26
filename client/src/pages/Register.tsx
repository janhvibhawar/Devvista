import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ApiError } from '../api/client.ts'
import { AlertBanner } from '../components/AlertBanner.tsx'
import { CheckIcon, SparklesIcon } from '../components/Icons.tsx'
import { PublicLayout } from '../components/PublicLayout.tsx'
import { useAuth } from '../context/useAuth.ts'
import { useToast } from '../context/useToast.ts'
import { usePageTitle } from '../hooks/usePageTitle.ts'
import {
  validateConfirmPassword,
  validateEmail,
  validateName,
  validateNewPassword,
} from '../utils/validation.ts'

export default function Register() {
  usePageTitle('Create Account')
  const { register } = useAuth()
  const { pushToast } = useToast()
  const navigate = useNavigate()

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string | null
    email?: string | null
    password?: string | null
    confirmPassword?: string | null
  }>({})

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)

    const nextErrors = {
      name: validateName(name),
      email: validateEmail(email),
      password: validateNewPassword(password),
      confirmPassword: validateConfirmPassword(password, confirmPassword),
    }
    setFieldErrors(nextErrors)

    if (
      nextErrors.name ||
      nextErrors.email ||
      nextErrors.password ||
      nextErrors.confirmPassword
    ) {
      return
    }

    setSubmitting(true)
    try {
      await register(name.trim(), email.trim().toLowerCase(), password)
      pushToast('success', 'Account created! You are now signed in.')
      navigate('/dashboard', { replace: true })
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
                Developer Portfolio Platform
              </span>
              <h1>Turn commits into your next opportunity.</h1>
              <p>
                Create your developer account to connect GitHub, LinkedIn, and
                X. Keep full control over which repositories appear publicly and
                how every post is reviewed.
              </p>
            </div>

            <ul className="auth-feature-list">
              <li className="auth-feature-item">
                <span className="auth-feature-check">
                  <CheckIcon size={12} />
                </span>
                <span>Auto-generated 1200×630 PNG project cards</span>
              </li>
              <li className="auth-feature-item">
                <span className="auth-feature-check">
                  <CheckIcon size={12} />
                </span>
                <span>Separate status tracking &amp; retry per platform</span>
              </li>
              <li className="auth-feature-item">
                <span className="auth-feature-check">
                  <CheckIcon size={12} />
                </span>
                <span>Shareable public profile with zero login required</span>
              </li>
            </ul>
          </aside>

          <section className="auth-form-panel">
            <div>
              <h2 className="auth-form-title">Create your account</h2>
              <p className="auth-form-subtitle">
                Start showcasing your projects in minutes.
              </p>
            </div>

            {error && <AlertBanner variant="error" message={error} />}

            <form className="auth-form" onSubmit={handleSubmit} noValidate>
              <div className="form-group">
                <label htmlFor="register-name" className="form-label">
                  Full name
                </label>
                <input
                  id="register-name"
                  type="text"
                  className={`input${fieldErrors.name ? ' is-invalid' : ''}`}
                  placeholder="Alex Rivera"
                  autoComplete="name"
                  value={name}
                  maxLength={80}
                  aria-invalid={Boolean(fieldErrors.name)}
                  aria-describedby={fieldErrors.name ? 'register-name-error' : undefined}
                  onChange={(e) => {
                    setName(e.target.value)
                    if (fieldErrors.name) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        name: validateName(e.target.value),
                      }))
                    }
                  }}
                  onBlur={() =>
                    setFieldErrors((prev) => ({
                      ...prev,
                      name: validateName(name),
                    }))
                  }
                  required
                />
                {fieldErrors.name && (
                  <span id="register-name-error" className="form-error">
                    {fieldErrors.name}
                  </span>
                )}
              </div>

              <div className="form-group">
                <label htmlFor="register-email" className="form-label">
                  Email address
                </label>
                <input
                  id="register-email"
                  type="email"
                  className={`input${fieldErrors.email ? ' is-invalid' : ''}`}
                  placeholder="you@example.com"
                  autoComplete="email"
                  value={email}
                  maxLength={254}
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? 'register-email-error' : undefined}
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
                  <span id="register-email-error" className="form-error">
                    {fieldErrors.email}
                  </span>
                )}
              </div>

              <div className="form-group">
                <label htmlFor="register-password" className="form-label">
                  Password
                  <span className="form-hint">8+ chars, letter &amp; number</span>
                </label>
                <input
                  id="register-password"
                  type="password"
                  className={`input${fieldErrors.password ? ' is-invalid' : ''}`}
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                  value={password}
                  maxLength={72}
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? 'register-password-error' : undefined}
                  onChange={(e) => {
                    const nextPass = e.target.value
                    setPassword(nextPass)
                    if (fieldErrors.password) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        password: validateNewPassword(nextPass),
                        confirmPassword: confirmPassword
                          ? validateConfirmPassword(nextPass, confirmPassword)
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
                  <span id="register-password-error" className="form-error">
                    {fieldErrors.password}
                  </span>
                )}
              </div>

              <div className="form-group">
                <label htmlFor="register-confirm" className="form-label">
                  Confirm password
                </label>
                <input
                  id="register-confirm"
                  type="password"
                  className={`input${fieldErrors.confirmPassword ? ' is-invalid' : ''}`}
                  placeholder="Re-enter your password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  maxLength={72}
                  aria-invalid={Boolean(fieldErrors.confirmPassword)}
                  aria-describedby={fieldErrors.confirmPassword ? 'register-confirm-error' : undefined}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value)
                    if (fieldErrors.confirmPassword) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        confirmPassword: validateConfirmPassword(
                          password,
                          e.target.value
                        ),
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
                  <span id="register-confirm-error" className="form-error">
                    {fieldErrors.confirmPassword}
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
                  {submitting ? 'Creating account...' : 'Create account'}
                </span>
              </button>
            </form>

            <p className="auth-footer-text">
              Already have an account? <Link to="/login">Sign in</Link>
            </p>
          </section>
        </div>
      </div>
    </PublicLayout>
  )
}
