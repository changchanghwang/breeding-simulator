import { ChevronDown, Globe2 } from 'lucide-react'
import type { Scenario } from '../domain/schema'
import { EconomicBaseline } from './economic-baseline'

const indicators = [
  ['growthRate', '실질 GDP 성장률', '%'],
  ['inflation', '소비자물가 상승률', '%'],
  ['baseInterestRate', '기준금리', '%'],
  ['exchangeRate', '환율 (1 USD)', ''],
] as const

export function EconomicConditions({
  scenario,
  onUpdate,
}: {
  scenario: Scenario
  onUpdate: (key: keyof Scenario, value: unknown) => void
}) {
  const baseline = EconomicBaseline.at(scenario.country, scenario.startDate, scenario.currency)
  const available = baseline.sources.filter(
    (source) =>
      source.field &&
      !scenario.sources.some(
        (item) =>
          EconomicBaseline.owns(item) &&
          item.source === source.source &&
          item.field === source.field &&
          item.value === source.value,
      ),
  )
  const retained = scenario.sources.filter(
    (source) => !available.some((item) => item.field === source.field),
  )
  return (
    <section className="studio-worldbank" aria-label="시작일 경제 여건">
      <div className="studio-bank-header">
        <Globe2 size={17} />
        <h4>시작일 경제 여건</h4>
      </div>
      <p className="studio-muted">
        {scenario.country} · {scenario.startDate} 기준
      </p>
      {indicators.map(([field, label, unit]) => {
        const value = scenario[field]
        const source = scenario.sources.findLast(
          (item) => item.field === field && item.value === value,
        )
        const official =
          source && (EconomicBaseline.owns(source) || source.dataset?.startsWith('World Bank'))
        return (
          <div className="studio-record" key={field}>
            <strong>{label}</strong>
            {source ? (
              <details className="studio-origin">
                <summary>
                  {official ? '공표 자료' : '사용자 제공 자료'} · {source.period ?? source.date}
                  {source.estimated && ' · 추정'}
                  <ChevronDown size={14} />
                </summary>
                <small>
                  {[
                    source.comparison,
                    source.status,
                    source.publishedAt && '발표 ' + source.publishedAt,
                    source.dataset ?? source.title,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  {official && source.source.startsWith('https://') && (
                    <>
                      {' · '}
                      <a
                        href={source.source}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={label + ' 공표 자료 원문'}
                      >
                        원문
                      </a>
                    </>
                  )}
                </small>
              </details>
            ) : (
              <small>
                {field === 'exchangeRate' && scenario.currency === 'USD' && value === 1
                  ? '같은 통화 간 환산'
                  : '시뮬레이션 가정'}
              </small>
            )}
            <b className="studio-bank-value">
              {value === undefined || !Number.isFinite(value)
                ? '미설정'
                : value.toLocaleString('ko-KR', { maximumFractionDigits: 4 })}
              {field === 'exchangeRate' ? ' ' + scenario.currency : unit}
            </b>
          </div>
        )
      })}
      {available.length > 0 && retained.length + available.length <= 100 && (
        <button
          type="button"
          className="studio-button"
          onClick={() => {
            available.forEach((source) => {
              if (source.field) onUpdate(source.field, source.value)
            })
            onUpdate('sources', [...retained, ...available])
          }}
        >
          기준일 공표값 다시 적용
        </button>
      )}
      <p className="studio-muted">
        공표일과 통계 기준일은 다를 수 있습니다. 산업 성장률과 경쟁·규제 환경은 가정이며, 시작
        후에는 경제지표도 시뮬레이션 결과입니다.
      </p>
    </section>
  )
}
