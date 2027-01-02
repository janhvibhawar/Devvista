import { Link } from 'react-router-dom'
import {
  ActivityIcon,
  BrandLogoIcon,
  GitCommitIcon,
  GitHubIcon,
  LinkedInIcon,
  SparklesIcon,
  XPlatformIcon,
} from './Icons.tsx'

// Deterministic decorative heatmap pattern (pure brand artwork, not user data)
const HEAT_PATTERN = [
  0, 1, 2, 1, 0, 2, 3, 2, 1, 0, 1, 3, 4, 2, 1, 2, 3, 1,
  1, 2, 3, 2, 1, 0, 2, 4, 3, 1, 2, 2, 3, 4, 2, 1, 2, 3,
  2, 3, 4, 2, 1, 2, 3, 2, 1, 2, 4, 3, 2, 3, 4, 2, 1, 2,
  1, 0, 2, 3, 4, 2, 1, 3, 2, 1, 0, 2, 3, 2, 1, 3, 4, 2,
  0, 2, 1, 3, 2, 3, 4, 2, 2, 1, 3, 4, 2, 1, 2, 1, 3, 4,
]

const SAMPLE_WORKFLOW_COMMITS = [
  { sha: 'a3f9c21', msg: 'feat: sync repository language breakdown' },
  { sha: '7b4d1e8', msg: 'feat: generate 1200x630 project card PNG' },
  { sha: 'e21a09c', msg: 'chore: queue scheduled LinkedIn + X release' },
]

interface AuthVisualPanelProps {
  headline: string
  copy: string
}

export function AuthVisualPanel({ headline, copy }: AuthVisualPanelProps) {
  return (
    <aside className="auth-visual-panel" aria-label="DevVista platform overview">
      <div className="auth-visual-top">
        <Link to="/" className="auth-brand-inverse">
          <span className="brand-mark" style={{ background: '#6D5CE7' }}>
            <BrandLogoIcon size={18} />
          </span>
          <span>DevVista</span>
        </Link>
      </div>

      <div className="auth-visual-middle">
        <h1 className="auth-visual-headline">{headline}</h1>
        <p className="auth-visual-copy">{copy}</p>

        <div className="auth-stage" aria-hidden="true">
          {/* Animated contribution graph artwork */}
          <div className="auth-stage-card">
            <div className="auth-stage-header">
              <span className="auth-stage-title">
                <ActivityIcon size={14} />
                GitHub Activity Stream
              </span>
              <span className="auth-stage-tag">Auto-synced</span>
            </div>
            <div className="auth-heatmap">
              {HEAT_PATTERN.map((level, idx) => (
                <span
                  key={idx}
                  className="auth-heat-cell"
                  data-l={level}
                  style={{ animationDelay: `${(idx % 18) * 140}ms` }}
                />
              ))}
            </div>
          </div>

          <div className="auth-stage-row">
            {/* Live commit feed */}
            <div className="auth-stage-card">
              <div className="auth-stage-header" style={{ marginBottom: '0.6rem' }}>
                <span className="auth-stage-title">
                  <GitCommitIcon size={14} />
                  Recent Activity
                </span>
                <span className="status-beacon is-live" />
              </div>
              <div className="auth-activity-list">
                {SAMPLE_WORKFLOW_COMMITS.map((item, idx) => (
                  <div
                    key={item.sha}
                    className="auth-activity-item"
                    style={{ animationDelay: `${120 + idx * 140}ms` }}
                  >
                    <span className="auth-activity-sha">{item.sha}</span>
                    <span className="auth-activity-msg">{item.msg}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Connected platforms publishing workflow */}
            <div className="auth-stage-card">
              <div className="auth-stage-header" style={{ marginBottom: '0.6rem' }}>
                <span className="auth-stage-title">Publish Flow</span>
                <span className="status-beacon is-active" />
              </div>
              <div className="auth-pipeline">
                <div className="auth-pipe-node">
                  <span className="auth-pipe-icon">
                    <GitHubIcon size={16} />
                  </span>
                  <span>GitHub</span>
                </div>
                <span className="auth-pipe-line" />
                <div className="auth-pipe-node">
                  <span className="auth-pipe-icon is-ai">
                    <SparklesIcon size={15} />
                  </span>
                  <span>AI Card</span>
                </div>
                <span className="auth-pipe-line" />
                <div className="auth-pipe-node">
                  <div style={{ display: 'flex', gap: 4 }}>
                    <span className="auth-pipe-icon" style={{ width: 28, height: 28 }}>
                      <LinkedInIcon size={13} />
                    </span>
                    <span className="auth-pipe-icon" style={{ width: 28, height: 28 }}>
                      <XPlatformIcon size={12} />
                    </span>
                  </div>
                  <span>Publish</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="auth-visual-bottom">
        <span>Real GitHub data · Encrypted OAuth · JWT secured</span>
        <span>Built by Team Bit &amp; Byte</span>
      </div>
    </aside>
  )
}
