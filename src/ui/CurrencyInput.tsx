import { useId, useMemo, useRef, useState, type InputHTMLAttributes } from 'react'

type CurrencyInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'inputMode' | 'step' | 'value' | 'defaultValue' | 'onChange' | 'min' | 'max'
> & {
  currency: string
  value: number | string
  onValueChange: (digits: string) => void
  min?: number
  max?: number
}

const groupedInteger = /^\d{1,3}(?:(?:,\d{3})+|(?:\s\d{3})+)$/

/** Ledger amounts are nonnegative whole currency units. Separators never enter the saved value. */
export function CurrencyInput({
  currency,
  value,
  onValueChange,
  min = 0,
  max = 1e15,
  onKeyDown,
  onPaste,
  ...props
}: CurrencyInputProps) {
  const messageId = useId()
  const [invalidText, setInvalidText] = useState<string>()
  const malformedPaste = useRef(false)
  const codeOrSymbol = useMemo(() => {
    if (!/^[A-Z]{3}$/.test(currency)) return []
    return [
      currency,
      ...(['symbol', 'narrowSymbol', 'name'] as const).map(
        (currencyDisplay) =>
          new Intl.NumberFormat('ko-KR', { style: 'currency', currency, currencyDisplay })
            .formatToParts(1)
            .find((part) => part.type === 'currency')?.value ?? '',
      ),
      ...(currency === 'KRW' ? ['원'] : currency === 'USD' ? ['달러'] : []),
    ]
      .filter(Boolean)
      .sort((a, b) => b.length - a.length)
  }, [currency])
  const digits = typeof value === 'number' && !Number.isFinite(value) ? '' : String(value)
  const formatted = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  const rangeError =
    digits && (Number(digits) < min || Number(digits) > max)
      ? min.toLocaleString('ko-KR') +
        '부터 ' +
        max.toLocaleString('ko-KR') +
        ' ' +
        currency +
        '까지 입력해 주세요.'
      : ''
  const error =
    invalidText !== undefined
      ? currency +
        ' 금액은 0 이상의 정수로 입력해 주세요. 쉼표는 천 단위로 사용합니다. Esc를 누르면 이전 금액으로 돌아갑니다.'
      : rangeError
  return (
    <>
      <input
        {...props}
        ref={(node) => {
          node?.setCustomValidity(error)
        }}
        data-currency-input=""
        type="text"
        inputMode="numeric"
        aria-description={props['aria-description'] ?? currency + ' 기본 단위 금액'}
        value={invalidText ?? formatted}
        aria-invalid={error ? true : props['aria-invalid']}
        aria-describedby={
          [props['aria-describedby'], error && messageId].filter(Boolean).join(' ') || undefined
        }
        onPaste={(event) => {
          onPaste?.(event)
          if (event.defaultPrevented) return
          const number = event.clipboardData
            .getData('text')
            .normalize('NFKC')
            .trim()
            .replace(/^[^\d,.+\-]+|[^\d,.+\-]+$/g, '')
            .trim()
          malformedPaste.current = /[,\s]/.test(number) && !groupedInteger.test(number)
        }}
        onKeyDown={(event) => {
          onKeyDown?.(event)
          if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return
          const input = event.currentTarget
          if (invalidText !== undefined) {
            if (event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              input.setCustomValidity(rangeError)
              setInvalidText(undefined)
            }
            return
          }
          const caret = input.selectionStart
          if (caret === null || caret !== input.selectionEnd) return
          if (event.key === 'Backspace' && input.value[caret - 1] === ',')
            input.setSelectionRange(caret - 1, caret - 1)
          if (event.key === 'Delete' && input.value[caret] === ',')
            input.setSelectionRange(caret + 1, caret + 1)
        }}
        onChange={(event) => {
          const input = event.currentTarget
          const text = input.value
          let raw = text.normalize('NFKC').trim()
          if (codeOrSymbol.length) {
            const prefix = codeOrSymbol.find((token) =>
              raw.toUpperCase().startsWith(token.toUpperCase()),
            )
            if (prefix) raw = raw.slice(prefix.length).trim()
            const suffix = codeOrSymbol.find((token) => raw.toUpperCase().endsWith(token.toUpperCase()))
            if (suffix) raw = raw.slice(0, -suffix.length).trim()
          }
          const ambiguous =
            ((event.nativeEvent as InputEvent).inputType === 'insertFromPaste' &&
              malformedPaste.current) ||
            (invalidText !== undefined && /[,\s]/.test(raw) && !groupedInteger.test(raw))
          malformedPaste.current = false
          raw = raw.replace(/[,\s]/g, '')
          if (
            ambiguous ||
            (text.trim() !== '' && raw === '') ||
            !/^\d*$/.test(raw) ||
            (raw !== '' && !Number.isSafeInteger(Number(raw)))
          ) {
            setInvalidText(text)
            return
          }
          setInvalidText(undefined)
          const normalized = raw.replace(/^0+(?=\d)/, '')
          const next = normalized.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
          const beforeCaret = text
            .slice(0, input.selectionStart ?? text.length)
            .normalize('NFKC')
            .replace(/\D/g, '').length
          const digitsToLeft = Math.max(0, beforeCaret - (raw.length - normalized.length))
          const caret = digitsToLeft
            ? (Array.from(next.matchAll(/\d/g))[digitsToLeft - 1]?.index ?? next.length - 1) + 1
            : 0
          input.value = next
          input.setSelectionRange(caret, caret)
          onValueChange(normalized)
        }}
      />
      {error && (
        <small id={messageId} role="status" className="currency-input-notice">
          {error}
        </small>
      )}
    </>
  )
}
