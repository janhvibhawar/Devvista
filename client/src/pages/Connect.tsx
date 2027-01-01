import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ApiError } from '../api/client.ts'
import {
  buildOAuthLoginUrl,
  disconnectGithub,
  disconnectLinkedin,
  disconnectX,
  fetchLinkedinStatus,
  fetchMyProfileSettings,
  fetchXStatus,
  updateMyProfileSettings,
} from '../api/endpoints.ts'
import { AlertBanner } from '../components/AlertBanner.tsx'
import { AppLayout } from '../components/AppLayout.tsx'
import {
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  GitHubIcon,
  GlobeIcon,
  LinkedInIcon,
  RefreshIcon,
  XPlatformIcon,
} from '../components/Icons.tsx'
import { SkeletonGrid } from '../components/LoadingState.tsx'
import { Modal } from '../components/Modal.tsx'
import { StatusBadge } from '../components/StatusBadge.tsx'
import { ToggleSwitch } from '../components/ToggleSwitch.tsx'
import { useAuth } from '../context/useAuth.ts'
import { useToast } from '../context/useToast.ts'
import { usePageTitle } from '../hooks/usePageTitle.ts'
import { validateBio, validateProfileSlug } from '../utils/validation.ts'
import type { ProfileSettings, SocialStatusResponse } from '../types/api.ts'

const formatExpiry = (iso?: string | null): string | null => {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export default function Connect() {
  usePageTitle('Connect Accounts')
  const { user, refreshUser } = useAuth()
  const { pushToast } = useToast()
  const [searchParams, setSearchParams] = useSearchParams()

  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [oauthBanner, setOauthBanner] = useState<{
    variant: 'success' | 'error'
    title: string
    message: string
  } | null>(() => {
    const connected = searchParams.get('connected')
    const handle = searchParams.get('handle')
    const oauthError = searchParams.get('oauthError')
    const message = searchParams.get('message')
    const formatPlatform = (p: string | null) =>
      p === 'github'
        ? 'GitHub'
        : p === 'linkedin'
          ? 'LinkedIn'
          : p === 'x'
            ? 'X'
            : 'Account'

    if (connected) {
      const label = formatPlatform(connected)
      const privateAccess = searchParams.get('privateAccess')
      const scopeNote =
        connected === 'github'
          ? privateAccess === 'true'
            ? ' (Public + Private repositories approved)'
            : ' (Public repositories only)'
          : ''
      return {
        variant: 'success',
        title: `${label} connected`,
        message: handle
          ? `${label} account (${handle}) is now connected to DevVista${scopeNote}.`
          : `${label} account is now connected to DevVista${scopeNote}.`,
      }
    }
    if (oauthError) {
      const label = formatPlatform(oauthError)
      return {
        variant: 'error',
        title: `${label} connection failed`,
        message:
          message || `Could not complete ${label} authorization. Please try again.`,
      }
    }
    return null
  })

  const [linkedin, setLinkedin] = useState<SocialStatusResponse>({
    success: true,
    connected: false,
    connectionStatus: 'disconnected',
  })
  const [xAccount, setXAccount] = useState<SocialStatusResponse>({
    success: true,
    connected: false,
    connectionStatus: 'disconnected',
  })

  // Profile Settings state
  const [settings, setSettings] = useState<ProfileSettings | null>(null)
  const [isProfilePublic, setIsProfilePublic] = useState(true)
  const [profileSlug, setProfileSlug] = useState('')
  const [bio, setBio] = useState('')
  const [savingSettings, setSavingSettings] = useState(false)
  const [settingsError, setSettingsError] = useState<string | null>(null)
  const [copiedUrl, setCopiedUrl] = useState(false)

  // Explicit opt-in consent checkbox for GitHub private repos (unchecked by default)
  const [allowPrivateRepos, setAllowPrivateRepos] = useState(false)

  // Disconnect confirmation modal
  const [disconnectTarget, setDisconnectTarget] = useState<
    'github' | 'linkedin' | 'x' | null
  >(null)
  const [disconnecting, setDisconnecting] = useState(false)

  const refreshStatuses = useCallback(
    async (silent = false) => {
      if (!silent) setRefreshing(true)
      try {
        const [, liRes, xRes, profileRes] = await Promise.all([
          refreshUser(),
          fetchLinkedinStatus(),
          fetchXStatus(),
          fetchMyProfileSettings(),
        ])
        setLinkedin(liRes)
        setXAccount(xRes)
        setSettings(profileRes.profileSettings)
        setError(null)
      } catch (err) {
        if (!silent) {
          setError(
            err instanceof ApiError
              ? err.message
              : 'Unable to refresh account statuses.'
          )
        }
      } finally {
        if (!silent) setRefreshing(false)
      }
    },
    [refreshUser]
  )

  // Initial load
  useEffect(() => {
    let active = true

    const run = async () => {
      try {
        const [, liRes, xRes, profileRes] = await Promise.all([
          refreshUser(),
          fetchLinkedinStatus(),
          fetchXStatus(),
          fetchMyProfileSettings(),
        ])
        if (!active) return
        setLinkedin(liRes)
        setXAccount(xRes)
        setSettings(profileRes.profileSettings)
        setIsProfilePublic(profileRes.profileSettings.isProfilePublic)
        setProfileSlug(profileRes.profileSettings.profileSlug ?? '')
        setBio(profileRes.profileSettings.bio ?? '')
        setError(null)
      } catch (err) {
        if (!active) return
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to load account connections.'
        )
      } finally {
        if (active) setLoading(false)
      }
    }

    void run()
    return () => {
      active = false
    }
  }, [refreshUser])

  // Auto-refresh OAuth status when user returns from callback tab
  useEffect(() => {
    const onFocus = () => {
      void refreshStatuses(true)
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshStatuses(true)
      }
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [refreshStatuses])

  // Notify and clean up OAuth redirect query params (?connected=... or ?oauthError=...)
  useEffect(() => {
    const connected = searchParams.get('connected')
    const oauthError = searchParams.get('oauthError')
    if (!connected && !oauthError) return

    if (oauthBanner) {
      pushToast(oauthBanner.variant, oauthBanner.message)
    }
    setSearchParams({}, { replace: true })
  }, [searchParams, setSearchParams, pushToast, oauthBanner])

  const openOAuthTab = (
    platform: 'github' | 'linkedin' | 'x',
    includePrivate = false
  ) => {
    const url = buildOAuthLoginUrl(platform, { includePrivate })
    if (!url) {
      pushToast('error', 'Please sign in again before connecting an account.')
      return
    }
    window.location.assign(url)
  }

  const handleConfirmDisconnect = async () => {
    if (!disconnectTarget) return
    setDisconnecting(true)
    try {
      if (disconnectTarget === 'github') {
        await disconnectGithub()
        await refreshUser()
        setAllowPrivateRepos(false)
        pushToast('success', 'GitHub account disconnected.')
      } else if (disconnectTarget === 'linkedin') {
        await disconnectLinkedin()
        setLinkedin({
          success: true,
          connected: false,
          connectionStatus: 'disconnected',
        })
        pushToast('success', 'LinkedIn account disconnected.')
      } else {
        await disconnectX()
        setXAccount({
          success: true,
          connected: false,
          connectionStatus: 'disconnected',
        })
        pushToast('success', 'X account disconnected.')
      }
      setDisconnectTarget(null)
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiError
          ? err.message
          : 'Could not disconnect account.'
      )
    } finally {
      setDisconnecting(false)
    }
  }

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault()
    setSettingsError(null)

    const slugErr = validateProfileSlug(profileSlug)
    if (slugErr) {
      setSettingsError(slugErr)
      return
    }

    const bioErr = validateBio(bio)
    if (bioErr) {
      setSettingsError(bioErr)
      return
    }

    const cleanedSlug = profileSlug.trim().toLowerCase()

    setSavingSettings(true)
    try {
      const res = await updateMyProfileSettings({
        isProfilePublic,
        profileSlug: cleanedSlug || null,
        bio: bio.trim(),
      })
      setSettings(res.profileSettings)
      setIsProfilePublic(res.profileSettings.isProfilePublic)
      setProfileSlug(res.profileSettings.profileSlug ?? '')
      setBio(res.profileSettings.bio ?? '')
      pushToast('success', 'Public profile settings saved!')
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : 'Failed to save profile settings.'
      setSettingsError(msg)
      pushToast('error', msg)
    } finally {
      setSavingSettings(false)
    }
  }

  const shareHandle =
    settings?.shareHandle || user?.githubUsername || user?.id || 'me'
  const sharePath = `/profile/${encodeURIComponent(shareHandle)}`
  const fullShareUrl = `${window.location.origin}${sharePath}`

  const handleCopyShareUrl = async () => {
    try {
      await navigator.clipboard.writeText(fullShareUrl)
      setCopiedUrl(true)
      pushToast('success', 'Public profile URL copied!')
      window.setTimeout(() => setCopiedUrl(false), 2200)
    } catch {
      pushToast('error', 'Could not copy automatically.')
    }
  }

  return (
    <AppLayout>
      <div className="page-header">
        <div>
          <h1 className="page-title">Connect Accounts</h1>
          <p className="page-description">
            Link GitHub to sync your repositories, connect LinkedIn and X for
            publishing, and configure your shareable public profile.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void refreshStatuses(false)}
            disabled={refreshing || loading}
          >
            <RefreshIcon size={14} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh Status'}</span>
          </button>
        </div>
      </div>

      {oauthBanner && (
        <div style={{ marginBottom: 'var(--space-5)' }}>
          <AlertBanner
            variant={oauthBanner.variant}
            title={oauthBanner.title}
            message={oauthBanner.message}
            action={
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setOauthBanner(null)}
              >
                Dismiss
              </button>
            }
          />
        </div>
      )}

      <div style={{ marginBottom: 'var(--space-5)' }}>
        <AlertBanner
          variant="info"
          message="Clicking Connect redirects securely to GitHub, LinkedIn, or X and brings you right back here automatically once authorized."
        />
      </div>

      {error && (
        <div style={{ marginBottom: 'var(--space-5)' }}>
          <AlertBanner variant="error" message={error} />
        </div>
      )}

      {loading ? (
        <SkeletonGrid count={3} />
      ) : (
        <>
          {/* OAuth Cards */}
          <section className="connect-grid" aria-label="Platform connections">
            {/* GitHub */}
            <article className="card connect-card">
              <div>
                <div className="connect-card-head">
                  <span className="platform-icon-box is-github">
                    <GitHubIcon size={20} />
                  </span>
                  <StatusBadge
                    status={
                      user?.isGithubConnected ? 'connected' : 'disconnected'
                    }
                  />
                </div>
                <h2 className="connect-platform-title">GitHub</h2>
                <p className="connect-platform-desc">
                  Imports your repositories, languages, stars, and commit
                  summaries to ground AI posts in real data.
                </p>
              </div>

              <div className="connect-meta-box">
                <span>
                  <strong>Account:</strong>{' '}
                  {user?.isGithubConnected
                    ? `@${user.githubUsername ?? 'connected'}`
                    : 'Not linked yet'}
                </span>
                <span>
                  <strong>Repo access:</strong>{' '}
                  {user?.isGithubConnected
                    ? user.githubPrivateReposApproved
                      ? 'Public + Private (Approved)'
                      : 'Public repositories only'
                    : allowPrivateRepos
                      ? 'Public + Private (Opt-in)'
                      : 'Public repositories only (default)'}
                </span>
              </div>

              <label
                className={`platform-check${allowPrivateRepos ? ' is-selected' : ''}`}
                style={{
                  alignItems: 'flex-start',
                  fontSize: 'var(--text-xs)',
                  lineHeight: 1.45,
                }}
              >
                <input
                  type="checkbox"
                  checked={allowPrivateRepos}
                  onChange={(e) => setAllowPrivateRepos(e.target.checked)}
                  style={{ marginTop: 2 }}
                />
                <span>
                  <strong>Also allow private repositories</strong>
                  <span
                    style={{
                      display: 'block',
                      color: 'var(--text-muted)',
                      fontWeight: 400,
                      marginTop: 2,
                    }}
                  >
                    Private repos never appear on your public profile and full
                    source code is never sent to AI.
                  </span>
                </span>
              </label>

              <div className="connect-card-actions">
                <button
                  type="button"
                  className={`btn btn-sm ${user?.isGithubConnected ? 'btn-secondary' : 'btn-primary'}`}
                  onClick={() => openOAuthTab('github', allowPrivateRepos)}
                >
                  <ExternalLinkIcon size={14} />
                  <span>
                    {user?.isGithubConnected
                      ? allowPrivateRepos
                        ? 'Approve Private Access'
                        : 'Switch to Public Only'
                      : allowPrivateRepos
                        ? 'Connect (Public + Private)'
                        : 'Connect (Public Only)'}
                  </span>
                </button>
                {user?.isGithubConnected && (
                  <>
                    <Link to="/projects" className="btn btn-ghost btn-sm">
                      Browse repos
                    </Link>
                    <button
                      type="button"
                      className="btn btn-danger-outline btn-sm"
                      onClick={() => setDisconnectTarget('github')}
                    >
                      Disconnect
                    </button>
                  </>
                )}
              </div>
            </article>

            {/* LinkedIn */}
            <article className="card connect-card">
              <div>
                <div className="connect-card-head">
                  <span className="platform-icon-box is-linkedin">
                    <LinkedInIcon size={19} />
                  </span>
                  <StatusBadge status={linkedin.connectionStatus} />
                </div>
                <h2 className="connect-platform-title">LinkedIn</h2>
                <p className="connect-platform-desc">
                  Publishes long-form captions, hashtags, and your 1200×630 PNG
                  project cards directly to your feed.
                </p>
              </div>

              <div className="connect-meta-box">
                <span>
                  <strong>Member:</strong>{' '}
                  {linkedin.displayName ?? 'Not linked yet'}
                </span>
                <span>
                  <strong>Expires:</strong>{' '}
                  {formatExpiry(linkedin.tokenExpiresAt) ?? '—'}
                </span>
              </div>

              <div className="connect-card-actions">
                <button
                  type="button"
                  className={`btn btn-sm ${linkedin.connected ? 'btn-secondary' : 'btn-primary'}`}
                  onClick={() => openOAuthTab('linkedin')}
                >
                  <ExternalLinkIcon size={14} />
                  <span>
                    {linkedin.connected
                      ? 'Reconnect'
                      : linkedin.connectionStatus === 'expired'
                        ? 'Reconnect LinkedIn'
                        : 'Connect LinkedIn'}
                  </span>
                </button>
                {linkedin.connectionStatus !== 'disconnected' && (
                  <button
                    type="button"
                    className="btn btn-danger-outline btn-sm"
                    onClick={() => setDisconnectTarget('linkedin')}
                  >
                    Disconnect
                  </button>
                )}
              </div>
            </article>

            {/* X */}
            <article className="card connect-card">
              <div>
                <div className="connect-card-head">
                  <span className="platform-icon-box is-x">
                    <XPlatformIcon size={17} />
                  </span>
                  <StatusBadge status={xAccount.connectionStatus} />
                </div>
                <h2 className="connect-platform-title">X (Twitter)</h2>
                <p className="connect-platform-desc">
                  Shares concise developer updates within 280 characters via
                  OAuth 2.0 PKCE with refresh token support.
                </p>
              </div>

              <div className="connect-meta-box">
                <span>
                  <strong>Handle:</strong>{' '}
                  {xAccount.platformUsername
                    ? `@${xAccount.platformUsername}`
                    : xAccount.displayName ?? 'Not linked yet'}
                </span>
                <span>
                  <strong>Expires:</strong>{' '}
                  {formatExpiry(xAccount.tokenExpiresAt) ?? '—'}
                </span>
              </div>

              <div className="connect-card-actions">
                <button
                  type="button"
                  className={`btn btn-sm ${xAccount.connected ? 'btn-secondary' : 'btn-primary'}`}
                  onClick={() => openOAuthTab('x')}
                >
                  <ExternalLinkIcon size={14} />
                  <span>
                    {xAccount.connected
                      ? 'Reconnect'
                      : xAccount.connectionStatus === 'expired'
                        ? 'Reconnect X'
                        : 'Connect X'}
                  </span>
                </button>
                {xAccount.connectionStatus !== 'disconnected' && (
                  <button
                    type="button"
                    className="btn btn-danger-outline btn-sm"
                    onClick={() => setDisconnectTarget('x')}
                  >
                    Disconnect
                  </button>
                )}
              </div>
            </article>
          </section>

          {/* Public Profile Settings Card */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Public profile settings</h2>
                <p className="card-subtitle">
                  Control your visibility in visitor search and customize your
                  shareable portfolio URL and bio.
                </p>
              </div>
              <StatusBadge
                status={isProfilePublic ? 'public' : 'private'}
              />
            </div>

            <form className="card-body" onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
              {settingsError && (
                <AlertBanner variant="error" message={settingsError} />
              )}

              <div className="project-toggle-bar">
                <div>
                  <div className="account-mini-name">
                    Make my portfolio public
                  </div>
                  <div className="account-mini-detail">
                    Public profiles with at least one summarized public project
                    appear on the DevVista home page.
                  </div>
                </div>
                <ToggleSwitch
                  checked={isProfilePublic}
                  onChange={setIsProfilePublic}
                  ariaLabel="Make my portfolio public"
                />
              </div>

              <div className="form-group">
                <label htmlFor="profile-slug" className="form-label">
                  Custom profile handle (optional)
                  <span className="form-hint">
                    3–30 chars: a-z, 0-9, hyphen, underscore
                  </span>
                </label>
                <input
                  id="profile-slug"
                  type="text"
                  className={`input mono${validateProfileSlug(profileSlug) ? ' is-invalid' : ''}`}
                  placeholder={user?.githubUsername || 'your-handle'}
                  value={profileSlug}
                  onChange={(e) => {
                    setProfileSlug(e.target.value)
                    if (settingsError) setSettingsError(null)
                  }}
                />
                {validateProfileSlug(profileSlug) && (
                  <span className="form-error">
                    {validateProfileSlug(profileSlug)}
                  </span>
                )}
              </div>

              <div className="form-group">
                <label htmlFor="profile-bio" className="form-label">
                  Developer bio
                  <span
                    className="form-hint mono"
                    style={{
                      color:
                        bio.trim().length > 300 ? 'var(--danger)' : undefined,
                    }}
                  >
                    {bio.trim().length} / 300
                  </span>
                </label>
                <textarea
                  id="profile-bio"
                  className={`textarea${validateBio(bio) ? ' is-invalid' : ''}`}
                  placeholder="Full-stack developer building reliable web apps with TypeScript, React, and Node.js..."
                  value={bio}
                  onChange={(e) => {
                    setBio(e.target.value)
                    if (settingsError) setSettingsError(null)
                  }}
                  maxLength={320}
                />
                {validateBio(bio) && (
                  <span className="form-error">{validateBio(bio)}</span>
                )}
              </div>

              <div className="share-preview-box">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
                  <GlobeIcon size={16} />
                  <span className="share-preview-url">{fullShareUrl}</span>
                </div>
                <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                  <button
                    type="button"
                    className="btn btn-inverse-outline btn-sm"
                    onClick={() => void handleCopyShareUrl()}
                  >
                    {copiedUrl ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                    <span>{copiedUrl ? 'Copied' : 'Copy'}</span>
                  </button>
                  <Link
                    to={sharePath}
                    className="btn btn-inverse btn-sm"
                    target="_blank"
                    rel="noreferrer"
                  >
                    <span>Open profile</span>
                    <ExternalLinkIcon size={13} />
                  </Link>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={savingSettings}
                >
                  {savingSettings && (
                    <span className="spinner" aria-hidden="true" />
                  )}
                  <span>
                    {savingSettings ? 'Saving...' : 'Save profile settings'}
                  </span>
                </button>
              </div>
            </form>
          </section>
        </>
      )}

      {/* Confirm Disconnect Modal */}
      <Modal
        open={Boolean(disconnectTarget)}
        title={`Disconnect ${disconnectTarget === 'github' ? 'GitHub' : disconnectTarget === 'linkedin' ? 'LinkedIn' : 'X'}?`}
        onClose={() => {
          if (!disconnecting) setDisconnectTarget(null)
        }}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setDisconnectTarget(null)}
              disabled={disconnecting}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => void handleConfirmDisconnect()}
              disabled={disconnecting}
            >
              {disconnecting ? 'Disconnecting...' : 'Disconnect account'}
            </button>
          </>
        }
      >
        <p style={{ margin: 0, fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
          This will delete the stored encrypted OAuth tokens for{' '}
          <strong>
            {disconnectTarget === 'github'
              ? 'GitHub'
              : disconnectTarget === 'linkedin'
                ? 'LinkedIn'
                : 'X'}
          </strong>
          .{' '}
          {disconnectTarget === 'github'
            ? 'You can reconnect anytime with public-only or private repo access.'
            : 'Scheduled posts targeting this platform will fail until you reconnect.'}
        </p>
      </Modal>
    </AppLayout>
  )
}
