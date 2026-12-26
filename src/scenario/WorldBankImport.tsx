import { useEffect, useRef, useState } from 'react'
import { Check, Database, Download, LoaderCircle } from 'lucide-react'
import type { Scenario } from '../domain/schema'
import { WorldBankSeries, type EconomicObservation } from './world-bank'

export function WorldBankImport({
  draft,
  onUpdate,
}: {
  draft: Scenario
  onUpdate: (key: keyof Scenario, value: unknown) => void
}) {
  const [items, setItems] = useState<EconomicObservation[]>([]),
    [channel, setChannel] = useState<EconomicObservation['channel']>('snapshot'),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState('')
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const canApply = items.filter(
    (item) =>
      item.supported &&
      item.availableAtStart &&
      item.updated <= draft.startDate &&
      item.country === WorldBankSeries.countryCode(draft.country),
  )
  return (
    <div className="studio-worldbank">
      <div className="studio-bank-header">
        <Database size={17} />
        <h4>세계은행 경제지표</h4>
      </div>
      <p className="studio-muted">
        {draft.country}의 시작 연도 이전 5개년에서 가장 최근에 공표된 연간 지표를 조회합니다. 개정된 과거
        통계가 포함될 수 있습니다.
      </p>
      <label className="studio-field">
        <span>통계 자료</span>
        <select
          value={channel}
          disabled={busy}
          onChange={(e) => {
            setChannel(e.target.value as EconomicObservation['channel'])
            setItems([])
            setStatus('')
          }}
        >
          <option value="snapshot">기기에 포함된 자료 · 13개국</option>
          <option value="live">세계은행 API · 인터넷 연결</option>
        </select>
      </label>
      <div className="studio-actions">
        <button
          type="button"
          className="studio-button"
          disabled={busy || !draft.country.trim()}
          onClick={async () => {
            request.current?.abort()
            const controller = new AbortController()
            request.current = controller
            setBusy(true)
            setStatus('')
            setItems([])
            try {
              const rows = await WorldBankSeries.read(
                draft.country,
                draft.startDate,
                controller.signal,
                channel,
              )
              if (controller.signal.aborted) return
              setItems(rows)
              if (!rows.length)
                setStatus(
                  '해당 국가·기간의 자료를 찾을 수 없습니다. 직접 입력하거나 출처가 있는 JSON 자료를 가져올 수 있습니다.',
                )
              else if (rows.length < 2)
                setStatus('조회된 지표만 적용할 수 있습니다. 수록되지 않은 지표는 직접 입력해 주세요.')
            } catch (error) {
              if (!controller.signal.aborted)
                setStatus(
                  error instanceof Error
                    ? error.message
                    : '통계를 조회하지 못했습니다. 직접 입력하거나 JSON 파일을 사용할 수 있습니다.',
                )
            } finally {
              if (!controller.signal.aborted) setBusy(false)
            }
          }}
        >
          {busy ? <LoaderCircle className="studio-spin" size={14} /> : <Download size={14} />}
          {busy ? '공표값 조회 중…' : '공표값 조회'}
        </button>
      </div>
      {items.length > 0 && (
        <div className="studio-banksheet">
          {items.map((item) => (
            <div key={item.field} className="studio-record">
              <span>
                <strong>
                  {item.label} · {item.year}년
                </strong>
                <small>
                  {item.channel === 'live' ? '세계은행 API 조회' : '내장된 세계은행 원본 자료'} · 자료 갱신{' '}
                  {item.updated}
                </small>
              </span>
              <span className="studio-bank-value">
                {item.value.toLocaleString('ko-KR', { maximumFractionDigits: 3 })}%
              </span>
            </div>
          ))}
          {items.some((item) => !item.availableAtStart) && (
            <p className="studio-note">
              시작일 이후 개정된 자료입니다. 당시 공개된 수치를 확인할 수 없어 열람만 가능합니다.
            </p>
          )}
          {items.some((item) => !item.supported) && (
            <p className="studio-note">시뮬레이션의 허용 범위를 벗어난 값은 적용할 수 없습니다.</p>
          )}
          <button
            type="button"
            className="studio-button"
            disabled={!canApply.length}
            onClick={() => {
              const untouched = draft.sources.filter(
                (source) =>
                  !canApply.some(
                    (item) => source.field === item.field && source.countryCode === item.country,
                  ),
              )
              if (untouched.length + canApply.length > 100) {
                setStatus('출처는 최대 100건까지 저장할 수 있습니다. 기존 출처를 정리한 뒤 적용해 주세요.')
                return
              }
              canApply.forEach((item) => onUpdate(item.field, item.value))
              onUpdate('sources', [...untouched, ...canApply.map((item) => item.source)])
              setStatus(canApply.length + '개 초기 조건과 출처를 반영했습니다.')
            }}
          >
            <Check size={14} />
            조회값 적용
          </button>
        </div>
      )}
      {status && (
        <p className="studio-note" role="status">
          {status}
        </p>
      )}
      <small className="studio-attribution">
        World Development Indicators · CC BY 4.0 ·{' '}
        <a href="https://data.worldbank.org/indicator/NY.GDP.MKTP.KD.ZG" target="_blank" rel="noreferrer">
          GDP
        </a>{' '}
        ·{' '}
        <a href="https://data.worldbank.org/indicator/FP.CPI.TOTL.ZG" target="_blank" rel="noreferrer">
          물가
        </a>
      </small>
    </div>
  )
}
