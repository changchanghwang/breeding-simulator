import type { IndustryQuestion } from '../ai'
import { CurrencyInput } from '../ui/CurrencyInput'
import { ChoiceField } from './ChoiceField'
import { industryMoneyLabel } from './catalog'

export function IndustrySettingField({
  label,
  value,
  currency,
  question,
  onChange,
}: {
  label: string
  value: string | number
  currency: string
  question?: IndustryQuestion
  onChange: (value: string | number) => void
}) {
  const monetary =
    industryMoneyLabel.test(label) && !/%|비율|비중|[률율]|등급|방식|주기|기준|정책|통화/.test(label)
  const numeric = typeof value === 'number' || typeof question?.suggestion === 'number'
  if (!monetary && !numeric && question?.choices.length) {
    return (
      <ChoiceField
        label={label}
        value={String(value)}
        options={[...new Set([String(question.suggestion), ...question.choices])]}
        onChange={onChange}
        maxLength={800}
      />
    )
  }
  return (
    <label className="field studio-field">
      <span>
        {label}
        {monetary && <small>{currency}</small>}
      </span>
      {monetary ? (
        <CurrencyInput
          data-scenario-condition=""
          aria-label={label}
          currency={currency}
          value={value}
          required
          onValueChange={(digits) => onChange(digits === '' ? NaN : Number(digits))}
        />
      ) : (
        <input
          data-scenario-condition=""
          aria-label={label}
          type={numeric ? 'number' : 'text'}
          required={numeric}
          value={Number.isNaN(value) ? '' : value}
          maxLength={800}
          step={numeric ? (/개체 수|개발 인력|전임 연구원|\(명\)/.test(label) ? '1' : 'any') : undefined}
          min={numeric && !/성장|증감|변동/.test(label) ? 0 : undefined}
          max={
            numeric && /수익률|성장률/.test(label)
              ? 1e15
              : numeric && /%|비율|비중|[률율]/.test(label)
                ? 100
                : numeric
                  ? 1e15
                  : undefined
          }
          onChange={(e) =>
            onChange(numeric ? (e.target.value === '' ? NaN : Number(e.target.value)) : e.target.value)
          }
        />
      )}
    </label>
  )
}
