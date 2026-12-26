import type { Scenario } from '../domain/schema'
import { EconomicBaseline } from './economic-baseline'

const indicators = [
  ['growthRate', '실질 GDP 성장률', '%'],
  ['inflation', '소비자물가 상승률', '%'],
  ['baseInterestRate', '기준금리', '%'],
  ['exchangeRate', '미국 달러 1달러당 환율', ''],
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
        <h4>시작일 경제 여건</h4>
      </div>
      <p className="studio-muted">
        {scenario.country} · {scenario.startDate} 기준
      </p>
      {indicators.map(([field, label, unit]) => {
        const value = scenario[field]
        const source = scenario.sources.findLast((item) => item.field === field && item.value === value)
        const official =
          source && (EconomicBaseline.owns(source) || source.dataset?.startsWith('World Bank'))
        return (
          <div className="studio-record" key={field}>
            <span>
              <strong>{label}</strong>
              <small>
                {source
                  ? [
                      official ? '공표 자료' : '사용자 제공 자료',
                      source.period ?? source.date,
                      source.comparison,
                      source.status,
                      source.estimated ? '추정' : '',
                      source.publishedAt && '발표 ' + source.publishedAt,
                      source.dataset ?? source.title,
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : field === 'exchangeRate' && scenario.currency === 'USD' && value === 1
                    ? '같은 통화 간 환산'
                    : '시뮬레이션 가정'}
                {official && source?.source.startsWith('https://') && (
                  <>
                    {' '}
                    ·{' '}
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
            </span>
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
        국가 단위 통계에는 발표 시차가 있습니다. 산업 성장률·경쟁 강도와 규제 환경은 상세 설정의
        가정이며, 게임 시작 후 경제지표는 시뮬레이션으로 변합니다.
      </p>
    </section>
  )
}
