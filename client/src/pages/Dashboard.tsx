import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError, resolveAssetUrl } from '../api/client.ts'
import {
  fetchConnectedAccounts,
  fetchContents,
  fetchGithubContributions,
  fetchMyProfileSettings,
  fetchPostingPreferences,
  fetchProjects,
  fetchScheduledPosts,
  updatePostingPreferences,
} from '../api/endpoints.ts'
import { AlertBanner } from '../components/AlertBanner.tsx'
import { AppLayout } from '../components/AppLayout.tsx'
import { ContributionGraph } from '../components/ContributionGraph.tsx'
import { DashboardSkeleton } from '../components/DashboardSkeleton.tsx'
import { EmptyState } from '../components/EmptyState.tsx'
import {
  ArrowRightIcon,
  CalendarIcon,
  CheckIcon,
  FolderGitIcon,
  GitHubIcon,
  LinkIcon,
  LinkedInIcon,
  RefreshIcon,
  SparklesIcon,
  XPlatformIcon,
} from '../components/Icons.tsx'
import { StatusBadge } from '../components/StatusBadge.tsx'
import { ToggleSwitch } from '../components/ToggleSwitch.tsx'
import { useAuth } from '../context/useAuth.ts'
import { useToast } from '../context/useToast.ts'
import { usePageTitle } from '../hooks/usePageTitle.ts'
import type {
  ContributionsResponse,
  GeneratedContent,
  PostingMode,
  PostingPreferences,
  ProfileSettings,
  Project,
  ScheduledPost,
  SocialAccountInfo,
  SocialPlatform,
} from '../types/api.ts'

const formatDateTime = (iso: string, timezone?: string): string => {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  try {
    return d.toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: timezone || undefined,
    })
  } catch {
    return d.toLocaleString()
  }
}

const getContentProjectName = (item: GeneratedContent): string => {
  if (typeof item.projectId === 'object' && item.projectId !== null) {
    return item.projectId.name
  }
  return 'Generated Draft'
}

const getScheduleSummary = (job: ScheduledPost): string => {
  if (typeof job.contentId === 'object' && job.contentId !== null) {
    return job.contentId.projectSummary.slice(0, 72) +
      (job.contentId.projectSummary.length > 72 ? '…' : '')
  }
  return `Scheduled post (${job.platforms.join(', ')})`
}

export default function Dashboard() {
  usePageTitle('Dashboard')
  const { user } = useAuth()
  const { pushToast } = useToast()

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [retryTick, setRetryTick] = useState(0)

  const [accounts, setAccounts] = useState<{
    linkedin: SocialAccountInfo
    x: SocialAccountInfo
  }>({
    linkedin: { connected: false, connectionStatus: 'disconnected' },
    x: { connected: false, connectionStatus: 'disconnected' },
  })
  const [projects, setProjects] = useState<Project[]>([])
  const [profileSettings, setProfileSettings] =
    useState<ProfileSettings | null>(null)
  const [contents, setContents] = useState<GeneratedContent[]>([])
  const [scheduledPosts, setScheduledPosts] = useState<ScheduledPost[]>([])
  const [hideCompletedChecklist, setHideCompletedChecklist] = useState(false)

  // GitHub Contribution Graph state (loaded independently so Dashboard paints fast)
  const [contributions, setContributions] =
    useState<ContributionsResponse | null>(null)
  const [loadingContrib, setLoadingContrib] = useState(true)
  const [contribTick, setContribTick] = useState(0)

  // Preferences form state
  const [savedPrefs, setSavedPrefs] = useState<PostingPreferences>({
    postingMode: 'manual',
    autoPostingPaused: false,
    autoPlatforms: [],
  })
  const [postingMode, setPostingMode] = useState<PostingMode>('manual')
  const [autoPostingPaused, setAutoPostingPaused] = useState(false)
  const [autoPlatforms, setAutoPlatforms] = useState<SocialPlatform[]>([])
  const [savingPrefs, setSavingPrefs] = useState(false)
  const [prefsError, setPrefsError] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    const run = async () => {
      try {
        const [
          accountsRes,
          prefsRes,
          contentRes,
          scheduleRes,
          projectsRes,
          profileRes,
        ] = await Promise.all([
          fetchConnectedAccounts(),
          fetchPostingPreferences(),
          fetchContents(),
          fetchScheduledPosts('pending'),
          fetchProjects(),
          fetchMyProfileSettings(),
        ])

        if (!active) return
        setAccounts(accountsRes.accounts)
        setSavedPrefs(prefsRes.preferences)
        setPostingMode(prefsRes.preferences.postingMode)
        setAutoPostingPaused(prefsRes.preferences.autoPostingPaused)
        setAutoPlatforms(prefsRes.preferences.autoPlatforms)
        setContents(contentRes.contents ?? [])
        setScheduledPosts(scheduleRes.scheduledPosts ?? [])
        setProjects(projectsRes.projects ?? [])
        setProfileSettings(profileRes.profileSettings)
        setError(null)
      } catch (err) {
        if (!active) return
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to load dashboard data. Make sure the backend server is running.'
        )
      } finally {
        if (active) setLoading(false)
      }
    }

    void run()
    return () => {
      active = false
    }
  }, [retryTick])

  useEffect(() => {
    let active = true

    const run = async () => {
      try {
        const res = await fetchGithubContributions()
        if (!active) return
        setContributions(res)
      } catch {
        if (!active) return
        setContributions(null)
      } finally {
        if (active) setLoadingContrib(false)
      }
    }

    void run()
    return () => {
      active = false
    }
  }, [contribTick])

  const handleRefreshContributions = () => {
    setLoadingContrib(true)
    setContribTick((t) => t + 1)
  }

  const stats = useMemo(() => {
    const connectedCount =
      (user?.isGithubConnected ? 1 : 0) +
      (accounts.linkedin.connected ? 1 : 0) +
      (accounts.x.connected ? 1 : 0)

    const publishedCount = contents.filter(
      (c) =>
        c.platformStatus.linkedin.status === 'published' ||
        c.platformStatus.x.status === 'published'
    ).length

    return {
      connectedCount,
      draftCount: contents.length,
      scheduledCount: scheduledPosts.length,
      publishedCount,
    }
  }, [user, accounts, contents, scheduledPosts])

  const onboardingSteps = useMemo(() => {
    const hasPublicProject = projects.some(
      (p) => p.showOnProfile && !p.isPrivate
    )
    const isPortfolioReady =
      Boolean(profileSettings?.isProfilePublic) &&
      hasPublicProject &&
      contents.length > 0

    return [
      {
        id: 'github',
        title: 'Connect GitHub',
        description: 'Link your account to read repos and commit history.',
        done: Boolean(user?.isGithubConnected),
        href: '/connect',
        cta: 'Connect GitHub',
      },
      {
        id: 'project',
        title: 'Import a project',
        description: 'Save at least one repository to your workspace.',
        done: projects.length > 0,
        href: '/projects',
        cta: 'Browse repos',
      },
      {
        id: 'generate',
        title: 'Generate first post',
        description: 'Create AI copy and a 1200×630 PNG project card.',
        done: contents.length > 0,
        href: '/projects',
        cta: 'Generate post',
      },
      {
        id: 'socials',
        title: 'Link LinkedIn or X',
        description: 'Connect a publishing platform for one-click posting.',
        done: accounts.linkedin.connected || accounts.x.connected,
        href: '/connect',
        cta: 'Connect socials',
      },
      {
        id: 'portfolio',
        title: 'Publish portfolio',
        description: 'Keep profile public and showcase a summarized repo.',
        done: isPortfolioReady,
        href: isPortfolioReady
          ? `/profile/${encodeURIComponent(profileSettings?.shareHandle ?? user?.githubUsername ?? '')}`
          : '/projects',
        cta: hasPublicProject ? 'Profile settings' : 'Select project',
      },
    ]
  }, [user, accounts, projects, contents, profileSettings])

  const completedSteps = onboardingSteps.filter((s) => s.done).length
  const checklistPct = Math.round(
    (completedSteps / onboardingSteps.length) * 100
  )
  const allStepsDone = completedSteps === onboardingSteps.length

  const isPrefsDirty = useMemo(() => {
    const a = [...autoPlatforms].sort().join(',')
    const b = [...savedPrefs.autoPlatforms].sort().join(',')
    return (
      postingMode !== savedPrefs.postingMode ||
      autoPostingPaused !== savedPrefs.autoPostingPaused ||
      a !== b
    )
  }, [postingMode, autoPostingPaused, autoPlatforms, savedPrefs])

  const toggleAutoPlatform = (platform: SocialPlatform) => {
    setAutoPlatforms((prev) =>
      prev.includes(platform)
        ? prev.filter((p) => p !== platform)
        : [...prev, platform]
    )
    setPrefsError(null)
  }

  const handleSavePreferences = async () => {
    setPrefsError(null)
    if (postingMode === 'automatic' && autoPlatforms.length === 0) {
      setPrefsError(
        'Select at least one platform (LinkedIn or X) when enabling automatic mode.'
      )
      return
    }

    setSavingPrefs(true)
    try {
      const res = await updatePostingPreferences({
        postingMode,
        autoPostingPaused,
        autoPlatforms,
      })
      setSavedPrefs(res.preferences)
      setPostingMode(res.preferences.postingMode)
      setAutoPostingPaused(res.preferences.autoPostingPaused)
      setAutoPlatforms(res.preferences.autoPlatforms)
      pushToast('success', 'Posting preferences updated.')
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : 'Failed to update preferences.'
      setPrefsError(msg)
      pushToast('error', msg)
    } finally {
      setSavingPrefs(false)
    }
  }

  const handleRefresh = () => {
    setLoading(true)
    setError(null)
    setRetryTick((t) => t + 1)
  }

  return (
    <AppLayout>
      <div className="page-header">
        <div>
          <h1 className="page-title">
            Welcome back{user?.name ? `, ${user.name.split(' ')[0]}` : ''}
          </h1>
          <p className="page-description">
            Manage connected platforms, configure manual or automatic posting,
            and track your upcoming schedule.
          </p>
        </div>

        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleRefresh}
            disabled={loading}
          >
            <RefreshIcon size={14} />
            <span>Refresh</span>
          </button>
          <Link to="/projects" className="btn btn-primary btn-sm">
            <FolderGitIcon size={15} />
            <span>My Projects</span>
          </Link>
        </div>
      </div>

      {error && (
        <div style={{ marginBottom: 'var(--space-6)' }}>
          <AlertBanner
            variant="error"
            title="Could not load dashboard"
            message={error}
            action={
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleRefresh}
              >
                Retry
              </button>
            }
          />
        </div>
      )}

      {loading ? (
        <DashboardSkeleton />
      ) : (
        <>
          {/* Guided Onboarding Checklist */}
          {!(allStepsDone && hideCompletedChecklist) && (
            <section
              className="card onboarding-card"
              aria-label="Getting started checklist"
            >
              <div className="card-header">
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.6rem',
                      flexWrap: 'wrap',
                    }}
                  >
                    <h2 className="card-title">
                      {allStepsDone
                        ? 'Your DevVista setup is complete!'
                        : 'Getting started checklist'}
                    </h2>
                    <span
                      className={`badge ${allStepsDone ? 'badge-success' : 'badge-accent'}`}
                    >
                      {completedSteps} / {onboardingSteps.length} done
                    </span>
                  </div>
                  <div className="onboarding-progress-wrap">
                    <div className="onboarding-progress-track">
                      <div
                        className="onboarding-progress-fill"
                        style={{ width: `${checklistPct}%` }}
                      />
                    </div>
                    <span className="onboarding-progress-text">
                      {checklistPct}%
                    </span>
                  </div>
                </div>
                {allStepsDone && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setHideCompletedChecklist(true)}
                  >
                    Dismiss
                  </button>
                )}
              </div>

              <div className="card-body">
                <div className="onboarding-steps-grid">
                  {onboardingSteps.map((step, index) => (
                    <div
                      key={step.id}
                      className={`onboarding-step${step.done ? ' is-done' : ''}`}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                        <div className="onboarding-step-head">
                          <span className="onboarding-step-circle">
                            {step.done ? <CheckIcon size={13} /> : index + 1}
                          </span>
                          <h3 className="onboarding-step-title">{step.title}</h3>
                        </div>
                        <p className="onboarding-step-desc">
                          {step.description}
                        </p>
                      </div>
                      {!step.done ? (
                        <Link to={step.href} className="onboarding-step-link">
                          <span>{step.cta}</span>
                          <ArrowRightIcon size={13} />
                        </Link>
                      ) : (
                        <span
                          style={{
                            fontSize: 'var(--text-xs)',
                            fontWeight: 600,
                            color: 'var(--success-text)',
                          }}
                        >
                          Completed
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* KPI Strip */}
          <section className="kpi-grid" aria-label="Workspace overview">
            <div className="card kpi-card">
              <span className="kpi-label">Connected Accounts</span>
              <span className="kpi-value">{stats.connectedCount} / 3</span>
              <span className="kpi-sub">GitHub, LinkedIn &amp; X</span>
            </div>
            <div className="card kpi-card">
              <span className="kpi-label">Generated Drafts</span>
              <span className="kpi-value">{stats.draftCount}</span>
              <span className="kpi-sub">Saved AI posts &amp; cards</span>
            </div>
            <div className="card kpi-card">
              <span className="kpi-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                Upcoming Queue
                <span
                  className={`status-beacon ${stats.scheduledCount > 0 ? 'is-active' : 'is-idle'}`}
                  aria-hidden="true"
                />
              </span>
              <span className="kpi-value">{stats.scheduledCount}</span>
              <span className="kpi-sub">Pending scheduled posts</span>
            </div>
            <div className="card kpi-card">
              <span className="kpi-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                Published Posts
                <span
                  className={`status-beacon ${stats.publishedCount > 0 ? 'is-live' : 'is-idle'}`}
                  aria-hidden="true"
                />
              </span>
              <span className="kpi-value">{stats.publishedCount}</span>
              <span className="kpi-sub">Live on LinkedIn or X</span>
            </div>
          </section>

          {/* Interactive GitHub Contribution Graph */}
          <ContributionGraph
            data={contributions}
            loading={loadingContrib}
            onRefresh={handleRefreshContributions}
          />

          {/* Top Grid: Posting Mode + Connected Accounts */}
          <div className="dashboard-grid">
            {/* Posting Mode & Automation Preferences */}
            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Posting mode &amp; automation</h2>
                  <p className="card-subtitle">
                    Control whether generated drafts wait for approval or queue
                    automatically.
                  </p>
                </div>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <StatusBadge status={savedPrefs.postingMode} />
                  {savedPrefs.postingMode === 'automatic' &&
                    savedPrefs.autoPostingPaused && (
                      <StatusBadge status="paused" />
                    )}
                </div>
              </div>

              <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
                {prefsError && (
                  <AlertBanner variant="error" message={prefsError} />
                )}

                <div className="form-group">
                  <span className="form-label">Workflow mode</span>
                  <div className="mode-segmented" role="radiogroup" aria-label="Posting mode">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={postingMode === 'manual'}
                      className={`mode-option${postingMode === 'manual' ? ' is-active' : ''}`}
                      onClick={() => {
                        setPostingMode('manual')
                        setPrefsError(null)
                      }}
                    >
                      <span className="mode-option-title">Manual (default)</span>
                      <span className="mode-option-desc">
                        Review, edit, and approve each post first.
                      </span>
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={postingMode === 'automatic'}
                      className={`mode-option${postingMode === 'automatic' ? ' is-active' : ''}`}
                      onClick={() => {
                        setPostingMode('automatic')
                        setPrefsError(null)
                      }}
                    >
                      <span className="mode-option-title">Automatic</span>
                      <span className="mode-option-desc">
                        Auto-approve &amp; queue new drafts immediately.
                      </span>
                    </button>
                  </div>
                </div>

                <div className="form-group">
                  <span className="form-label">
                    Auto-posting platforms
                    <span className="form-hint">
                      Used when automatic mode is active
                    </span>
                  </span>
                  <div className="platform-check-row">
                    <label
                      className={`platform-check${autoPlatforms.includes('linkedin') ? ' is-selected' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={autoPlatforms.includes('linkedin')}
                        onChange={() => toggleAutoPlatform('linkedin')}
                      />
                      <LinkedInIcon size={15} />
                      <span>LinkedIn</span>
                    </label>
                    <label
                      className={`platform-check${autoPlatforms.includes('x') ? ' is-selected' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={autoPlatforms.includes('x')}
                        onChange={() => toggleAutoPlatform('x')}
                      />
                      <XPlatformIcon size={14} />
                      <span>X</span>
                    </label>
                  </div>
                </div>

                <div className="project-toggle-bar">
                  <div>
                    <div className="account-mini-name">Pause automatic posting</div>
                    <div className="account-mini-detail">
                      Temporarily hold auto-queuing without switching back to
                      manual mode.
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={autoPostingPaused}
                    onChange={setAutoPostingPaused}
                    ariaLabel="Pause automatic posting"
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-2)' }}>
                  {isPrefsDirty && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        setPostingMode(savedPrefs.postingMode)
                        setAutoPostingPaused(savedPrefs.autoPostingPaused)
                        setAutoPlatforms(savedPrefs.autoPlatforms)
                        setPrefsError(null)
                      }}
                    >
                      Reset
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={savingPrefs || !isPrefsDirty}
                    onClick={() => void handleSavePreferences()}
                  >
                    {savingPrefs && (
                      <span className="spinner" aria-hidden="true" />
                    )}
                    <span>
                      {savingPrefs ? 'Saving...' : 'Save preferences'}
                    </span>
                  </button>
                </div>
              </div>
            </section>

            {/* Connected Accounts Summary */}
            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Connected accounts</h2>
                  <p className="card-subtitle">
                    Link GitHub to import repos, and LinkedIn / X to publish.
                  </p>
                </div>
                <Link to="/connect" className="btn btn-secondary btn-sm">
                  <LinkIcon size={14} />
                  <span>Manage</span>
                </Link>
              </div>

              <div className="card-body">
                <div className="account-mini-list">
                  <div className="account-mini-row">
                    <div className="account-mini-left">
                      <span className="platform-icon-box is-github">
                        <GitHubIcon size={18} />
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div className="account-mini-name">GitHub</div>
                        <div className="account-mini-detail">
                          {user?.isGithubConnected
                            ? `@${user.githubUsername ?? 'connected'}`
                            : 'Connect to sync repositories'}
                        </div>
                      </div>
                    </div>
                    <StatusBadge
                      status={
                        user?.isGithubConnected ? 'connected' : 'disconnected'
                      }
                    />
                  </div>

                  <div className="account-mini-row">
                    <div className="account-mini-left">
                      <span className="platform-icon-box is-linkedin">
                        <LinkedInIcon size={18} />
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div className="account-mini-name">LinkedIn</div>
                        <div className="account-mini-detail">
                          {accounts.linkedin.connected
                            ? accounts.linkedin.displayName ?? 'Connected member'
                            : accounts.linkedin.connectionStatus === 'expired'
                              ? 'Token expired — reconnect'
                              : 'Connect to publish posts & cards'}
                        </div>
                      </div>
                    </div>
                    <StatusBadge status={accounts.linkedin.connectionStatus} />
                  </div>

                  <div className="account-mini-row">
                    <div className="account-mini-left">
                      <span className="platform-icon-box is-x">
                        <XPlatformIcon size={16} />
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div className="account-mini-name">X</div>
                        <div className="account-mini-detail">
                          {accounts.x.connected
                            ? accounts.x.platformUsername
                              ? `@${accounts.x.platformUsername}`
                              : accounts.x.displayName ?? 'Connected account'
                            : accounts.x.connectionStatus === 'expired'
                              ? 'Token expired — reconnect'
                              : 'Connect to publish concise updates'}
                        </div>
                      </div>
                    </div>
                    <StatusBadge status={accounts.x.connectionStatus} />
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* Bottom Grid: Recent Drafts + Upcoming Scheduled Posts */}
          <div className="dashboard-grid">
            {/* Recent Generated Drafts */}
            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Recent generated drafts</h2>
                  <p className="card-subtitle">
                    Latest AI copy and project cards ready for review.
                  </p>
                </div>
                <Link to="/review" className="btn btn-secondary btn-sm">
                  <span>Open Review</span>
                  <ArrowRightIcon size={14} />
                </Link>
              </div>

              <div className="card-body">
                {contents.length === 0 ? (
                  <EmptyState
                    icon={<SparklesIcon size={22} />}
                    title="No drafts generated yet"
                    description="Save a GitHub project and click Generate Post to create AI captions and a branded PNG card."
                    action={
                      <Link to="/projects" className="btn btn-primary btn-sm">
                        Go to My Projects
                      </Link>
                    }
                  />
                ) : (
                  <div className="compact-list">
                    {contents.slice(0, 5).map((item) => {
                      const imgUrl = resolveAssetUrl(
                        item.customImage || item.projectCardImage
                      )
                      return (
                        <div key={item._id} className="compact-row">
                          <div className="compact-row-main">
                            <div className="compact-thumb">
                              {imgUrl && (
                                <img
                                  src={imgUrl}
                                  alt={getContentProjectName(item)}
                                  loading="lazy"
                                />
                              )}
                            </div>
                            <div style={{ minWidth: 0 }}>
                              <div className="compact-title">
                                {getContentProjectName(item)}
                              </div>
                              <div className="compact-meta">
                                <StatusBadge
                                  status={
                                    item.approved
                                      ? 'approved'
                                      : 'pending_approval'
                                  }
                                />
                                <StatusBadge
                                  status={item.platformStatus.linkedin.status}
                                  label={`LI: ${item.platformStatus.linkedin.status}`}
                                  showDot={false}
                                />
                                <StatusBadge
                                  status={item.platformStatus.x.status}
                                  label={`X: ${item.platformStatus.x.status}`}
                                  showDot={false}
                                />
                              </div>
                            </div>
                          </div>
                          <Link
                            to={`/review?contentId=${encodeURIComponent(item._id)}`}
                            className="btn btn-secondary btn-sm"
                          >
                            Review
                          </Link>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* Upcoming Scheduled Posts */}
            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Upcoming scheduled posts</h2>
                  <p className="card-subtitle">
                    Queued server-side jobs running every 15 seconds.
                  </p>
                </div>
                <Link to="/review" className="btn btn-secondary btn-sm">
                  <CalendarIcon size={14} />
                  <span>Manage Queue</span>
                </Link>
              </div>

              <div className="card-body">
                {scheduledPosts.length === 0 ? (
                  <EmptyState
                    icon={<CalendarIcon size={22} />}
                    title="Nothing scheduled yet"
                    description="Approve a draft in Review & Publish and pick a future date and time to schedule it automatically."
                    action={
                      <Link to="/review" className="btn btn-secondary btn-sm">
                        Schedule a post
                      </Link>
                    }
                  />
                ) : (
                  <div className="compact-list">
                    {scheduledPosts.slice(0, 5).map((job) => (
                      <div key={job._id} className="compact-row">
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div className="compact-title">
                            {formatDateTime(job.scheduledFor, job.timezone)}
                          </div>
                          <div className="account-mini-detail" style={{ marginTop: 2 }}>
                            {getScheduleSummary(job)}
                          </div>
                          <div className="compact-meta">
                            <StatusBadge status={job.status} />
                            <StatusBadge
                              status={job.sourceMode}
                              showDot={false}
                            />
                            {job.platforms.map((p) => (
                              <span key={p} className="chip">
                                {p === 'linkedin' ? 'LinkedIn' : 'X'}
                              </span>
                            ))}
                          </div>
                        </div>
                        <Link to="/review" className="btn btn-ghost btn-sm">
                          View
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </AppLayout>
  )
}
