import { CalendarIcon } from './Icons.tsx'

interface ScheduleDateTimePickerProps {
  idPrefix: string
  value: string // YYYY-MM-DDTHH:mm (24-hr internal representation)
  onChange: (nextValue: string) => void
}

const HOURS_12 = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
const MINUTES_60 = Array.from({ length: 60 }, (_, i) => i)

const pad2 = (n: number): string => String(n).padStart(2, '0')

const getTodayDateString = (): string => {
  const now = new Date()
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`
}

const parseValue = (value: string) => {
  const [datePart = getTodayDateString(), timePart = '09:00'] = value.split('T')
  const [rawH = '9', rawM = '0'] = timePart.split(':')
  const hour24 = Number.parseInt(rawH, 10)
  const minute = Number.parseInt(rawM, 10)

  const safeH24 = Number.isFinite(hour24) ? Math.min(23, Math.max(0, hour24)) : 9
  const safeMin = Number.isFinite(minute) ? Math.min(59, Math.max(0, minute)) : 0
  const period: 'AM' | 'PM' = safeH24 >= 12 ? 'PM' : 'AM'
  const hour12 = safeH24 % 12 === 0 ? 12 : safeH24 % 12

  return {
    date: datePart || getTodayDateString(),
    hour12,
    minute: safeMin,
    period,
  }
}

const composeValue = (
  date: string,
  hour12: number,
  minute: number,
  period: 'AM' | 'PM'
): string => {
  let hour24 = hour12 % 12
  if (period === 'PM') hour24 += 12
  return `${date}T${pad2(hour24)}:${pad2(minute)}`
}

export function ScheduleDateTimePicker({
  idPrefix,
  value,
  onChange,
}: ScheduleDateTimePickerProps) {
  const { date, hour12, minute, period } = parseValue(value)
  const minDate = getTodayDateString()

  return (
    <div className="dt-picker-grid">
      {/* Separate Date Block */}
      <div className="dt-block">
        <label htmlFor={`${idPrefix}-date`} className="form-label">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            <CalendarIcon size={14} />
            Date
          </span>
        </label>
        <input
          id={`${idPrefix}-date`}
          type="date"
          className="input"
          min={minDate}
          value={date}
          onChange={(e) => {
            if (!e.target.value) return
            onChange(composeValue(e.target.value, hour12, minute, period))
          }}
        />
      </div>

      {/* Separate 12-Hour Time Block */}
      <div className="dt-block">
        <span className="form-label">
          <span>Time (12-hour)</span>
          <span className="form-hint mono">
            {pad2(hour12)}:{pad2(minute)} {period}
          </span>
        </span>
        <div className="time-12h-row">
          <select
            id={`${idPrefix}-hour`}
            className="select time-select"
            aria-label="Hour"
            value={hour12}
            onChange={(e) =>
              onChange(
                composeValue(date, Number(e.target.value), minute, period)
              )
            }
          >
            {HOURS_12.map((h) => (
              <option key={h} value={h}>
                {pad2(h)}
              </option>
            ))}
          </select>

          <span className="time-colon" aria-hidden="true">
            :
          </span>

          <select
            id={`${idPrefix}-minute`}
            className="select time-select"
            aria-label="Minute"
            value={minute}
            onChange={(e) =>
              onChange(
                composeValue(date, hour12, Number(e.target.value), period)
              )
            }
          >
            {MINUTES_60.map((m) => (
              <option key={m} value={m}>
                {pad2(m)}
              </option>
            ))}
          </select>

          <div
            className="ampm-toggle"
            role="group"
            aria-label="AM or PM"
          >
            <button
              type="button"
              className={`ampm-btn${period === 'AM' ? ' is-active' : ''}`}
              aria-pressed={period === 'AM'}
              onClick={() => onChange(composeValue(date, hour12, minute, 'AM'))}
            >
              AM
            </button>
            <button
              type="button"
              className={`ampm-btn${period === 'PM' ? ' is-active' : ''}`}
              aria-pressed={period === 'PM'}
              onClick={() => onChange(composeValue(date, hour12, minute, 'PM'))}
            >
              PM
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
