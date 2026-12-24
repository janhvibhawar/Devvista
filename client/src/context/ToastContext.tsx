import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  CheckCircleIcon,
  AlertCircleIcon,
  InfoIcon,
  XIcon,
} from '../components/Icons.tsx'
import {
  ToastContext,
  type ToastContextValue,
  type ToastItem,
  type ToastType,
} from './useToast.ts'

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const timersRef = useRef<Map<string, number>>(new Map())

  const dismissToast = useCallback((id: string) => {
    const timer = timersRef.current.get(id)
    if (timer !== undefined) {
      window.clearTimeout(timer)
      timersRef.current.delete(id)
    }
    setToasts((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const pushToast = useCallback(
    (type: ToastType, message: string, durationMs = 4200) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      setToasts((prev) => [...prev.slice(-4), { id, type, message }])
      const timer = window.setTimeout(() => {
        dismissToast(id)
      }, durationMs)
      timersRef.current.set(id, timer)
    },
    [dismissToast]
  )

  const value = useMemo<ToastContextValue>(
    () => ({ pushToast, dismissToast }),
    [pushToast, dismissToast]
  )

  const renderIcon = (type: ToastType) => {
    if (type === 'success') return <CheckCircleIcon size={17} />
    if (type === 'error' || type === 'warning')
      return <AlertCircleIcon size={17} />
    return <InfoIcon size={17} />
  }

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-container" aria-live="polite" aria-atomic="true">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast toast-${toast.type}`} role="status">
            <span style={{ flexShrink: 0, marginTop: 2 }}>
              {renderIcon(toast.type)}
            </span>
            <div className="toast-body">{toast.message}</div>
            <button
              type="button"
              className="toast-dismiss"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
            >
              <XIcon size={15} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
