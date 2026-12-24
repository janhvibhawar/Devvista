import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ApiError } from '../api/client.ts'
import { AlertBanner } from '../components/AlertBanner.tsx'
import { CheckIcon, SparklesIcon } from '../components/Icons.tsx'
import { PublicLayout } from '../components/PublicLayout.tsx'
import { useAuth } from '../context/useAuth.ts'
import { useToast } from '../context/useToast.ts'
import { usePageTitle } from '../hooks/usePageTitle.ts'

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

  const redirectTo =
    (location.state as { from?: string } | null)?.from || '/dashboard'

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!email.trim() || !password) {
      setError('Please enter both your email and password.')
      return
    }

    setSubmitting(true)
    try {
      await login(email.trim(), password)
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
                  className="input"
                  placeholder="you@example.com"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="login-password" className="form-label">
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  className="input"
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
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
