import { useState } from 'react'
import { EyeIcon, EyeOffIcon } from './Icons.tsx'

interface PasswordInputProps {
  id: string
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  placeholder?: string
  autoComplete?: string
  maxLength?: number
  invalid?: boolean
  describedBy?: string
  required?: boolean
}

export function PasswordInput({
  id,
  value,
  onChange,
  onBlur,
  placeholder = 'Enter your password',
  autoComplete,
  maxLength,
  invalid = false,
  describedBy,
  required = false,
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false)

  return (
    <div className="password-input-wrap">
      <input
        id={id}
        type={visible ? 'text' : 'password'}
        className={`input${invalid ? ' is-invalid' : ''}`}
        placeholder={placeholder}
        autoComplete={autoComplete}
        value={value}
        maxLength={maxLength}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        required={required}
      />
      <button
        type="button"
        className="password-eye-btn"
        onClick={() => setVisible((prev) => !prev)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        title={visible ? 'Hide password' : 'Show password'}
      >
        {visible ? <EyeOffIcon size={17} /> : <EyeIcon size={17} />}
      </button>
    </div>
  )
}
