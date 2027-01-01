import { useState } from 'react'
import { LinkedInIcon, XPlatformIcon } from './Icons.tsx'

interface PostPreviewProps {
  authorName: string
  authorHandle: string
  linkedinCaption: string
  xPost: string
  hashtags: string[]
  imageUrl: string | null
  projectName: string
  repoUrl?: string | null
}

const getInitials = (name: string): string =>
  name
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase() || 'DV'

const LINKEDIN_PREVIEW_CLAMP = 260

export function PostPreview({
  authorName,
  authorHandle,
  linkedinCaption,
  xPost,
  hashtags,
  imageUrl,
  projectName,
  repoUrl,
}: PostPreviewProps) {
  const [expanded, setExpanded] = useState(false)
  const trimmedLi = linkedinCaption.trim()
  const needsClamp = trimmedLi.length > LINKEDIN_PREVIEW_CLAMP && !expanded
  const displayLi = needsClamp
    ? `${trimmedLi.slice(0, LINKEDIN_PREVIEW_CLAMP).trimEnd()}...`
    : trimmedLi

  const initials = getInitials(authorName)
  const xLen = xPost.length
  const xOver = xLen > 280

  return (
    <div className="social-preview-grid" aria-label="Live social post previews">
      {/* LinkedIn Mockup Card */}
      <article className="social-mock-card is-linkedin">
        <div className="social-mock-topbar">
          <span className="social-mock-platform-label">
            <LinkedInIcon size={14} />
            LinkedIn Post Preview
          </span>
          <span className="social-mock-pill">Feed view</span>
        </div>

        <div className="social-mock-body">
          <div className="mock-author-row">
            <div className="mock-avatar" aria-hidden="true">
              {initials}
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="mock-author-name">{authorName}</div>
              <div className="mock-author-sub">
                Developer · Building in public · Just now
              </div>
            </div>
          </div>

          <div className="mock-li-text">
            {displayLi || 'Write your LinkedIn caption to preview it here.'}
            {needsClamp && (
              <button
                type="button"
                className="mock-see-more"
                onClick={() => setExpanded(true)}
              >
                …see more
              </button>
            )}
            {expanded && trimmedLi.length > LINKEDIN_PREVIEW_CLAMP && (
              <button
                type="button"
                className="mock-see-more"
                onClick={() => setExpanded(false)}
              >
                show less
              </button>
            )}
          </div>

          {hashtags.length > 0 && (
            <div className="mock-li-hashtags">
              {hashtags.map((tag) => (
                <span key={tag} className="mock-li-tag">
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>

        {imageUrl && (
          <div className="mock-media-frame">
            <img src={imageUrl} alt={`${projectName} LinkedIn card preview`} />
          </div>
        )}

        <div className="mock-li-footer" aria-hidden="true">
          <span>Like</span>
          <span>Comment</span>
          <span>Repost</span>
          <span>Send</span>
        </div>
      </article>

      {/* X (Twitter) Mockup Card */}
      <article className="social-mock-card is-x">
        <div className="social-mock-topbar">
          <span className="social-mock-platform-label">
            <XPlatformIcon size={13} />
            X Post Preview
          </span>
          <span
            className={`social-mock-pill${xOver ? ' is-error' : ''}`}
          >
            {xLen} / 280 chars
          </span>
        </div>

        <div className="social-mock-body">
          <div className="mock-x-layout">
            <div className="mock-avatar is-x" aria-hidden="true">
              {initials}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="mock-x-head">
                <span className="mock-author-name">{authorName}</span>
                <span className="mock-author-sub">
                  @{authorHandle} · now
                </span>
              </div>

              <div className="mock-x-text">
                {xPost.trim() || 'Write your X post to preview it here.'}
              </div>

              {xOver && (
                <div className="mock-x-over-note">
                  Exceeds X&apos;s 280-character limit by {xLen - 280} chars.
                </div>
              )}

              {repoUrl && (
                <div className="mock-x-link">{repoUrl}</div>
              )}

              <div className="mock-x-footer" aria-hidden="true">
                <span>Reply</span>
                <span>Repost</span>
                <span>Like</span>
                <span>Bookmark</span>
              </div>

              <div className="mock-x-media-hint">
                Note: Posted as text when X media upload is disabled in server config.
              </div>
            </div>
          </div>
        </div>
      </article>
    </div>
  )
}
