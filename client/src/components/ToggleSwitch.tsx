interface ToggleSwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label?: string
  disabled?: boolean
  ariaLabel?: string
}

export function ToggleSwitch({
  checked,
  onChange,
  label,
  disabled = false,
  ariaLabel,
}: ToggleSwitchProps) {
  return (
    <div className={`toggle-row${disabled ? ' is-disabled' : ''}`}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel ?? label ?? 'Toggle'}
        disabled={disabled}
        className={`toggle-btn${checked ? ' is-checked' : ''}`}
        onClick={() => {
          if (!disabled) onChange(!checked)
        }}
      >
        <span className="toggle-thumb" />
      </button>
      {label && (
        <span
          className="toggle-label"
          onClick={() => {
            if (!disabled) onChange(!checked)
          }}
        >
          {label}
        </span>
      )}
    </div>
  )
}
