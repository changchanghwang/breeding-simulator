import { useState } from 'react'
import { ChevronDown, Plus, Trash2 } from 'lucide-react'
import type { Scenario } from '../domain/schema'
import { TaxScheduleSchema } from '../domain/taxes'

export function TaxRules({
  draft,
  onChange,
}: {
  draft: Scenario
  onChange: (rules: Scenario['taxRules']) => void
}) {
  const [basis, setBasis] = useState<Scenario['taxRules'][number]['basis']>('income')
  const [name, setName] = useState(''),
    [from, setFrom] = useState(draft.startDate),
    [rate, setRate] = useState(String(draft.taxRate)),
    [source, setSource] = useState(''),
    [estimated, setEstimated] = useState(true),
    [error, setError] = useState('')
  return (
    <details className="tax-rules">
      <summary>국가·법인별 세율 일정 ({draft.taxRules.length}) <ChevronDown size={15} /></summary>
      <p className="studio-muted">
        등록한 세율은 {draft.country}의 {draft.legalForm}에 시행일부터 적용됩니다. 변경일이 결산 기간
        안에 있으면 적용 기준액을 일수에 따라 안분합니다.
      </p>
      {draft.taxRules.map((rule) => (
        <div key={rule.id} className="record-row">
          <span>
            <b>
              {rule.name} · {rule.rate}%
            </b>
            <small>
              {rule.effectiveFrom} · {rule.country} · {rule.legalForm} ·{' '}
              {rule.estimated ? '시나리오 추정' : '사용자 확인 자료'} {rule.source}
            </small>
          </span>
          <button
            className="studio-iconbtn"
            type="button"
            aria-label={rule.name + ' 삭제'}
            onClick={() => onChange(draft.taxRules.filter((r) => r.id !== rule.id))}
          >
            <Trash2 size={14} />
          </button>
        </div>
      ))}
      <div className="studio-form">
        <label className="field">
          과세 기준
          <select value={basis} onChange={(e) => setBasis(e.target.value as typeof basis)}>
            <option value="income">기간 이익 · 법인세</option>
            <option value="turnover">매출액 · 사업 부담금</option>
            <option value="payroll">급여액 · 사업주 부담금</option>
          </select>
        </label>
        <label className="field">
          세율 일정 이름
          <input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          시행일
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="field">
          적용 세율 (%)
          <input
            type="number"
            min="0"
            max="100"
            step=".01"
            value={rate}
            onChange={(e) => setRate(e.target.value)}
          />
        </label>
        <label className="field">
          근거 자료
          <input
            value={source}
            maxLength={600}
            onChange={(e) => setSource(e.target.value)}
            placeholder="제도명, 자료명 또는 URL"
          />
        </label>
      </div>
      <label className="studio-check">
        <input type="checkbox" checked={estimated} onChange={(e) => setEstimated(e.target.checked)} />
        시나리오 추정값
      </label>
      <button
        type="button"
        className="studio-button"
        onClick={() => {
          const next = TaxScheduleSchema.safeParse([
            ...draft.taxRules,
            {
              id: crypto.randomUUID(),
              basis,
              name,
              country: draft.country,
              legalForm: draft.legalForm,
              effectiveFrom: from,
              rate: rate === '' ? NaN : Number(rate),
              source,
              estimated,
            },
          ])
          if (!next.success) {
            setError(
              '이름, 시행일, 0~100% 세율과 출처를 확인해 주세요. 같은 시행일은 한 번만 등록할 수 있습니다.',
            )
            return
          }
          onChange(next.data)
          setError('')
          setName('')
          setSource('')
        }}
      >
        <Plus size={14} />
        세율 일정 등록
      </button>
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
    </details>
  )
}
