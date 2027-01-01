import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ApiError } from '../api/client.ts'
import {
  deleteProject,
  fetchGithubRepositories,
  fetchProjects,
  generateContent,
  saveProject,
  syncProjectActivity,
  updateProject,
} from '../api/endpoints.ts'
import { AlertBanner } from '../components/AlertBanner.tsx'
import { AppLayout } from '../components/AppLayout.tsx'
import { EmptyState } from '../components/EmptyState.tsx'
import {
  CheckIcon,
  ExternalLinkIcon,
  FolderGitIcon,
  GitCommitIcon,
  GitHubIcon,
  LockIcon,
  RefreshIcon,
  SearchIcon,
  SparklesIcon,
  StarIcon,
  TrashIcon,
} from '../components/Icons.tsx'
import { LoadingState, SkeletonGrid } from '../components/LoadingState.tsx'
import { Modal } from '../components/Modal.tsx'
import { StatusBadge } from '../components/StatusBadge.tsx'
import { ToggleSwitch } from '../components/ToggleSwitch.tsx'
import { useAuth } from '../context/useAuth.ts'
import { useToast } from '../context/useToast.ts'
import { usePageTitle } from '../hooks/usePageTitle.ts'
import type { GitHubRepo, Project, SocialPlatform } from '../types/api.ts'

const LANG_COLORS = [
  '#4f46e5',
  '#10b981',
  '#f59e0b',
  '#06b6d4',
  '#ec4899',
  '#64748b',
]

const formatShortDate = (iso?: string | null): string | null => {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export default function Projects() {
  usePageTitle('My Projects')
  const { user } = useAuth()
  const { pushToast } = useToast()
  const navigate = useNavigate()

  const [activeTab, setActiveTab] = useState<'saved' | 'import'>('saved')

  // Saved projects state
  const [projects, setProjects] = useState<Project[]>([])
  const [loadingSaved, setLoadingSaved] = useState(true)
  const [savedError, setSavedError] = useState<string | null>(null)
  const [savedRetryTick, setSavedRetryTick] = useState(0)

  // GitHub repos state
  const [repos, setRepos] = useState<GitHubRepo[]>([])
  const [privateAccessEnabled, setPrivateAccessEnabled] = useState(false)
  const [loadingRepos, setLoadingRepos] = useState(false)
  const [reposLoaded, setReposLoaded] = useState(false)
  const [reposError, setReposError] = useState<string | null>(null)
  const [reposRetryTick, setReposRetryTick] = useState(0)

  // Import filters
  const [repoSearch, setRepoSearch] = useState('')
  const [visibilityFilter, setVisibilityFilter] = useState<
    'all' | 'public' | 'private'
  >('all')
  const [hideForks, setHideForks] = useState(false)

  // Per-item action states
  const [savingRepoIds, setSavingRepoIds] = useState<Set<number>>(new Set())
  const [syncingProjectIds, setSyncingProjectIds] = useState<Set<string>>(
    new Set()
  )
  const [togglingProjectIds, setTogglingProjectIds] = useState<Set<string>>(
    new Set()
  )
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null)
  const [deleting, setDeleting] = useState(false)

  // Generate post modal state
  const [generateTarget, setGenerateTarget] = useState<Project | null>(null)
  const [genPlatforms, setGenPlatforms] = useState<SocialPlatform[]>([
    'linkedin',
    'x',
  ])
  const [generating, setGenerating] = useState(false)

  // Load saved projects
  useEffect(() => {
    let active = true

    const run = async () => {
      try {
        const res = await fetchProjects()
        if (!active) return
        setProjects(res.projects ?? [])
        setSavedError(null)
      } catch (err) {
        if (!active) return
        setSavedError(
          err instanceof ApiError
            ? err.message
            : 'Unable to load saved projects.'
        )
      } finally {
        if (active) setLoadingSaved(false)
      }
    }

    void run()
    return () => {
      active = false
    }
  }, [savedRetryTick])

  // Load GitHub repositories when Import tab is opened
  useEffect(() => {
    if (activeTab !== 'import') return
    if (reposLoaded && reposRetryTick === 0) return

    let active = true

    const run = async () => {
      try {
        const res = await fetchGithubRepositories()
        if (!active) return
        setRepos(res.repositories ?? [])
        setPrivateAccessEnabled(Boolean(res.privateAccessEnabled))
        setReposLoaded(true)
        setReposError(null)
      } catch (err) {
        if (!active) return
        setReposError(
          err instanceof ApiError
            ? err.message
            : 'Unable to fetch GitHub repositories.'
        )
      } finally {
        if (active) setLoadingRepos(false)
      }
    }

    void run()
    return () => {
      active = false
    }
  }, [activeTab, reposLoaded, reposRetryTick])

  const savedRepoIds = useMemo(
    () => new Set(projects.map((p) => p.githubRepoId)),
    [projects]
  )

  const filteredRepos = useMemo(() => {
    const q = repoSearch.trim().toLowerCase()
    return repos.filter((repo) => {
      if (hideForks && repo.isFork) return false
      if (visibilityFilter === 'public' && repo.isPrivate) return false
      if (visibilityFilter === 'private' && !repo.isPrivate) return false
      if (!q) return true
      return (
        repo.name.toLowerCase().includes(q) ||
        repo.fullName.toLowerCase().includes(q) ||
        (repo.description ?? '').toLowerCase().includes(q) ||
        (repo.language ?? '').toLowerCase().includes(q)
      )
    })
  }, [repos, repoSearch, visibilityFilter, hideForks])

  const openImportTab = () => {
    setActiveTab('import')
    if (!reposLoaded) {
      setLoadingRepos(true)
      setReposError(null)
    }
  }

  const handleSaveRepo = async (repo: GitHubRepo) => {
    setSavingRepoIds((prev) => new Set(prev).add(repo.id))
    try {
      const res = await saveProject({
        githubRepoId: repo.id,
        name: repo.name,
        fullName: repo.fullName,
        description: repo.description ?? '',
        url: repo.url,
        language: repo.language ?? null,
        isPrivate: repo.isPrivate,
        stars: repo.stars ?? 0,
        showOnProfile: false,
      })
      setProjects((prev) => [res.project, ...prev])
      pushToast('success', `Saved "${repo.name}" to your DevVista projects!`)
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiError ? err.message : 'Could not save project.'
      )
    } finally {
      setSavingRepoIds((prev) => {
        const next = new Set(prev)
        next.delete(repo.id)
        return next
      })
    }
  }

  const handleToggleProfile = async (project: Project, checked: boolean) => {
    if (project.isPrivate) return
    setTogglingProjectIds((prev) => new Set(prev).add(project._id))
    try {
      const res = await updateProject(project._id, { showOnProfile: checked })
      setProjects((prev) =>
        prev.map((p) => (p._id === project._id ? res.project : p))
      )
      pushToast(
        'success',
        checked
          ? `"${project.name}" will now appear on your public profile once it has a generated summary.`
          : `"${project.name}" hidden from your public profile.`
      )
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiError
          ? err.message
          : 'Could not update project visibility.'
      )
    } finally {
      setTogglingProjectIds((prev) => {
        const next = new Set(prev)
        next.delete(project._id)
        return next
      })
    }
  }

  const handleSyncActivity = async (project: Project) => {
    setSyncingProjectIds((prev) => new Set(prev).add(project._id))
    try {
      const res = await syncProjectActivity(project._id, false)
      setProjects((prev) =>
        prev.map((p) => (p._id === project._id ? res.project : p))
      )
      pushToast(
        'success',
        `Synced ${res.activity.commitCount} commits & ${res.activity.languages.length} languages for "${project.name}".`
      )
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiError
          ? err.message
          : 'Could not sync GitHub activity.'
      )
    } finally {
      setSyncingProjectIds((prev) => {
        const next = new Set(prev)
        next.delete(project._id)
        return next
      })
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteProject(deleteTarget._id)
      setProjects((prev) => prev.filter((p) => p._id !== deleteTarget._id))
      pushToast('success', `Deleted "${deleteTarget.name}".`)
      setDeleteTarget(null)
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiError ? err.message : 'Could not delete project.'
      )
    } finally {
      setDeleting(false)
    }
  }

  const toggleGenPlatform = (platform: SocialPlatform) => {
    setGenPlatforms((prev) =>
      prev.includes(platform)
        ? prev.filter((p) => p !== platform)
        : [...prev, platform]
    )
  }

  const handleGeneratePost = async () => {
    if (!generateTarget) return
    if (genPlatforms.length === 0) {
      pushToast('warning', 'Select at least one target platform.')
      return
    }
    setGenerating(true)
    try {
      const res = await generateContent({
        projectId: generateTarget._id,
        selectedPlatforms: genPlatforms,
      })

      const autoQueued =
        res.content.approved &&
        (res.content.platformStatus.linkedin.status === 'scheduled' ||
          res.content.platformStatus.x.status === 'scheduled')

      if (autoQueued) {
        pushToast(
          'success',
          'Automatic mode queued this post for publishing! Opening Review & Publish...',
          5500
        )
      } else {
        const quotaNote = res.dailyLimit
          ? ` (${res.dailyLimit.remaining}/${res.dailyLimit.limit} generations left today)`
          : ''
        pushToast('success', `Post & project card generated!${quotaNote}`, 5000)
      }

      setGenerateTarget(null)
      navigate(`/review?contentId=${encodeURIComponent(res.content._id)}`)
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiError
          ? err.message
          : 'Failed to generate AI content. Please try again.'
      )
    } finally {
      setGenerating(false)
    }
  }

  return (
    <AppLayout>
      <div className="page-header">
        <div>
          <h1 className="page-title">My Projects</h1>
          <p className="page-description">
            Import GitHub repositories, sync real commit &amp; language data,
            choose public portfolio showcases, and generate AI posts.
          </p>
        </div>

        <div className="page-actions">
          {activeTab === 'import' ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setLoadingRepos(true)
                setReposError(null)
                setReposRetryTick((t) => t + 1)
              }}
              disabled={loadingRepos}
            >
              <RefreshIcon size={14} />
              <span>Refresh Repos</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={openImportTab}
            >
              <GitHubIcon size={15} />
              <span>Import from GitHub</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="tabs-bar" role="tablist" aria-label="Projects view">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'saved'}
          className={`tab-btn${activeTab === 'saved' ? ' is-active' : ''}`}
          onClick={() => setActiveTab('saved')}
        >
          <span>Saved DevVista Projects</span>
          <span className="tab-count">{projects.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'import'}
          className={`tab-btn${activeTab === 'import' ? ' is-active' : ''}`}
          onClick={openImportTab}
        >
          <span>Import from GitHub</span>
          {reposLoaded && <span className="tab-count">{repos.length}</span>}
        </button>
      </div>

      {/* Saved Projects Tab */}
      {activeTab === 'saved' && (
        <>
          {savedError && (
            <div style={{ marginBottom: 'var(--space-5)' }}>
              <AlertBanner
                variant="error"
                message={savedError}
                action={
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setLoadingSaved(true)
                      setSavedError(null)
                      setSavedRetryTick((t) => t + 1)
                    }}
                  >
                    Retry
                  </button>
                }
              />
            </div>
          )}

          {loadingSaved ? (
            <SkeletonGrid count={3} />
          ) : projects.length === 0 ? (
            <EmptyState
              icon={<FolderGitIcon size={24} />}
              title="No saved projects yet"
              description="Import a repository from your connected GitHub account to sync commits, showcase it publicly, and generate AI posts."
              action={
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={openImportTab}
                >
                  <GitHubIcon size={16} />
                  <span>Import from GitHub</span>
                </button>
              }
            />
          ) : (
            <div className="projects-grid">
              {projects.map((project) => {
                const isSyncing = syncingProjectIds.has(project._id)
                const isToggling = togglingProjectIds.has(project._id)
                const topLangs = project.languages.slice(0, 4)
                const syncedLabel = formatShortDate(project.lastSyncedAt)

                return (
                  <article key={project._id} className="card project-card">
                    <div className="project-card-body">
                      <div className="project-card-top">
                        <div style={{ minWidth: 0 }}>
                          <h2 className="project-title">{project.name}</h2>
                          <div className="project-fullname">
                            {project.fullName}
                          </div>
                        </div>
                        <StatusBadge
                          status={project.isPrivate ? 'private' : 'public'}
                          label={project.isPrivate ? 'Private' : 'Public'}
                        />
                      </div>

                      <p className="project-desc">
                        {project.description || 'No repository description provided.'}
                      </p>

                      <div className="project-stats-row">
                        {project.language && (
                          <span className="chip">{project.language}</span>
                        )}
                        <span className="stat-inline">
                          <StarIcon size={13} />
                          {project.stars}
                        </span>
                        <span className="stat-inline">
                          <GitCommitIcon size={13} />
                          {project.commitCount} commits
                        </span>
                        {syncedLabel && <span>Synced {syncedLabel}</span>}
                      </div>

                      {topLangs.length > 0 && (
                        <div className="lang-breakdown">
                          <div className="lang-bar">
                            {topLangs.map((lang, idx) => (
                              <div
                                key={lang.name}
                                className="lang-bar-segment"
                                style={{
                                  width: `${Math.max(lang.percentage, 3)}%`,
                                  backgroundColor:
                                    LANG_COLORS[idx % LANG_COLORS.length],
                                }}
                                title={`${lang.name} ${lang.percentage}%`}
                              />
                            ))}
                          </div>
                          <div className="lang-legend">
                            {topLangs.map((lang, idx) => (
                              <span key={lang.name} className="lang-legend-item">
                                <span
                                  className="lang-dot"
                                  style={{
                                    backgroundColor:
                                      LANG_COLORS[idx % LANG_COLORS.length],
                                  }}
                                />
                                <span>{lang.name}</span>
                                <span className="lang-percent">
                                  {lang.percentage}%
                                </span>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      <div
                        className="project-toggle-bar"
                        title={
                          project.isPrivate
                            ? 'Private repositories cannot be shown on the public profile.'
                            : 'Show this project on your public portfolio once it has an AI summary.'
                        }
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          {project.isPrivate && <LockIcon size={14} />}
                          <div>
                            <div className="account-mini-name">
                              Show on public profile
                            </div>
                            <div className="account-mini-detail">
                              {project.isPrivate
                                ? 'Disabled for private repos'
                                : 'Visible once a post summary is generated'}
                            </div>
                          </div>
                        </div>
                        <ToggleSwitch
                          checked={project.showOnProfile}
                          disabled={project.isPrivate || isToggling}
                          onChange={(checked) =>
                            void handleToggleProfile(project, checked)
                          }
                          ariaLabel={`Show ${project.name} on public profile`}
                        />
                      </div>
                    </div>

                    <div className="project-card-footer">
                      <div className="project-footer-actions">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => void handleSyncActivity(project)}
                          disabled={isSyncing}
                          title="Refresh languages, stars, and commits from GitHub"
                        >
                          <RefreshIcon size={13} />
                          <span>{isSyncing ? 'Syncing...' : 'Sync Activity'}</span>
                        </button>
                        <a
                          href={project.url}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-ghost btn-sm"
                          title="Open repository on GitHub"
                        >
                          <ExternalLinkIcon size={14} />
                        </a>
                        <button
                          type="button"
                          className="btn btn-danger-outline btn-sm"
                          onClick={() => setDeleteTarget(project)}
                          title="Delete saved project"
                          aria-label={`Delete ${project.name}`}
                        >
                          <TrashIcon size={14} />
                        </button>
                      </div>

                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          setGenPlatforms(['linkedin', 'x'])
                          setGenerateTarget(project)
                        }}
                      >
                        <SparklesIcon size={14} />
                        <span>Generate Post</span>
                      </button>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </>
      )}

      {/* Import from GitHub Tab */}
      {activeTab === 'import' && (
        <>
          {!user?.isGithubConnected && (
            <div style={{ marginBottom: 'var(--space-5)' }}>
              <AlertBanner
                variant="warning"
                title="GitHub account not connected"
                message="Connect your GitHub account first to import repositories."
                action={
                  <Link to="/connect" className="btn btn-primary btn-sm">
                    Connect GitHub
                  </Link>
                }
              />
            </div>
          )}

          {user?.isGithubConnected && reposLoaded && !privateAccessEnabled && (
            <div style={{ marginBottom: 'var(--space-5)' }}>
              <AlertBanner
                variant="info"
                title="Public repositories only"
                message="Your private repositories are hidden by default for privacy. Approve private access anytime from Connect Accounts."
                action={
                  <Link to="/connect" className="btn btn-secondary btn-sm">
                    Manage Access
                  </Link>
                }
              />
            </div>
          )}

          {reposError && (
            <div style={{ marginBottom: 'var(--space-5)' }}>
              <AlertBanner
                variant="error"
                message={reposError}
                action={
                  <Link to="/connect" className="btn btn-secondary btn-sm">
                    Manage Connection
                  </Link>
                }
              />
            </div>
          )}

          {loadingRepos ? (
            <LoadingState label="Fetching your GitHub repositories..." />
          ) : (
            <>
              <div className="filter-toolbar">
                <div className="filter-search-box">
                  <span className="filter-search-icon">
                    <SearchIcon size={16} />
                  </span>
                  <input
                    type="search"
                    className="input"
                    placeholder="Filter repos by name, description, or language..."
                    value={repoSearch}
                    onChange={(e) => setRepoSearch(e.target.value)}
                  />
                </div>

                <div className="filter-controls">
                  <select
                    className="select"
                    style={{ width: 'auto' }}
                    value={visibilityFilter}
                    onChange={(e) =>
                      setVisibilityFilter(
                        e.target.value as 'all' | 'public' | 'private'
                      )
                    }
                    aria-label="Filter by visibility"
                  >
                    <option value="all">All visibility</option>
                    <option value="public">Public only</option>
                    <option value="private">Private only</option>
                  </select>

                  <label className="platform-check" style={{ padding: '0.45rem 0.75rem' }}>
                    <input
                      type="checkbox"
                      checked={hideForks}
                      onChange={(e) => setHideForks(e.target.checked)}
                    />
                    <span>Hide forks</span>
                  </label>
                </div>
              </div>

              {filteredRepos.length === 0 ? (
                <EmptyState
                  icon={<GitHubIcon size={24} />}
                  title="No matching repositories"
                  description={
                    repos.length === 0
                      ? 'No repositories were returned from GitHub. Verify your GitHub connection and try refreshing.'
                      : 'Try clearing your search or visibility filters.'
                  }
                />
              ) : (
                <div className="projects-grid">
                  {filteredRepos.map((repo) => {
                    const isSaved = savedRepoIds.has(repo.id)
                    const isSaving = savingRepoIds.has(repo.id)
                    const updatedLabel = formatShortDate(repo.updatedAt)

                    return (
                      <article key={repo.id} className="card project-card">
                        <div className="project-card-body">
                          <div className="project-card-top">
                            <div style={{ minWidth: 0 }}>
                              <h2 className="project-title">{repo.name}</h2>
                              <div className="project-fullname">
                                {repo.fullName}
                              </div>
                            </div>
                            <div style={{ display: 'flex', gap: '0.35rem' }}>
                              {repo.isFork && (
                                <span className="badge badge-neutral">Fork</span>
                              )}
                              <StatusBadge
                                status={repo.isPrivate ? 'private' : 'public'}
                                label={repo.isPrivate ? 'Private' : 'Public'}
                              />
                            </div>
                          </div>

                          <p className="project-desc">
                            {repo.description || 'No description on GitHub.'}
                          </p>

                          <div className="project-stats-row">
                            {repo.language && (
                              <span className="chip">{repo.language}</span>
                            )}
                            <span className="stat-inline">
                              <StarIcon size={13} />
                              {repo.stars}
                            </span>
                            {updatedLabel && (
                              <span>Updated {updatedLabel}</span>
                            )}
                          </div>
                        </div>

                        <div className="project-card-footer">
                          <a
                            href={repo.url}
                            target="_blank"
                            rel="noreferrer"
                            className="btn btn-ghost btn-sm"
                          >
                            <ExternalLinkIcon size={14} />
                            <span>View on GitHub</span>
                          </a>

                          <button
                            type="button"
                            className={`btn btn-sm ${isSaved ? 'btn-secondary' : 'btn-primary'}`}
                            disabled={isSaved || isSaving}
                            onClick={() => void handleSaveRepo(repo)}
                          >
                            {isSaving ? (
                              <span className="spinner" aria-hidden="true" />
                            ) : isSaved ? (
                              <CheckIcon size={14} />
                            ) : null}
                            <span>
                              {isSaved
                                ? 'Saved'
                                : isSaving
                                  ? 'Saving...'
                                  : 'Save Project'}
                            </span>
                          </button>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* Generate Post Modal */}
      <Modal
        open={Boolean(generateTarget)}
        title={
          generateTarget
            ? `Generate post for ${generateTarget.name}`
            : 'Generate post'
        }
        onClose={() => {
          if (!generating) setGenerateTarget(null)
        }}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setGenerateTarget(null)}
              disabled={generating}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void handleGeneratePost()}
              disabled={generating || genPlatforms.length === 0}
            >
              {generating && <span className="spinner" aria-hidden="true" />}
              <SparklesIcon size={14} />
              <span>
                {generating ? 'Generating with AI...' : 'Generate Post & Card'}
              </span>
            </button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <p style={{ margin: 0, fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            DevVista will use cached (or freshly synced) GitHub metadata,
            languages, and recent commit summaries — never full source code — to
            generate a professional summary, LinkedIn caption, X post, hashtags,
            and a 1200×630 PNG project card.
          </p>

          <div className="form-group">
            <span className="form-label">Target platforms</span>
            <div className="platform-check-row">
              <label
                className={`platform-check${genPlatforms.includes('linkedin') ? ' is-selected' : ''}`}
              >
                <input
                  type="checkbox"
                  checked={genPlatforms.includes('linkedin')}
                  onChange={() => toggleGenPlatform('linkedin')}
                />
                <span>LinkedIn</span>
              </label>
              <label
                className={`platform-check${genPlatforms.includes('x') ? ' is-selected' : ''}`}
              >
                <input
                  type="checkbox"
                  checked={genPlatforms.includes('x')}
                  onChange={() => toggleGenPlatform('x')}
                />
                <span>X</span>
              </label>
            </div>
          </div>
        </div>
      </Modal>

      {/* Delete Project Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.name ?? ''}"?`}
        onClose={() => {
          if (!deleting) setDeleteTarget(null)
        }}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => void handleConfirmDelete()}
              disabled={deleting}
            >
              {deleting ? 'Deleting...' : 'Delete project'}
            </button>
          </>
        }
      >
        <p style={{ margin: 0, fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
          This removes the saved project record from DevVista (your GitHub
          repository itself will not be touched).
        </p>
      </Modal>
    </AppLayout>
  )
}
