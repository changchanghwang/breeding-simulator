import { useId, useRef, useState } from 'react'

/** A preset or a player-defined value; imported and earlier custom values remain editable. */
export function ChoiceField({
  label,
  value,
  options,
  onChange,
  labels = {},
  custom = true,
  wide = false,
  maxLength = 180,
  uppercase = false,
  required = false,
}: {
  label: string
  value: string
  options: readonly string[]
  onChange: (value: string) => void
  labels?: Record<string, string>
  custom?: boolean
  wide?: boolean
  maxLength?: number
  uppercase?: boolean
  required?: boolean
}) {
  const id = useId()
  const customRef = useRef<HTMLInputElement>(null)
  const [typing, setTyping] = useState(false)
  const manual = custom && (typing || !options.includes(value))
  return (
    <div className={'studio-field' + (wide ? ' wide' : '')}>
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={manual ? '__custom__' : value}
        onChange={(e) => {
          const selected = e.target.value
          setTyping(selected === '__custom__')
          if (selected === '__custom__') {
            onChange('')
            requestAnimationFrame(() => customRef.current?.focus())
          } else onChange(selected)
        }}
      >
        {options.map((option) => (
          <option value={option} key={option}>
            {Object.hasOwn(labels, option) ? labels[option] : option}
          </option>
        ))}
        {custom && <option value="__custom__">기타 · 직접 입력</option>}
      </select>
      {manual && (
        <input
          ref={customRef}
          data-scenario-condition={required ? '' : undefined}
          required={required}
          pattern={uppercase ? '[A-Z]{3}' : undefined}
          title={uppercase ? '영문 대문자 세 자리 통화 코드' : undefined}
          aria-label={label + ' 직접 입력'}
          maxLength={maxLength}
          placeholder={label + ' 입력'}
          value={value}
          onChange={(e) => onChange(uppercase ? e.target.value.toUpperCase() : e.target.value)}
        />
      )}
    </div>
  )
}
