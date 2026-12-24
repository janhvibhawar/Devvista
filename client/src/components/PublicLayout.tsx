import type { ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { useAuth } from '../context/useAuth.ts'
import { BrandLogoIcon } from './Icons.tsx'
import { ThemeToggle } from './ThemeToggle.tsx'

export function PublicLayout({ children }: { children: ReactNode }) {
  const { isAuthenticated, user } = useAuth()

  return (
    <div className="public-shell">
      <header className="public-navbar">
        <div className="public-navbar-inner">
          <Link to="/" className="brand-link">
            <span className="brand-mark">
              <BrandLogoIcon size={18} />
            </span>
            <span>DevVista</span>
          </Link>

          <nav className="public-nav-links" aria-label="Primary navigation">
            <NavLink to="/" end className="public-nav-link hide-mobile">
              Explore
            </NavLink>
            <ThemeToggle compact />
            {isAuthenticated ? (
              <>
                <Link to="/projects" className="public-nav-link hide-mobile">
                  My Projects
                </Link>
                <Link to="/dashboard" className="btn btn-primary btn-sm">
                  Dashboard{user?.name ? ` (${user.name.split(' ')[0]})` : ''}
                </Link>
              </>
            ) : (
              <>
                <Link to="/login" className="public-nav-link">
                  Log in
                </Link>
                <Link to="/register" className="btn btn-primary btn-sm">
                  Get started
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="public-main">{children}</main>

      <footer className="public-footer">
        <div className="public-footer-inner">
          <span>
            <strong>DevVista</strong> — Turn real GitHub activity into developer
            stories &amp; public portfolios.
          </span>
          <span>Built by Team Bit &amp; Byte</span>
        </div>
      </footer>
    </div>
  )
}
