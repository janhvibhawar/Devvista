interface LoadingStateProps {
  label?: string
}

export function LoadingState({ label = 'Loading...' }: LoadingStateProps) {
  return (
    <div className="loading-state" role="status" aria-live="polite">
      <span className="spinner spinner-lg" aria-hidden="true" />
      <span>{label}</span>
    </div>
  )
}

interface SkeletonGridProps {
  count?: number
  withImage?: boolean
}

export function SkeletonGrid({
  count = 3,
  withImage = false,
}: SkeletonGridProps) {
  return (
    <div className="skeleton-grid" aria-hidden="true">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="skeleton-card">
          {withImage && <div className="skeleton-block" />}
          <div className="skeleton-line is-title" />
          <div className="skeleton-line" />
          <div className="skeleton-line is-short" />
        </div>
      ))}
    </div>
  )
}
