export function DashboardSkeleton() {
  return (
    <div className="dash-skeleton-stack" aria-busy="true" aria-label="Loading dashboard">
      <div className="skeleton-card" style={{ padding: 'var(--space-6)' }}>
        <div className="skeleton-line is-title" style={{ width: '36%' }} />
        <div className="skeleton-line" style={{ width: '100%', height: 10 }} />
        <div className="dash-skeleton-kpis" style={{ marginTop: 8 }}>
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton-block" style={{ height: 82 }} />
          ))}
        </div>
      </div>

      <div className="dash-skeleton-kpis">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="skeleton-card">
            <div className="skeleton-line is-short" />
            <div className="skeleton-line is-title" style={{ height: 28, width: '48%' }} />
            <div className="skeleton-line" style={{ width: '70%' }} />
          </div>
        ))}
      </div>

      <div className="skeleton-card" style={{ padding: 'var(--space-6)' }}>
        <div className="skeleton-line is-title" style={{ width: '28%' }} />
        <div className="skeleton-block" style={{ height: 118 }} />
      </div>

      <div className="dash-skeleton-two">
        <div className="skeleton-card" style={{ minHeight: 220 }}>
          <div className="skeleton-line is-title" />
          <div className="skeleton-block" style={{ height: 130 }} />
        </div>
        <div className="skeleton-card" style={{ minHeight: 220 }}>
          <div className="skeleton-line is-title" />
          <div className="skeleton-line" style={{ height: 48 }} />
          <div className="skeleton-line" style={{ height: 48 }} />
          <div className="skeleton-line" style={{ height: 48 }} />
        </div>
      </div>
    </div>
  )
}
