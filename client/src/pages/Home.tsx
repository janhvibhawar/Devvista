import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ApiError,
  buildGithubProfileUrl,
  resolveAssetUrl,
} from '../api/client.ts'
import { searchPublicDevelopers } from '../api/endpoints.ts'
import { AlertBanner } from '../components/AlertBanner.tsx'
import { EmptyState } from '../components/EmptyState.tsx'
import {
  ArrowRightIcon,
  GitCommitIcon,
  GitHubIcon,
  GlobeIcon,
  RefreshIcon,
  SearchIcon,
  SparklesIcon,
  StarIcon,
  XIcon,
} from '../components/Icons.tsx'
import { SkeletonGrid } from '../components/LoadingState.tsx'
import { PublicLayout } from '../components/PublicLayout.tsx'
import { useAuth } from '../context/useAuth.ts'
import { usePageTitle } from '../hooks/usePageTitle.ts'
import type { PublicDeveloperSummary, PublicProject } from '../types/api.ts'

const getInitials = (name: string): string =>
  name
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase() || 'DV'

function ProjectPreviewRow({ project }: { project: PublicProject }) {
  const [imgFailed, setImgFailed] = useState(false)
  const imageUrl = resolveAssetUrl(project.cardImage)

  return (
    <div className="dev-preview-item">
      <div className="dev-preview-thumb">
        {imageUrl && !imgFailed ? (
          <img
            src={imageUrl}
            alt={`${project.name} project card`}
            loading="lazy"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <span>{project.language ?? 'CODE'}</span>
        )}
      </div>
      <div className="dev-preview-content">
        <div className="dev-preview-name">{project.name}</div>
        <p className="dev-preview-summary">{project.summary}</p>
        <div className="dev-preview-stats">
          {project.language && <span>{project.language}</span>}
          <span className="stat-inline">
            <StarIcon size={12} />
            {project.stars}
          </span>
          <span className="stat-inline">
            <GitCommitIcon size={12} />
            {project.commitCount}
          </span>
        </div>
      </div>
    </div>
  )
}

export default function Home() {
  usePageTitle('Explore Developers')
  const { isAuthenticated } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const initialQuery = searchParams.get('q') ?? ''

  const [queryInput, setQueryInput] = useState(initialQuery)
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery)
  const [developers, setDevelopers] = useState<PublicDeveloperSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [retryTick, setRetryTick] = useState(0)

  // Debounce search input by 300ms and mirror in ?q= only when query changes
  useEffect(() => {
    const trimmed = queryInput.trim()
    if (trimmed === debouncedQuery) return

    const timer = window.setTimeout(() => {
      setLoading(true)
      setError(null)
      setDebouncedQuery(trimmed)
      if (trimmed) {
        setSearchParams({ q: trimmed }, { replace: true })
      } else {
        setSearchParams({}, { replace: true })
      }
    }, 300)

    return () => window.clearTimeout(timer)
  }, [queryInput, debouncedQuery, setSearchParams])

  useEffect(() => {
    let active = true

    const run = async () => {
      try {
        const res = await searchPublicDevelopers(debouncedQuery)
        if (!active) return
        setDevelopers(res.developers ?? [])
        setError(null)
      } catch (err) {
        if (!active) return
        if (err instanceof ApiError) {
          setError(err.message)
        } else {
          setError(
            'Unable to load public developers right now. Make sure the backend server is running.'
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
  }, [debouncedQuery, retryTick])

  const scrollToDirectory = () => {
    const el = document.getElementById('developer-directory')
    el?.scrollIntoView({ behavior: 'smooth' })
  }

  return (
    <PublicLayout>
      {/* Hero Section */}
      <section className="hero-section">
        <div className="hero-inner">
          <span className="hero-eyebrow">
            <SparklesIcon size={13} />
            Live GitHub Portfolios · No Login Required to Browse
          </span>

          <h1 className="hero-title">
            Discover developers through{' '}
            <span className="hero-title-accent">real shipped work</span>
          </h1>

          <p className="hero-subtitle">
            DevVista transforms GitHub repositories, languages, and commit
            activity into recruiter-ready summaries, visual project cards, and
            shareable public portfolios.
          </p>

          <div className="hero-actions">
            {isAuthenticated ? (
              <Link to="/dashboard" className="btn btn-inverse btn-lg">
                <span>Open Dashboard</span>
                <ArrowRightIcon size={16} />
              </Link>
            ) : (
              <Link to="/register" className="btn btn-inverse btn-lg">
                <span>Create your portfolio</span>
                <ArrowRightIcon size={16} />
              </Link>
            )}
            <button
              type="button"
              className="btn btn-inverse-outline btn-lg"
              onClick={scrollToDirectory}
            >
              Browse developers
            </button>
          </div>

          <div className="hero-search-wrap">
            <form
              className="hero-search-bar"
              onSubmit={(e) => {
                e.preventDefault()
                setDebouncedQuery(queryInput.trim())
                scrollToDirectory()
              }}
              role="search"
              aria-label="Search public developers"
            >
              <span className="hero-search-icon">
                <SearchIcon size={18} />
              </span>
              <input
                type="search"
                className="hero-search-input"
                placeholder="Search developers by name, GitHub username, or handle..."
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                aria-label="Search public developers"
              />
              {queryInput && (
                <button
                  type="button"
                  className="hero-search-clear"
                  onClick={() => setQueryInput('')}
                  aria-label="Clear search"
                >
                  <XIcon size={16} />
                </button>
              )}
              <button type="submit" className="btn btn-primary btn-sm">
                Search
              </button>
            </form>
            <p className="hero-search-hint">
              Only public developer profiles with at least one summarized public
              project appear here.
            </p>
          </div>
        </div>
      </section>

      {/* Workflow Overview Strip */}
      <section className="workflow-strip" aria-label="How DevVista works">
        <div className="workflow-strip-inner">
          <div className="workflow-step">
            <span className="workflow-step-num">01</span>
            <div>
              <h2 className="workflow-step-title">Connect GitHub</h2>
              <p className="workflow-step-desc">
                Import real repositories, language breakdowns, stars, and commit
                history.
              </p>
            </div>
          </div>
          <div className="workflow-step">
            <span className="workflow-step-num">02</span>
            <div>
              <h2 className="workflow-step-title">Generate copy &amp; cards</h2>
              <p className="workflow-step-desc">
                Create AI summaries, LinkedIn &amp; X drafts, and 1200×630 PNG
                project cards.
              </p>
            </div>
          </div>
          <div className="workflow-step">
            <span className="workflow-step-num">03</span>
            <div>
              <h2 className="workflow-step-title">Publish &amp; showcase</h2>
              <p className="workflow-step-desc">
                Schedule posts automatically and share your public portfolio
                link anywhere.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Developer Directory */}
      <section id="developer-directory" className="directory-section">
        <div className="directory-header">
          <div>
            <h2 className="directory-title">
              {debouncedQuery
                ? `Search results for "${debouncedQuery}"`
                : 'Featured public developers'}
            </h2>
            <p className="directory-subtitle">
              Click any profile to view their full project showcase and card
              gallery.
            </p>
          </div>

          <div className="directory-meta">
            {!loading && !error && (
              <span className="chip">
                {developers.length}{' '}
                {developers.length === 1 ? 'developer' : 'developers'}
              </span>
            )}
            {debouncedQuery && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setQueryInput('')}
              >
                Reset search
              </button>
            )}
          </div>
        </div>

        {error && (
          <div style={{ marginBottom: 'var(--space-6)' }}>
            <AlertBanner
              variant="error"
              title="Could not load developer directory"
              message={error}
              action={
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setLoading(true)
                    setError(null)
                    setRetryTick((t) => t + 1)
                  }}
                >
                  <RefreshIcon size={14} />
                  <span>Retry</span>
                </button>
              }
            />
          </div>
        )}

        {loading ? (
          <SkeletonGrid count={3} withImage />
        ) : !error && developers.length === 0 ? (
          <EmptyState
            icon={<GlobeIcon size={24} />}
            title={
              debouncedQuery
                ? 'No matching developers found'
                : 'No public developer portfolios yet'
            }
            description={
              debouncedQuery
                ? `We could not find any public developer matching "${debouncedQuery}". Try a different name, GitHub username, or handle.`
                : 'Once a developer marks their profile public and showcases at least one public project with an AI summary, they will appear here.'
            }
            action={
              debouncedQuery ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setQueryInput('')}
                >
                  Clear search
                </button>
              ) : (
                <Link
                  to={isAuthenticated ? '/projects' : '/register'}
                  className="btn btn-primary"
                >
                  {isAuthenticated
                    ? 'Showcase your projects'
                    : 'Build the first portfolio'}
                </Link>
              )
            }
          />
        ) : (
          <div className="dev-grid">
            {developers.map((dev) => {
              const githubUrl = buildGithubProfileUrl(dev.githubUsername)
              const profileHref = `/profile/${encodeURIComponent(dev.shareHandle)}`

              return (
                <article key={dev._id} className="card card-interactive dev-card">
                  <div className="dev-card-body">
                    <div className="dev-card-top">
                      <div className="dev-identity">
                        <div className="dev-avatar" aria-hidden="true">
                          {getInitials(dev.name)}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <h3 className="dev-name">{dev.name}</h3>
                          <div className="dev-handle">@{dev.shareHandle}</div>
                        </div>
                      </div>
                      {githubUrl && (
                        <a
                          href={githubUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="dev-github-icon-link"
                          aria-label={`${dev.name} on GitHub`}
                          title="Open GitHub profile"
                        >
                          <GitHubIcon size={17} />
                        </a>
                      )}
                    </div>

                    {dev.bio && <p className="dev-bio">{dev.bio}</p>}

                    <div className="dev-chips-row">
                      <span className="badge badge-accent">
                        {dev.projectCount}{' '}
                        {dev.projectCount === 1 ? 'project' : 'projects'}
                      </span>
                      {dev.topLanguages.map((lang) => (
                        <span key={lang} className="chip">
                          {lang}
                        </span>
                      ))}
                    </div>

                    {dev.featuredProjects.length > 0 && (
                      <div className="dev-previews">
                        <div className="dev-previews-label">
                          Featured showcases
                        </div>
                        {dev.featuredProjects.map((project) => (
                          <ProjectPreviewRow
                            key={project._id}
                            project={project}
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="dev-card-footer">
                    <span className="dev-handle">
                      /profile/{dev.shareHandle}
                    </span>
                    <Link to={profileHref} className="btn btn-primary btn-sm">
                      <span>View profile</span>
                      <ArrowRightIcon size={14} />
                    </Link>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>
    </PublicLayout>
  )
}
