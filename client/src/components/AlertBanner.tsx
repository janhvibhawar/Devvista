import type { ReactNode } from 'react'
import { AlertCircleIcon, CheckCircleIcon, InfoIcon } from './Icons.tsx'

export type AlertVariant = 'info' | 'success' | 'warning' | 'error'

interface AlertBannerProps {
  variant?: AlertVariant
  title?: string
  message: string
  action?: ReactNode
}

export function AlertBanner({
  variant = 'info',
  title,
  message,
  action,
}: AlertBannerProps) {
  const renderIcon = () => {
    if (variant === 'success') return <CheckCircleIcon size={17} />
    if (variant === 'warning' || variant === 'error') {
      return <AlertCircleIcon size={17} />
    }
    return <InfoIcon size={17} />
  }

  return (
    <div
      className={`alert alert-${variant}`}
      role={variant === 'error' ? 'alert' : 'status'}
    >
      <div className="alert-content">
        <span className="alert-icon">{renderIcon()}</span>
        <div>
          {title && <p className="alert-title">{title}</p>}
          <p className="alert-message">{message}</p>
        </div>
      </div>
      {action && <div className="alert-actions">{action}</div>}
    </div>
  )
}
