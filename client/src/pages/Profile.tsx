import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ApiError,
  buildGithubProfileUrl,
  resolveAssetUrl,
} from '../api/client.ts'
import { fetchPublicDeveloper } from '../api/endpoints.ts'
import { AlertBanner } from '../components/AlertBanner.tsx'
import { EmptyState } from '../components/EmptyState.tsx'
import {
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  FolderGitIcon,
  GitCommitIcon,
  GitHubIcon,
  GlobeIcon,
  RefreshIcon,
  StarIcon,
} from '../components/Icons.tsx'
import { SkeletonGrid } from '../components/LoadingState.tsx'
import { Modal } from '../components/Modal.tsx'
import { PublicLayout } from '../components/PublicLayout.tsx'
import { useToast } from '../context/useToast.ts'
import { usePageTitle } from '../hooks/usePageTitle.ts'
import type { PublicDeveloperDetailResponse, PublicProject } from '../types/api.ts'

const LANG_COLORS = [
  '#4f46e5',
  '#10b981',
  '#f59e0b',
  '#06b6d4',
  '#ec4899',
  '#64748b',
]

const getInitials = (name: string): string =>
  name
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase() || 'DV'

const formatDate = (iso?: string | null): string | null => {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

function ShowcaseProjectCard({
  project,
  onOpenLightbox,
}: {
  project: PublicProject
  onOpenLightbox: (project: PublicProject) => void
}) {
  const [imgFailed, setImgFailed] = useState(false)
  const imageUrl = resolveAssetUrl(project.cardImage)
  const syncedLabel = formatDate(project.lastSyncedAt)
  const topLanguages = project.languages.slice(0, 5)

  return (
    <article className="card card-interactive showcase-card">
      <button
        type="button"
        className="showcase-image-btn"
        onClick={() => {
          if (imageUrl && !imgFailed) onOpenLightbox(project)
        }}
        aria-label={`Preview project card for ${project.name}`}
      >
        {imageUrl && !imgFailed ? (
          <img
            src={imageUrl}
            alt={`${project.name} generated project card`}
            loading="lazy"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <div className="showcase-image-fallback">
            <FolderGitIcon size={28} />
            <span>{project.fullName}</span>
          </div>
        )}
      </button>

      <div className="showcase-card-body">
        <div className="showcase-card-head">
          <div style={{ minWidth: 0 }}>
            <h2 className="showcase-title">{project.name}</h2>
            <div className="showcase-fullname">{project.fullName}</div>
          </div>
          {project.language && <span className="chip">{project.language}</span>}
        </div>

        <p className="showcase-summary">{project.summary}</p>

        <div className="showcase-meta-row">
          <span className="stat-inline">
            <StarIcon size={14} />
            {project.stars} stars
          </span>
          <span className="stat-inline">
            <GitCommitIcon size={14} />
            {project.commitCount} commits
          </span>
          {syncedLabel && <span>Synced {syncedLabel}</span>}
        </div>

        {topLanguages.length > 0 && (
          <div className="lang-breakdown" aria-label="Language breakdown">
            <div className="lang-bar">
              {topLanguages.map((lang, idx) => (
                <div
                  key={lang.name}
                  className="lang-bar-segment"
                  style={{
                    width: `${Math.max(lang.percentage, 2)}%`,
                    backgroundColor: LANG_COLORS[idx % LANG_COLORS.length],
                  }}
                  title={`${lang.name} ${lang.percentage}%`}
                />
              ))}
            </div>
            <div className="lang-legend">
              {topLanguages.map((lang, idx) => (
                <span key={lang.name} className="lang-legend-item">
                  <span
                    className="lang-dot"
                    style={{
                      backgroundColor: LANG_COLORS[idx % LANG_COLORS.length],
                    }}
                  />
                  <span>{lang.name}</span>
                  <span className="lang-percent">{lang.percentage}%</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="showcase-card-footer">
        <span className="dev-handle">
          {project.description
            ? project.description.slice(0, 48) +
              (project.description.length > 48 ? '…' : '')
            : 'Public GitHub repository'}
        </span>
        <a
          href={project.url}
          target="_blank"
          rel="noreferrer"
          className="btn btn-secondary btn-sm"
        >
          <GitHubIcon size={14} />
          <span>View repo</span>
          <ExternalLinkIcon size={13} />
        </a>
      </div>
    </article>
  )
}

export default function Profile() {
  const { username = '' } = useParams()
  const { pushToast } = useToast()

  const [data, setData] = useState<PublicDeveloperDetailResponse | null>(null)
  usePageTitle(
    data?.developer.name
      ? `${data.developer.name} (@${data.developer.shareHandle})`
      : username
        ? `@${username}`
        : 'Developer Profile'
  )
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [retryTick, setRetryTick] = useState(0)
  const [copied, setCopied] = useState(false)
  const [lightboxProject, setLightboxProject] = useState<PublicProject | null>(
    null
  )

  useEffect(() => {
    let active = true

    const run = async () => {
      if (!username.trim()) {
        if (active) {
          setNotFound(true)
          setData(null)
          setLoading(false)
        }
        return
      }
      try {
        const res = await fetchPublicDeveloper(username)
        if (!active) return
        setData(res)
        setNotFound(false)
        setError(null)
      } catch (err) {
        if (!active) return
        if (err instanceof ApiError && err.status === 404) {
          setNotFound(true)
          setData(null)
          setError(null)
        } else if (err instanceof ApiError) {
          setError(err.message)
        } else {
          setError(
            'Unable to load this profile right now. Make sure the backend server is running.'
          )
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    void run()
    return () => {
      active = false
    }
  }, [username, retryTick])

  const handleRetry = () => {
    setLoading(true)
    setError(null)
    setNotFound(false)
    setRetryTick((t) => t + 1)
  }

  const totals = useMemo(() => {
    const projects = data?.projects ?? []
    return {
      stars: projects.reduce((sum, p) => sum + (p.stars ?? 0), 0),
      commits: projects.reduce((sum, p) => sum + (p.commitCount ?? 0), 0),
    }
  }, [data])

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
      pushToast('success', 'Profile link copied to clipboard!')
      window.setTimeout(() => setCopied(false), 2400)
    } catch {
      pushToast('error', 'Could not copy link automatically. Copy it from the address bar.')
    }
  }

  if (loading) {
    return (
      <PublicLayout>
        <div className="container-narrow" style={{ paddingTop: 'var(--space-10)' }}>
          <div className="skeleton-card" style={{ marginBottom: 'var(--space-6)' }}>
            <div className="skeleton-line is-title" style={{ width: '38%', height: 28 }} />
            <div className="skeleton-line is-short" />
            <div className="skeleton-line" style={{ width: '68%' }} />
          </div>
          <SkeletonGrid count={2} withImage />
        </div>
      </PublicLayout>
    )
  }

  if (notFound) {
    return (
      <PublicLayout>
        <div className="container-narrow" style={{ paddingTop: '4rem', paddingBottom: '4rem' }}>
          <EmptyState
            icon={<GlobeIcon size={26} />}
            title="Public profile not found"
            description={`The profile "@${username}" either does not exist or has been set to private by its owner.`}
            action={
              <Link to="/" className="btn btn-primary">
                Back to Explore Developers
              </Link>
            }
          />
        </div>
      </PublicLayout>
    )
  }

  if (error || !data) {
    return (
      <PublicLayout>
        <div className="container-narrow" style={{ paddingTop: '3rem' }}>
          <AlertBanner
            variant="error"
            title="Could not load developer profile"
            message={error ?? 'An unexpected error occurred.'}
            action={
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleRetry}
              >
                <RefreshIcon size={14} />
                <span>Retry</span>
              </button>
            }
          />
        </div>
      </PublicLayout>
    )
  }

  const { developer, projects } = data
  const githubUrl = buildGithubProfileUrl(developer.githubUsername)
  const lightboxUrl = resolveAssetUrl(lightboxProject?.cardImage)

  return (
    <PublicLayout>
      {/* Developer Portfolio Header */}
      <section className="profile-banner">
        <div className="profile-banner-inner">
          <Link to="/" className="profile-back-link">
            ← Explore all developers
          </Link>

          <div className="profile-header-row">
            <div className="profile-identity">
              <div className="profile-avatar" aria-hidden="true">
                {getInitials(developer.name)}
              </div>
              <div>
                <h1 className="profile-name">{developer.name}</h1>
                <div className="profile-handle">@{developer.shareHandle}</div>
                {developer.bio && (
                  <p className="profile-bio">{developer.bio}</p>
                )}
              </div>
            </div>

            <div className="profile-actions">
              <button
                type="button"
                className="btn btn-inverse btn-sm"
                onClick={() => void handleCopyLink()}
              >
                {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                <span>{copied ? 'Link copied!' : 'Copy profile link'}</span>
              </button>
              {githubUrl && (
                <a
                  href={githubUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-inverse-outline btn-sm"
                >
                  <GitHubIcon size={15} />
                  <span>GitHub</span>
                  <ExternalLinkIcon size={13} />
                </a>
              )}
            </div>
          </div>

          <div className="profile-stats-row">
            <span className="profile-stat-pill">
              <strong>{developer.projectCount}</strong> showcased{' '}
              {developer.projectCount === 1 ? 'project' : 'projects'}
            </span>
            <span className="profile-stat-pill">
              <StarIcon size={13} />
              <strong>{totals.stars}</strong> stars
            </span>
            <span className="profile-stat-pill">
              <GitCommitIcon size={13} />
              <strong>{totals.commits}</strong> commits
            </span>
          </div>
        </div>
      </section>

      {/* Showcased Projects Grid */}
      <section className="profile-projects-section">
        <div className="directory-header">
          <div>
            <h2 className="directory-title">Showcased projects</h2>
            <p className="directory-subtitle">
              Public repositories with real GitHub metrics and AI-generated
              summaries.
            </p>
          </div>
          <span className="chip">{projects.length} public</span>
        </div>

        {projects.length === 0 ? (
          <EmptyState
            icon={<FolderGitIcon size={24} />}
            title="No showcased projects yet"
            description={`${developer.name} hasn't selected any public repository with a generated summary to display on this profile yet.`}
            action={
              <Link to="/" className="btn btn-secondary">
                Explore other developers
              </Link>
            }
          />
        ) : (
          <div className="project-showcase-grid">
            {projects.map((project) => (
              <ShowcaseProjectCard
                key={project._id}
                project={project}
                onOpenLightbox={setLightboxProject}
              />
            ))}
          </div>
        )}
      </section>

      {/* Card Lightbox Preview */}
      <Modal
        open={Boolean(lightboxProject)}
        title={lightboxProject?.name ?? 'Project Card'}
        onClose={() => setLightboxProject(null)}
        wide
        footer={
          lightboxProject && (
            <>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setLightboxProject(null)}
              >
                Close
              </button>
              <a
                href={lightboxProject.url}
                target="_blank"
                rel="noreferrer"
                className="btn btn-primary btn-sm"
              >
                <GitHubIcon size={14} />
                <span>Open on GitHub</span>
              </a>
            </>
          )
        }
      >
        {lightboxUrl && lightboxProject && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
            <img
              src={lightboxUrl}
              alt={`${lightboxProject.name} card preview`}
              className="lightbox-image"
            />
            <p className="showcase-summary">{lightboxProject.summary}</p>
          </div>
        )}
      </Modal>
    </PublicLayout>
  )
}
