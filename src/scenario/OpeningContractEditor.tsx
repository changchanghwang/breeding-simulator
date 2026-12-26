import { useState } from 'react'
import { Check, FileSignature, Pencil, Plus, Trash2 } from 'lucide-react'
import { CurrencyInput } from '../ui/CurrencyInput'
import { OpeningContractSchema, type OpeningContract } from '../domain/opening-contracts'
import type { Scenario } from '../domain/schema'

const kinds = { customer: '고객 계약', supplier: '공급 계약', lease: '리스 계약' }
const blank = {
  name: '',
  counterparty: '',
  kind: 'customer' as OpeningContract['kind'],
  start: '',
  end: '',
  amount: '',
  remaining: '',
  advance: '',
  leaseAsset: '',
}

export function OpeningContractEditor({
  scenario,
  onUpdate,
}: {
  scenario: Scenario
  onUpdate: (key: keyof Scenario, value: unknown) => void
}) {
  const [entry, setEntry] = useState({ ...blank }),
    [index, setIndex] = useState<number | null>(null),
    [legacy, setLegacy] = useState<number | null>(null),
    [error, setError] = useState('')
  return (
    <div className="studio-contracts">
      <div className="studio-bank-header">
        <FileSignature size={17} />
        <h4>시작 시점의 유효 계약</h4>
      </div>
      <p className="studio-muted">
        원계약액과 시작일에 남은 의무를 구분해 등록합니다. 남은 금액은 시뮬레이션 시작일부터 만기까지
        실제 경과일에 비례해 이행합니다.
      </p>
      {scenario.openingContracts.map((record, i) => (
        <div key={i} className="studio-record">
          <span>
            <strong>
              {record.name} · {kinds[record.kind]}
            </strong>
            <small>
              {record.counterparty} · {record.start} – {record.end} · 잔액{' '}
              {record.remaining.toLocaleString()} {scenario.currency}
            </small>
          </span>
          <button
            className="studio-iconbtn"
            aria-label={record.name + ' 계약 수정'}
            onClick={() => {
              setEntry({
                ...record,
                amount: String(record.amount),
                remaining: String(record.remaining),
                advance: String(record.advance),
                leaseAsset: String(record.leaseAsset),
              })
              setIndex(i)
              setLegacy(null)
              setError('')
            }}
          >
            <Pencil size={14} />
          </button>
          <button
            className="studio-iconbtn"
            aria-label={record.name + ' 계약 삭제'}
            onClick={() => {
              onUpdate(
                'openingContracts',
                scenario.openingContracts.filter((_, n) => n !== i),
              )
              if (index === i) {
                setIndex(null)
                setEntry({ ...blank })
                setError('')
              } else if (index !== null && index > i) setIndex(index - 1)
            }}
          >
            <Trash2 size={14} />
          </button>
        </div>
      ))}
      {scenario.initialContracts.map((name, i) => (
        <div key={i} className="studio-record">
          <span>
            <strong>{name}</strong>
            <small>조건 미입력 · 계약 정보를 입력하거나 제외해 주세요.</small>
          </span>
          <button
            className="studio-button"
            onClick={() => {
              setLegacy(i)
              setIndex(null)
              setEntry({ ...blank, name })
              setError('')
            }}
          >
            조건 입력
          </button>
          <button
            className="studio-iconbtn"
            aria-label={name + ' 제외'}
            onClick={() => {
              onUpdate(
                'initialContracts',
                scenario.initialContracts.filter((_, n) => n !== i),
              )
              if (legacy === i) {
                setLegacy(null)
                setEntry({ ...blank })
                setError('')
              } else if (legacy !== null && legacy > i) setLegacy(legacy - 1)
            }}
          >
            <Trash2 size={14} />
          </button>
        </div>
      ))}
      <div className="studio-form" key={index === null ? 'new-' + (legacy ?? '') : 'existing-' + index}>
        <label className="studio-field">
          <span>계약명</span>
          <input
            value={entry.name}
            maxLength={180}
            onChange={(e) => setEntry({ ...entry, name: e.target.value })}
          />
        </label>
        <label className="studio-field">
          <span>계약 상대방</span>
          <input
            value={entry.counterparty}
            maxLength={180}
            onChange={(e) => setEntry({ ...entry, counterparty: e.target.value })}
          />
        </label>
        <label className="studio-field">
          <span>계약 유형</span>
          <select
            value={entry.kind}
            onChange={(e) =>
              setEntry({
                ...entry,
                kind: e.target.value as OpeningContract['kind'],
                advance: '',
                leaseAsset: '',
              })
            }
          >
            {Object.entries(kinds).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="studio-field">
          <span>
            원계약액 <small>{scenario.currency}</small>
          </span>
          <CurrencyInput
            currency={scenario.currency}
            min={1}
            value={entry.amount}
            onValueChange={(digits) => setEntry({ ...entry, amount: digits })}
          />
        </label>
        <label className="studio-field">
          <span>계약 개시일</span>
          <input
            type="date"
            max={scenario.startDate}
            value={entry.start}
            onChange={(e) => setEntry({ ...entry, start: e.target.value })}
          />
        </label>
        <label className="studio-field">
          <span>계약 만기일</span>
          <input
            type="date"
            min={scenario.startDate}
            value={entry.end}
            onChange={(e) => setEntry({ ...entry, end: e.target.value })}
          />
        </label>
        <label className="studio-field">
          <span>
            {entry.kind === 'lease' ? '개시 리스 원금 잔액' : '잔여 미이행 계약액'}{' '}
            <small>{scenario.currency}</small>
          </span>
          <CurrencyInput
            currency={scenario.currency}
            min={1}
            max={entry.amount ? Number(entry.amount) : undefined}
            value={entry.remaining}
            onValueChange={(digits) => setEntry({ ...entry, remaining: digits })}
          />
        </label>
        {entry.kind === 'customer' && (
          <label className="studio-field">
            <span>
              미이행분 선수금 <small>{scenario.currency}</small>
            </span>
            <CurrencyInput
              currency={scenario.currency}
              min={0}
              max={entry.remaining ? Number(entry.remaining) : undefined}
              placeholder="0"
              value={entry.advance}
              onValueChange={(digits) => setEntry({ ...entry, advance: digits })}
            />
          </label>
        )}
        {entry.kind === 'lease' && (
          <label className="studio-field">
            <span>
              리스 사용권자산 장부가 <small>{scenario.currency}</small>
            </span>
            <CurrencyInput
              currency={scenario.currency}
              min={0}
              value={entry.leaseAsset}
              onValueChange={(digits) => setEntry({ ...entry, leaseAsset: digits })}
            />
          </label>
        )}
      </div>
      <p className="studio-muted">
        {entry.kind === 'customer'
          ? '이미 받은 선수금은 초기 가용현금에 포함해 주세요. 등록한 선수금은 개시 부채로 인식하고 납품할 때 매출로 대체합니다.'
          : entry.kind === 'lease'
            ? '리스는 무이자 원금 상환 조건으로 처리합니다. 사용권자산 장부가는 위의 일반 설비 금액에서 제외해 주세요.'
            : '공급받는 용역의 잔액을 기간별 비용·매입채무로 인식합니다.'}
      </p>
      {error && (
        <p className="studio-alert error" role="alert">
          {error}
        </p>
      )}
      <div className="studio-actions">
        <button
          type="button"
          className="studio-button"
          disabled={
            !entry.name.trim() ||
            !entry.counterparty.trim() ||
            !entry.start ||
            !entry.end ||
            !entry.amount ||
            !entry.remaining ||
            (entry.kind === 'lease' && entry.leaseAsset === '') ||
            (index === null && scenario.openingContracts.length >= 100)
          }
          onClick={(event) => {
            const invalid = event.currentTarget
              .closest('.studio-contracts')
              ?.querySelector<HTMLInputElement>('input[data-currency-input]:invalid')
            if (invalid) {
              invalid.reportValidity()
              return
            }
            const result = OpeningContractSchema.safeParse({
              ...entry,
              amount: Number(entry.amount),
              remaining: Number(entry.remaining),
              advance: Number(entry.advance),
              leaseAsset: Number(entry.leaseAsset),
            })
            if (!result.success) {
              setError(result.error.issues[0].message)
              return
            }
            if (result.data.start > scenario.startDate || result.data.end <= scenario.startDate) {
              setError('개시일은 시뮬레이션 시작일 이전 또는 당일, 만기일은 그 이후로 입력해 주세요.')
              return
            }
            onUpdate(
              'openingContracts',
              index === null
                ? [...scenario.openingContracts, result.data]
                : scenario.openingContracts.map((item, i) => (i === index ? result.data : item)),
            )
            if (legacy !== null)
              onUpdate(
                'initialContracts',
                scenario.initialContracts.filter((_, i) => i !== legacy),
              )
            setEntry({ ...blank })
            setIndex(null)
            setLegacy(null)
            setError('')
          }}
        >
          {index === null ? <Plus size={14} /> : <Check size={14} />}{' '}
          {index === null ? '계약 등록' : '계약 수정 저장'}
        </button>
        {(index !== null || legacy !== null) && (
          <button
            className="studio-button"
            onClick={() => {
              setIndex(null)
              setLegacy(null)
              setEntry({ ...blank })
              setError('')
            }}
          >
            편집 취소
          </button>
        )}
      </div>
    </div>
  )
}
