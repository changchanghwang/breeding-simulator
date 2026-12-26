import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BellRing,
  BriefcaseBusiness,
  CalendarDays,
  ChartColumnIncreasing,
  ChevronRight,
  CircleDollarSign,
  Coins,
  FileText,
  Globe2,
  Landmark,
  Layers3,
  MapPin,
  Minus,
  Network,
  ShieldCheck,
  Sparkles,
  UsersRound,
  Wallet,
  Waves,
} from 'lucide-react'
import type { GameState } from '../domain'
import { SupportPayments } from '../domain/support-payments'
import { WorldClock } from '../domain/world'
import { eventPriority } from './Decisions'
import { PerformanceChart, Sparkline } from './Charts'
import { categoryLabels, periodLabels, statusLabels, type Page } from './navigation'

export function Dashboard({
  state,
  preview,
  navigate,
  onNew,
  busy,
}: {
  state: GameState
  preview: boolean
  navigate: (page: Page, targetId?: string) => void
  onNew: () => void
  busy: boolean
}) {
  const { metrics, scenario } = state
  const fmt = new Intl.NumberFormat('ko-KR', {
    notation: 'compact',
    maximumFractionDigits: 2,
    useGrouping: 'always',
  })
  const amountFmt = new Intl.NumberFormat('ko-KR', {
    notation: 'compact',
    maximumFractionDigits: 0,
    useGrouping: 'always',
  })
  const money = new Intl.NumberFormat('ko-KR', {
    style: 'currency',
    currency: scenario.currency,
    currencyDisplay: 'narrowSymbol',
    maximumFractionDigits: 0,
  })
  const symbol =
    money.formatToParts(0).find((part) => part.type === 'currency')?.value ?? scenario.currency
  const pending = state.events
    .filter((event) => !event.resolved)
    .reverse()
    .sort((a, b) => eventPriority[b.severity] - eventPriority[a.severity])
  const funding =
    scenario.supportSchedules?.length || state.contracts.some((c) => c.kind === 'loan')
  const upcomingSupport = SupportPayments.due(state, state.date, WorldClock.next(state).date)
    .filter((receipt) => receipt.account === 'business')
    .reduce((amount, receipt) => amount + receipt.amount, 0)
  const projects = state.projects.filter(
    (project) => project.status === 'active' || project.status === 'delayed',
  )
  const currentStage =
    metrics.employees > 249
      ? '대규모 조직'
      : metrics.employees > 49
        ? '확장기'
        : metrics.employees > 9
          ? '성장기'
          : '초기 성장기'
  const cards = [
    { label: '가용현금', key: 'cash', icon: Wallet, color: 'violet' },
    {
      label: periodLabels[scenario.timeUnit] + ' 매출',
      key: 'revenue',
      icon: ChartColumnIncreasing,
      color: 'blue',
    },
    { label: '영업이익', key: 'operatingProfit', icon: Coins, color: 'mint' },
    { label: '임직원 수', key: 'employees', icon: UsersRound, color: 'apricot' },
  ] as const
  const comparison = { day: '전일', week: '전주', month: '전월', quarter: '전분기' }[
    scenario.timeUnit
  ]
  return (
    <>
      <section className="world-banner" aria-label="현재 시뮬레이션 세계">
        <div className="world-content">
          <div className="world-label">
            <h2>{scenario.companyName}</h2>
            <span className="world-status">
              <i
                className={
                  'dot ' +
                  (state.status === 'operating'
                    ? 'mint'
                    : state.status === 'bankrupt'
                      ? 'danger'
                      : 'apricot')
                }
              />
              {statusLabels[state.status]}
            </span>
          </div>
          <div className="world-details">
            {scenario.businessOperators && (
              <span>
                <UsersRound size={15} />
                {scenario.founder} 사업장
              </span>
            )}
            <span>
              <BriefcaseBusiness size={15} />
              {scenario.industry}
            </span>
            <span>
              <MapPin size={15} />
              {scenario.region || scenario.country}
            </span>
            <span>
              <Layers3 size={15} />
              {currentStage}
            </span>
          </div>
          <div className="world-actions">
            {preview ? (
              <button className="world-start" disabled={busy} onClick={onNew}>
                내 시나리오 만들기 <ArrowRight size={16} />
              </button>
            ) : (
              <>
                <button className="world-start" onClick={() => navigate('reports')}>
                  {state.turn ? '최근 결산 보기' : '개시 보고서 보기'} <ArrowRight size={15} />
                </button>
                {!!funding && (
                  <button className="world-funding" onClick={() => navigate('finance', 'funding')}>
                    <Landmark size={15} />
                    {upcomingSupport > 0
                      ? '다음 턴 사업 지원금 ' + symbol + upcomingSupport.toLocaleString('ko-KR')
                      : '대출·지원금 확인'}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </section>
      <div className="kpi-grid">
        {cards.map(({ label, key, icon: Icon, color }) => {
          const value = metrics[key],
            previous = state.reports.findLast(
              (r) => r.turn < state.turn && (r.turn > 0 || key === 'cash' || key === 'employees'),
            )?.metrics[key]
          const difference = previous === undefined ? 0 : value - previous
          const percent = previous ? Math.abs((difference / previous) * 100) : null
          const Trend = difference > 0 ? ArrowUpRight : difference < 0 ? ArrowDownRight : Minus
          const fullValue =
            label +
            ' ' +
            value.toLocaleString('ko-KR') +
            (key === 'employees' ? '명' : ' ' + scenario.currency)
          const history = state.reports
            .filter((r) => r.turn > 0)
            .slice(-8)
            .map((r) => r.metrics[key])
          return (
            <button
              className={'kpi ' + color}
              key={key}
              title={fullValue}
              onClick={() =>
                key === 'employees'
                  ? navigate('people')
                  : navigate('finance', key === 'cash' ? 'balance' : 'income')
              }
              aria-label={
                fullValue +
                ', ' +
                (key === 'employees'
                  ? '인사 및 조직'
                  : key === 'cash'
                    ? '재무상태표'
                    : '손익계산서') +
                ' 열기'
              }
            >
              <div className="kpi-label">
                <span className="kpi-icon">
                  <Icon size={17} />
                </span>
                {label}
                <ChevronRight size={15} />
              </div>
              <strong>
                {key === 'employees' ? (
                  <>
                    {value.toLocaleString()}
                    <small>명</small>
                  </>
                ) : (
                  <>
                    {scenario.currency !== 'KRW' && symbol}
                    <span>
                      {Math.abs(value) < 100000000 && Math.abs(value) >= 10000
                        ? amountFmt.format(value)
                        : fmt.format(value)}
                    </span>
                    {scenario.currency === 'KRW' && <small>원</small>}
                  </>
                )}
              </strong>
              <div className="kpi-footer">
                <span
                  className={difference > 0 ? 'positive' : difference < 0 ? 'negative' : 'neutral'}
                >
                  {previous === undefined ? (
                    state.turn ? (
                      '첫 결산'
                    ) : (
                      '시작 기준'
                    )
                  ) : (
                    <>
                      <Trend size={14} />
                      {difference === 0
                        ? '변동 없음'
                        : (difference > 0 ? '+' : '−') +
                          (key === 'employees'
                            ? Math.abs(difference) + '명'
                            : percent === null
                              ? symbol + fmt.format(Math.abs(difference))
                              : percent.toFixed(1) + '%')}
                      <small>{comparison} 대비</small>
                    </>
                  )}
                </span>
                {history.length > 1 && (
                  <Sparkline values={history} color={'var(--' + color + '-ink)'} />
                )}
              </div>
            </button>
          )
        })}
      </div>
      <div className="dashboard-split">
        <PerformanceChart state={state} />
        <section className="panel decision-brief">
          <div className="panel-heading">
            <div>
              <h3>
                결재 대기 <b className="count">{pending.length}</b>
              </h3>
            </div>
            <button className="text-link" onClick={() => navigate('decisions')}>
              전체 보기
              <ChevronRight size={13} />
            </button>
          </div>
          <div className="queue-list">
            {pending.slice(0, 3).map((event) => {
              const Icon =
                event.category === 'people'
                  ? UsersRound
                  : event.category === 'opportunity'
                    ? Sparkles
                    : event.category === 'finance'
                      ? Landmark
                      : event.category === 'market'
                        ? ChartColumnIncreasing
                        : event.category === 'supply'
                          ? Network
                          : BellRing
              return (
                <button
                  className="queue-item"
                  key={event.id}
                  onClick={() => navigate('decisions', event.id)}
                >
                  <span
                    className={
                      'queue-icon ' +
                      (event.category === 'people'
                        ? 'blue'
                        : event.severity === 'critical'
                          ? 'rose'
                          : event.category === 'opportunity'
                            ? 'violet'
                            : 'apricot')
                    }
                  >
                    <Icon size={17} />
                  </span>
                  <span>
                    <b>{event.title}</b>
                    <small>
                      {categoryLabels[event.category]} · {event.date.replaceAll('-', '.')}
                    </small>
                  </span>
                  {event.severity !== 'info' && (
                    <span className={'severity ' + event.severity}>
                      {event.severity === 'critical' ? '긴급' : '주의'}
                    </span>
                  )}
                  <ChevronRight size={14} />
                </button>
              )
            })}
            {!pending.length && (
              <div className="empty">
                <ShieldCheck size={26} />
                <p>대기 중인 안건이 없습니다.</p>
                <button className="text-link" onClick={() => navigate('decisions')}>
                  경영 지시 작성 <ArrowRight size={13} />
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
      <div className="dashboard-split lower">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h3>세계 동향</h3>
              <small className="muted">
                {state.date} · {state.turn === 0 ? '시나리오 시작값' : '시뮬레이션 결과'}
              </small>
            </div>
            <button className="text-link" onClick={() => navigate('market')}>
              시장 보기
              <ChevronRight size={13} />
            </button>
          </div>
          <div className="signal-grid">
            {[
              {
                label: '경제성장률',
                value: state.economy.growth.toFixed(2) + '%',
                icon: Globe2,
                color: 'violet',
              },
              {
                label: '물가상승률',
                value: state.economy.inflation.toFixed(2) + '%',
                icon: Waves,
                color: 'apricot',
              },
              {
                label: '기준금리',
                value: state.economy.interest.toFixed(2) + '%',
                icon: Landmark,
                color: 'blue',
              },
            ].map(({ label, value, icon: Icon, color }) => (
              <div key={label}>
                <span className="data-label">
                  <Icon size={15} className={'ink-' + color} />
                  {label}
                </span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <div className="signal-line market-indices">
            <span>
              시장 성장률 <b>{state.economy.marketGrowth.toFixed(1)}%</b>
            </span>
            <span>
              수요 지수 <b>{state.economy.demand.toFixed(2)}</b>
            </span>
            <span>
              공급 지수 <b>{state.economy.supply.toFixed(2)}</b>
            </span>
          </div>
        </section>
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h3>진행 중인 프로젝트</h3>
            </div>
            <button
              className="text-link"
              aria-label="프로젝트 전체 보기"
              onClick={() => navigate('projects')}
            >
              전체 보기 <ChevronRight size={13} />
            </button>
          </div>
          {projects.length ? (
            projects.slice(0, 2).map((project) => (
              <button
                className="project-preview"
                key={project.id}
                onClick={() => navigate('projects', project.id)}
              >
                <span>
                  <span>{project.name}</span>
                  <b>
                    {project.status === 'delayed' && '지연 · '}
                    {Math.round(project.progress)}%
                  </b>
                </span>
                <progress max={100} value={project.progress} />
              </button>
            ))
          ) : (
            <div className="inline-empty">
              <CalendarDays size={16} />
              진행 중인 프로젝트가 없습니다.
            </div>
          )}
        </section>
      </div>
      <section className="panel balance-overview">
        <div className="panel-heading">
          <div>
            <h3>기업 재무 요약</h3>
          </div>
          <button className="text-link" onClick={() => navigate('finance')}>
            재무제표
            <ChevronRight size={13} />
          </button>
        </div>
        <div className="balance-metrics">
          {Object.entries({
            총자산: metrics.assets,
            총부채: metrics.liabilities,
            '기업가치 추정': metrics.valuation,
            '최근 1년 매출': metrics.annualRevenue,
            현금흐름: metrics.cashFlow,
          }).map(([label, value]) => (
            <div key={label}>
              <small>{label}</small>
              <b>{money.format(value)}</b>
            </div>
          ))}
        </div>
        {!!state.reports.at(-1)?.risks.length && (
          <div className="signal-line">
            <BellRing size={14} />
            {state.turn ? '최근 결산 위험 요인' : '초기 위험 요인'} ·{' '}
            {state.reports.at(-1)!.risks.join(' · ')}
          </div>
        )}
      </section>
      <footer className="dashboard-foot">
        <span>
          <ShieldCheck size={13} />
          시뮬레이션 데이터
        </span>
        <span>
          <FileText size={13} />
          {state.ledger.length.toLocaleString()}건의 거래
        </span>
        <span>
          <CircleDollarSign size={13} />
          {scenario.currency}
        </span>
      </footer>
    </>
  )
}
