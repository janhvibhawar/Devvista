import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { ContributionDay, ContributionsResponse } from '../types/api.ts'
import { FlameIcon, GitHubIcon, RefreshIcon } from './Icons.tsx'

interface ContributionGraphProps {
  data: ContributionsResponse | null
  loading: boolean
  onRefresh: () => void
}

const getLevel = (count: number, maxCount: number): number => {
  if (count <= 0) return 0
  if (maxCount <= 1) return 2
  const ratio = count / maxCount
  if (ratio <= 0.25) return 1
  if (ratio <= 0.5) return 2
  if (ratio <= 0.75) return 3
  return 4
}

const formatFullDate = (isoDate: string): string => {
  const d = new Date(`${isoDate}T00:00:00`)
  if (Number.isNaN(d.getTime())) return isoDate
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

const getMonthLabels = (weeks: ContributionDay[][]): string[] => {
  let lastMonth = -1
  return weeks.map((week) => {
    const firstDay = week[0]
    if (!firstDay) return ''
    const month = new Date(`${firstDay.date}T00:00:00`).getMonth()
    if (month !== lastMonth) {
      lastMonth = month
      return new Date(`${firstDay.date}T00:00:00`).toLocaleDateString(undefined, {
        month: 'short',
      })
    }
    return ''
  })
}

export function ContributionGraph({
  data,
  loading,
  onRefresh,
}: ContributionGraphProps) {
  const [selectedDay, setSelectedDay] = useState<ContributionDay | null>(null)
  const [hoveredDay, setHoveredDay] = useState<ContributionDay | null>(null)

  const stats = useMemo(() => {
    const weeks = data?.weeks ?? []
    const allDays = weeks.flat()
    const maxCount = allDays.reduce((m, d) => Math.max(m, d.count), 0)
    const activeDays = allDays.filter((d) => d.count > 0).length

    let longestStreak = 0
    let running = 0
    for (const day of allDays) {
      if (day.count > 0) {
        running += 1
        if (running > longestStreak) longestStreak = running
      } else {
        running = 0
      }
    }

    let currentStreak = 0
    for (let i = allDays.length - 1; i >= 0; i--) {
      const day = allDays[i]
      if (!day) continue
      if (day.count > 0) {
        currentStreak += 1
      } else if (i === allDays.length - 1) {
        // Allow today to be 0 without breaking yesterday's active streak
        continue
      } else {
        break
      }
    }

    return {
      maxCount,
      activeDays,
      longestStreak,
      currentStreak,
      monthLabels: getMonthLabels(weeks),
    }
  }, [data])

  const activeInspectDay = hoveredDay ?? selectedDay
  const weeks = data?.weeks ?? []

  return (
    <section className="card contrib-card" aria-label="GitHub contribution activity">
      <div className="card-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <GitHubIcon size={17} />
            <h2 className="card-title">Contribution activity</h2>
            {data && (
              <span
                className={`badge ${data.source === 'github_graphql' ? 'badge-success' : 'badge-neutral'}`}
              >
                <span className="badge-dot" aria-hidden="true" />
                {data.source === 'github_graphql'
                  ? 'Live GitHub'
                  : 'Synced commits'}
              </span>
            )}
          </div>
          <p className="card-subtitle">
            {data?.source === 'github_graphql'
              ? `Real 52-week contribution history for @${data.githubUsername ?? 'github'}`
              : data?.connected
                ? 'Fallback from cached project commits — click refresh to retry live GitHub sync.'
                : 'Connect GitHub to load your full 52-week contribution calendar.'}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
          {!data?.connected && !loading && (
            <Link to="/connect" className="btn btn-primary btn-sm">
              Connect GitHub
            </Link>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onRefresh}
            disabled={loading}
            aria-label="Refresh contribution graph"
          >
            <RefreshIcon size={14} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <div className="card-body">
        {loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
            <div style={{ display: 'flex', gap: 'var(--space-6)' }}>
              <div className="skeleton-line" style={{ width: 90, height: 28 }} />
              <div className="skeleton-line" style={{ width: 90, height: 28 }} />
              <div className="skeleton-line" style={{ width: 90, height: 28 }} />
            </div>
            <div className="skeleton-block" style={{ height: 112 }} />
          </div>
        ) : (
          <>
            <div className="contrib-stats-row" style={{ marginBottom: 'var(--space-4)' }}>
              <div className="contrib-stat">
                <span className="contrib-stat-value">
                  {data?.totalContributions ?? 0}
                </span>
                <span className="contrib-stat-label">
                  {data?.source === 'github_graphql'
                    ? 'Contributions (1y)'
                    : 'Synced commits'}
                </span>
              </div>
              <div className="contrib-stat">
                <span
                  className="contrib-stat-value"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                >
                  <FlameIcon size={17} />
                  {stats.currentStreak}d
                </span>
                <span className="contrib-stat-label">Current streak</span>
              </div>
              <div className="contrib-stat">
                <span className="contrib-stat-value">{stats.longestStreak}d</span>
                <span className="contrib-stat-label">Longest streak</span>
              </div>
              <div className="contrib-stat">
                <span className="contrib-stat-value">{stats.activeDays}</span>
                <span className="contrib-stat-label">Active days</span>
              </div>
            </div>

            {weeks.length > 0 && (
              <div className="contrib-scroll">
                <div className="contrib-grid-wrap">
                  <div
                    className="contrib-months"
                    style={{
                      gridTemplateColumns: `repeat(${weeks.length}, 12px)`,
                    }}
                  >
                    {stats.monthLabels.map((label, idx) => (
                      <span key={idx}>{label}</span>
                    ))}
                  </div>
                  <div className="contrib-body">
                    <div className="contrib-weekdays" aria-hidden="true">
                      <span />
                      <span>Mon</span>
                      <span />
                      <span>Wed</span>
                      <span />
                      <span>Fri</span>
                      <span />
                    </div>
                    <div className="contrib-weeks" role="grid" aria-label="Contributions heatmap">
                      {weeks.map((week, wIdx) => (
                        <div key={wIdx} className="contrib-week" role="row">
                          {week.map((day) => {
                            const level = getLevel(day.count, stats.maxCount)
                            const isSelected = selectedDay?.date === day.date
                            return (
                              <button
                                key={day.date}
                                type="button"
                                role="gridcell"
                                className={`contrib-cell${isSelected ? ' is-selected' : ''}`}
                                data-level={level}
                                aria-label={`${day.count} contribution${day.count === 1 ? '' : 's'} on ${formatFullDate(day.date)}`}
                                title={`${day.count} contribution${day.count === 1 ? '' : 's'} on ${formatFullDate(day.date)}`}
                                onMouseEnter={() => setHoveredDay(day)}
                                onMouseLeave={() => setHoveredDay(null)}
                                onFocus={() => setHoveredDay(day)}
                                onBlur={() => setHoveredDay(null)}
                                onClick={() =>
                                  setSelectedDay((prev) =>
                                    prev?.date === day.date ? null : day
                                  )
                                }
                              />
                            )
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="contrib-footer">
              <div>
                {activeInspectDay ? (
                  <span className="contrib-detail-pill">
                    {activeInspectDay.count}{' '}
                    {activeInspectDay.count === 1
                      ? 'contribution'
                      : 'contributions'}{' '}
                    · {formatFullDate(activeInspectDay.date)}
                  </span>
                ) : (
                  <span>Hover or click any square to inspect daily activity.</span>
                )}
              </div>

              <div className="contrib-legend" aria-label="Intensity legend">
                <span>Less</span>
                {[0, 1, 2, 3, 4].map((lvl) => (
                  <span key={lvl} className="contrib-cell" data-level={lvl} />
                ))}
                <span>More</span>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
