import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ApiError } from '../api/client.ts'
import { AlertBanner } from '../components/AlertBanner.tsx'
import { CheckIcon, SparklesIcon } from '../components/Icons.tsx'
import { PublicLayout } from '../components/PublicLayout.tsx'
import { useAuth } from '../context/useAuth.ts'
import { useToast } from '../context/useToast.ts'
import { usePageTitle } from '../hooks/usePageTitle.ts'

export default function Register() {
  usePageTitle('Create Account')
  const { register } = useAuth()
  const { pushToast } = useToast()
  const navigate = useNavigate()

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!name.trim() || !email.trim() || !password) {
      setError('Please fill in your name, email, and password.')
      return
    }

    if (password.length < 6) {
      setError('Password should be at least 6 characters long.')
      return
    }

    setSubmitting(true)
    try {
      await register(name.trim(), email.trim(), password)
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
                  className="input"
                  placeholder="Alex Rivera"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="register-email" className="form-label">
                  Email address
                </label>
                <input
                  id="register-email"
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
                <label htmlFor="register-password" className="form-label">
                  Password
                </label>
                <input
                  id="register-password"
                  type="password"
                  className="input"
                  placeholder="At least 6 characters"
                  autoComplete="new-password"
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
