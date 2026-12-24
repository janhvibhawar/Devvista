import { useState, type ReactNode } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth.ts'
import {
  BrandLogoIcon,
  FolderGitIcon,
  GlobeIcon,
  HomeIcon,
  LinkIcon,
  LogOutIcon,
  MenuIcon,
  SparklesIcon,
  XIcon,
} from './Icons.tsx'
import { ThemeToggle } from './ThemeToggle.tsx'

export function AppLayout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  const initials = user?.name
    ? user.name
        .split(' ')
        .map((part) => part[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : 'DV'

  const closeSidebar = () => setSidebarOpen(false)

  return (
    <div className="app-shell">
      <div
        className={`sidebar-backdrop${sidebarOpen ? ' is-open' : ''}`}
        onClick={closeSidebar}
        aria-hidden="true"
      />

      <aside className={`app-sidebar${sidebarOpen ? ' is-open' : ''}`}>
        <div className="sidebar-header">
          <Link to="/dashboard" className="brand-link" onClick={closeSidebar}>
            <span className="brand-mark">
              <BrandLogoIcon size={18} />
            </span>
            <span>DevVista</span>
          </Link>
          <button
            type="button"
            className="sidebar-close-btn"
            onClick={closeSidebar}
            aria-label="Close navigation menu"
          >
            <XIcon size={18} />
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Developer workspace">
          <div className="sidebar-section-label">Workspace</div>
          <NavLink
            to="/dashboard"
            className="sidebar-link"
            onClick={closeSidebar}
          >
            <HomeIcon size={18} />
            <span>Dashboard</span>
          </NavLink>
          <NavLink
            to="/connect"
            className="sidebar-link"
            onClick={closeSidebar}
          >
            <LinkIcon size={18} />
            <span>Connect Accounts</span>
          </NavLink>
          <NavLink
            to="/projects"
            className="sidebar-link"
            onClick={closeSidebar}
          >
            <FolderGitIcon size={18} />
            <span>My Projects</span>
          </NavLink>
          <NavLink to="/review" className="sidebar-link" onClick={closeSidebar}>
            <SparklesIcon size={18} />
            <span>Review &amp; Publish</span>
          </NavLink>

          <div className="sidebar-section-label">Showcase</div>
          <NavLink to="/" end className="sidebar-link" onClick={closeSidebar}>
            <GlobeIcon size={18} />
            <span>Public Home</span>
          </NavLink>
          {user?.githubUsername && (
            <NavLink
              to={`/profile/${user.githubUsername}`}
              className="sidebar-link"
              onClick={closeSidebar}
            >
              <GlobeIcon size={18} />
              <span>My Public Profile</span>
            </NavLink>
          )}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user">
            <div className="user-avatar" aria-hidden="true">
              {initials}
            </div>
            <div className="user-meta">
              <div className="user-name">{user?.name ?? 'Developer'}</div>
              <div className="user-email">{user?.email ?? ''}</div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
            <ThemeToggle compact />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ flex: 1 }}
              onClick={handleLogout}
            >
              <LogOutIcon size={15} />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </aside>

      <div className="app-content-wrap">
        <header className="app-mobile-bar">
          <Link to="/dashboard" className="brand-link">
            <span className="brand-mark">
              <BrandLogoIcon size={17} />
            </span>
            <span>DevVista</span>
          </Link>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
            <ThemeToggle compact />
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
            >
              <MenuIcon size={18} />
            </button>
          </div>
        </header>

        <main className="app-main">{children}</main>
      </div>
    </div>
  )
}
