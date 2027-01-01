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
  PanelLeftIcon,
  SparklesIcon,
  XIcon,
} from './Icons.tsx'
import { ThemeToggle } from './ThemeToggle.tsx'

const SIDEBAR_STORAGE_KEY = 'devvista_sidebar_collapsed'

export function AppLayout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true'
    } catch {
      return false
    }
  })

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next))
      } catch {
        // Ignore storage errors
      }
      return next
    })
  }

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
    <div className={`app-shell${collapsed ? ' is-sidebar-collapsed' : ''}`}>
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
            <span className="sidebar-brand-text">DevVista</span>
          </Link>
          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={toggleCollapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <PanelLeftIcon size={15} />
          </button>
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
            title="Dashboard"
            onClick={closeSidebar}
          >
            <HomeIcon size={18} />
            <span>Dashboard</span>
          </NavLink>
          <NavLink
            to="/connect"
            className="sidebar-link"
            title="Connect Accounts"
            onClick={closeSidebar}
          >
            <LinkIcon size={18} />
            <span>Connect Accounts</span>
          </NavLink>
          <NavLink
            to="/projects"
            className="sidebar-link"
            title="My Projects"
            onClick={closeSidebar}
          >
            <FolderGitIcon size={18} />
            <span>My Projects</span>
          </NavLink>
          <NavLink
            to="/review"
            className="sidebar-link"
            title="Review & Publish"
            onClick={closeSidebar}
          >
            <SparklesIcon size={18} />
            <span>Review &amp; Publish</span>
          </NavLink>

          <div className="sidebar-section-label">Showcase</div>
          <NavLink
            to="/"
            end
            className="sidebar-link"
            title="Public Home"
            onClick={closeSidebar}
          >
            <GlobeIcon size={18} />
            <span>Public Home</span>
          </NavLink>
          {user?.githubUsername && (
            <NavLink
              to={`/profile/${user.githubUsername}`}
              className="sidebar-link"
              title="My Public Profile"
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
          <div
            className="sidebar-footer-actions"
            style={{ display: 'flex', gap: 'var(--space-2)' }}
          >
            <ThemeToggle compact />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ flex: collapsed ? undefined : 1 }}
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOutIcon size={15} />
              <span className="sidebar-signout-label">Sign out</span>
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
