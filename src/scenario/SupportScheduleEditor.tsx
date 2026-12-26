import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import type { Scenario } from '../domain/schema'
import type { SupportSchedule } from '../domain/support-payments'
import { CurrencyInput } from '../ui/CurrencyInput'

export function SupportScheduleEditor({
  draft,
  onChange,
}: {
  draft: Scenario
  onChange: (rows: SupportSchedule[]) => void
}) {
  const rows = draft.supportSchedules ?? []
  const [addedId, setAddedId] = useState<string>()
  const people =
    draft.businessOperators ??
    [draft.founder, ...draft.cofounders.split(/[,·/]+/)].map((name) => name.trim()).filter(Boolean)
  return (
    <section className="studio-scope studio-support" aria-label="지원금 지급 일정">
      <h4 id="studio-support" tabIndex={-1}>
        지원금 지급 일정
      </h4>
      <p className="studio-muted">
        금액은 1인당 월 지급액입니다. 단위와 지급일이 없으면 만 원 단위, 매월 1일로 제안합니다.
        {draft.businessOperators &&
          draft.founder &&
          ' 이 세계에서는 ' + draft.founder + ' 님의 지급액만 반영합니다.'}
      </p>
      {rows.length > 1 && (
        <label className="studio-field">
          <span>전체 구간 수령 계좌</span>
          <select
            value={rows.every((row) => row.account === rows[0].account) ? rows[0].account : ''}
            onChange={(e) =>
              onChange(
                rows.map((row) => ({
                  ...row,
                  account: e.target.value as SupportSchedule['account'],
                })),
              )
            }
          >
            <option value="" disabled>
              구간별로 다름
            </option>
            <option value="personal">대표 개인 계좌</option>
            <option value="business">사업용 계좌 · 용도 제한 지원금</option>
          </select>
        </label>
      )}
      {rows.map((row, index) => {
        const change = (patch: Partial<SupportSchedule>) =>
          onChange(rows.map((item) => (item.id === row.id ? { ...item, ...patch } : item)))
        return (
          <details
            className="studio-group studio-schedule"
            key={row.id}
            open={row.id === addedId || undefined}
          >
            <summary>
              <span>
                <strong>
                  {row.program || '지원금'} · {index + 1}구간
                </strong>
                <small>
                  {row.firstPayment || '첫 지급일 선택'} · {row.months || '—'}개월 ·{' '}
                  {row.account === 'business' ? '사업용 계좌' : '개인 계좌'}
                  <br />
                  {row.recipients.join(', ') || '수령인 선택'}
                </small>
              </span>
              <b>
                1인당 월{' '}
                {Number.isFinite(row.monthlyAmount)
                  ? row.monthlyAmount.toLocaleString('ko-KR') + ' ' + draft.currency
                  : '미입력'}
              </b>
              <ChevronDown size={16} />
            </summary>
            <div className="studio-form">
              <label className="studio-field">
                <span>지원사업명</span>
                <input
                  value={row.program}
                  maxLength={180}
                  required
                  data-scenario-condition=""
                  onChange={(e) => change({ program: e.target.value })}
                />
              </label>
              <label className="studio-field">
                <span>첫 지급일</span>
                <input
                  type="date"
                  value={row.firstPayment}
                  required
                  data-scenario-condition=""
                  onChange={(e) => change({ firstPayment: e.target.value })}
                />
              </label>
              <label className="studio-field">
                <span>
                  월 지급액 <small>{draft.currency} / 인</small>
                </span>
                <CurrencyInput
                  currency={draft.currency}
                  aria-label={'월 지급액 ' + (index + 1) + '구간'}
                  value={row.monthlyAmount}
                  min={1}
                  required
                  onValueChange={(value) => change({ monthlyAmount: value ? Number(value) : NaN })}
                />
              </label>
              <label className="studio-field">
                <span>지급 개월 수</span>
                <input
                  type="number"
                  min={1}
                  max={1200}
                  step={1}
                  required
                  data-scenario-condition=""
                  value={Number.isFinite(row.months) ? row.months : ''}
                  onChange={(e) => change({ months: e.target.valueAsNumber })}
                />
              </label>
              <label className="studio-field">
                <span>수령 계좌</span>
                <select
                  value={row.account}
                  onChange={(e) =>
                    change({ account: e.target.value as SupportSchedule['account'] })
                  }
                >
                  <option value="personal">대표 개인 계좌</option>
                  <option value="business">사업용 계좌 · 용도 제한 지원금</option>
                </select>
              </label>
              <fieldset className="studio-recipients">
                <legend>수령인</legend>
                {!row.recipients.length && <p role="alert">수령인을 한 명 이상 선택해 주세요.</p>}
                {[...new Set([...people, ...row.recipients])].map((person) => (
                  <label key={person}>
                    <input
                      type="checkbox"
                      data-scenario-condition=""
                      required={!row.recipients.length}
                      checked={row.recipients.includes(person)}
                      onChange={(e) =>
                        change({
                          recipients: e.target.checked
                            ? [...row.recipients, person]
                            : row.recipients.filter((name) => name !== person),
                        })
                      }
                    />
                    {person}
                  </label>
                ))}
              </fieldset>
            </div>
            <button
              type="button"
              className="studio-button ghost"
              onClick={() => onChange(rows.filter((item) => item.id !== row.id))}
            >
              이 구간 삭제
            </button>
          </details>
        )
      })}
      <button
        type="button"
        className="studio-button ghost"
        onClick={() => {
          const id = crypto.randomUUID()
          setAddedId(id)
          onChange([
            ...rows,
            {
              id,
              program: '지원금',
              firstPayment: draft.startDate,
              months: 12,
              monthlyAmount: 0,
              recipients: people,
              account: 'personal',
            },
          ])
        }}
      >
        지급 구간 추가
      </button>
    </section>
  )
}
