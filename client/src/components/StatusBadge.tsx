import type {
  ConnectionStatus,
  PlatformPublishState,
  PostingMode,
  ScheduledJobStatus,
} from '../types/api.ts'

export type BadgeStatus =
  | PlatformPublishState
  | ConnectionStatus
  | ScheduledJobStatus
  | PostingMode
  | 'approved'
  | 'pending_approval'
  | 'public'
  | 'private'
  | 'paused'

interface BadgeConfig {
  label: string
  tone: 'neutral' | 'accent' | 'success' | 'warning' | 'info' | 'danger' | 'muted'
  pulse?: boolean
}

const STATUS_MAP: Record<BadgeStatus, BadgeConfig> = {
  draft: { label: 'Draft', tone: 'neutral' },
  scheduled: { label: 'Scheduled', tone: 'warning' },
  publishing: { label: 'Publishing', tone: 'info', pulse: true },
  published: { label: 'Published', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
  pending: { label: 'Pending', tone: 'warning' },
  processing: { label: 'Processing', tone: 'info', pulse: true },
  completed: { label: 'Completed', tone: 'success' },
  partial_failed: { label: 'Partial failed', tone: 'danger' },
  canceled: { label: 'Canceled', tone: 'muted' },
  connected: { label: 'Connected', tone: 'success' },
  expired: { label: 'Expired', tone: 'danger' },
  disconnected: { label: 'Not connected', tone: 'neutral' },
  manual: { label: 'Manual', tone: 'neutral' },
  automatic: { label: 'Automatic', tone: 'accent' },
  approved: { label: 'Approved', tone: 'success' },
  pending_approval: { label: 'Needs approval', tone: 'warning' },
  public: { label: 'Public', tone: 'success' },
  private: { label: 'Private', tone: 'neutral' },
  paused: { label: 'Paused', tone: 'warning' },
}

interface StatusBadgeProps {
  status: BadgeStatus
  label?: string
  showDot?: boolean
}

export function StatusBadge({
  status,
  label,
  showDot = true,
}: StatusBadgeProps) {
  const config = STATUS_MAP[status]
  return (
    <span
      className={`badge badge-${config.tone}${config.pulse ? ' badge-pulse' : ''}`}
    >
      {showDot && <span className="badge-dot" aria-hidden="true" />}
      {label ?? config.label}
    </span>
  )
}
