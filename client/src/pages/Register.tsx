import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ApiError } from '../api/client.ts'
import { AlertBanner } from '../components/AlertBanner.tsx'
import { AuthVisualPanel } from '../components/AuthVisualPanel.tsx'
import { ArrowLeftIcon, CheckIcon } from '../components/Icons.tsx'
import { PasswordInput } from '../components/PasswordInput.tsx'
import { ThemeToggle } from '../components/ThemeToggle.tsx'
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
    <div className="auth-split-shell">
      <AuthVisualPanel
        headline="Showcase real engineering, without the manual copywriting."
        copy="Sync your repositories in seconds, keep full manual approval or enable automated publishing, and share a recruiter-ready portfolio link."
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
            <h2 className="auth-heading">Create your account</h2>
            <p className="auth-subheading">
              Start building your DevVista developer showcase in minutes.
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
              </label>
              <PasswordInput
                id="register-password"
                value={password}
                placeholder="Create a strong password"
                autoComplete="new-password"
                maxLength={72}
                invalid={Boolean(fieldErrors.password)}
                describedBy={
                  fieldErrors.password ? 'register-password-error' : undefined
                }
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
                <span id="register-password-error" className="form-error">
                  {fieldErrors.password}
                </span>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="register-confirm" className="form-label">
                Confirm password
              </label>
              <PasswordInput
                id="register-confirm"
                value={confirmPassword}
                placeholder="Re-enter your password"
                autoComplete="new-password"
                maxLength={72}
                invalid={Boolean(fieldErrors.confirmPassword)}
                describedBy={
                  fieldErrors.confirmPassword
                    ? 'register-confirm-error'
                    : undefined
                }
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
                <span id="register-confirm-error" className="form-error">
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
              <span>
                {submitting ? 'Creating account...' : 'Create account'}
              </span>
            </button>
          </form>

          <p className="auth-form-footer">
            Already have an account? <Link to="/login">Sign in</Link>
          </p>
        </div>

        <div className="auth-form-bottom-note">
          Public profiles never expose private repositories, emails, or tokens
        </div>
      </main>
    </div>
  )
}
