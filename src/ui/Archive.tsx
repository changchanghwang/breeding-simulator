import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  ArrowRight,
  BookOpenText,
  CalendarDays,
  Check,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Files,
  FolderOpen,
  GitBranch,
  History,
  ListChecks,
  Plus,
  Search,
  Upload,
  X,
} from 'lucide-react'
import type { GameState } from '../domain'
import { GameSaves, type SaveSlot } from '../storage'
import { DesktopAI } from '../storage/desktop'
import './records.css'
import { periodLabels, type Page } from './navigation'
import { DataTable } from './Operations'

export function Dialog({
  title,
  eyebrow,
  children,
  footer,
  busy = false,
  onClose,
}: {
  title: string
  eyebrow?: string
  children: ReactNode
  footer?: ReactNode
  busy?: boolean
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current
    el?.showModal()
    return () => el?.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      className="work-dialog"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) onClose()
      }}
      onClick={(e) => {
        if (!busy && e.target === dialog.current) onClose()
      }}
      aria-label={title}
    >
      <div className="dialog-inner">
        <div className="panel-heading work-dialog-heading">
          <div>
            {eyebrow && <div className="eyebrow">{eyebrow}</div>}
            <h2>{title}</h2>
          </div>
          <button aria-label="닫기" className="icon-btn" disabled={busy} onClick={onClose}>
            <X size={17} />
          </button>
        </div>
        <div className="dialog-content">{children}</div>
        {footer && <div className="work-dialog-footer">{footer}</div>}
      </div>
    </dialog>
  )
}

export function SaveManager({
  slot,
  onClose,
  onOpen,
  onNew,
  onBranch,
}: {
  slot: SaveSlot | null
  onClose: () => void
  onOpen: (save: SaveSlot) => Promise<void>
  onNew: () => void
  onBranch: (id: string, turn: number, name: string) => Promise<void>
}) {
  const upload = useRef<HTMLInputElement>(null)
  const [saves, setSaves] = useState<SaveSlot[] | null>(null),
    [message, setMessage] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [branchFrom, setBranchFrom] = useState(''),
    [turns, setTurns] = useState<number[]>([]),
    [chosenTurn, setChosenTurn] = useState(0),
    [name, setName] = useState('')
  useEffect(() => {
    GameSaves.list()
      .then(setSaves)
      .catch((e) => setError(String(e)))
  }, [slot?.id])
  const run = async (action: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await action()
    } catch (e) {
      setError(e instanceof Error ? e.message : '저장 작업에 실패했습니다.')
    } finally {
      setBusy(false)
    }
  }
  const source = saves?.find((s) => s.id === branchFrom)
  return (
    <Dialog
      title={source ? '과거 시점에서 분기' : '저장된 세계'}
      busy={busy}
      onClose={onClose}
      footer={
        error ? (
          <p role="alert" className="notice">
            {error}
          </p>
        ) : message ? (
          <p role="status" className="save-feedback">
            <Check size={15} />
            {message}
          </p>
        ) : undefined
      }
    >
      {source ? (
        <form
          className="branch-form"
          onSubmit={(e) => {
            e.preventDefault()
            if (name.trim()) void run(() => onBranch(source.id, chosenTurn, name.trim()))
          }}
        >
          <p>
            <strong>{source.name}</strong>의 턴 {chosenTurn}까지 복사합니다. 원래 세계는 유지됩니다.
          </p>
          <label className="field">
            기준 턴
            <select
              autoFocus
              disabled={busy}
              value={chosenTurn}
              onChange={(e) => setChosenTurn(Number(e.target.value))}
            >
              {turns.map((turn) => (
                <option key={turn} value={turn}>
                  턴 {turn}{turn === source.turn ? ' · 최신' : turn === 0 ? ' · 시작' : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            새 세계 이름
            <input
              disabled={busy}
              maxLength={120}
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <div className="button-row">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => {
                setBranchFrom('')
                setError('')
                requestAnimationFrame(() =>
                  document.getElementById('branch-save-' + source.id)?.focus(),
                )
              }}
            >
              목록으로
            </button>
            <button className="primary" disabled={busy || !name.trim()}>
              <GitBranch size={15} />
              분기 생성
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="button-row archive-toolbar">
            <button className="primary" disabled={busy} onClick={onNew}>
              <Plus size={16} />새 시나리오
            </button>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => {
                if (DesktopAI.available())
                  void run(async () => {
                    const save = await GameSaves.importFile()
                    if (save) await onOpen(save)
                  })
                else upload.current?.click()
              }}
            >
              <Upload size={15} />
              백업 가져오기
            </button>
            <input
              ref={upload}
              type="file"
              accept=".json,application/json"
              hidden
              aria-label="백업 파일"
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file)
                  void run(async () => {
                    if (file.size > 256 * 1024 * 1024)
                      throw new Error('백업 파일은 256MB 이내로 선택해 주세요.')
                    await onOpen(await GameSaves.restore(await file.text()))
                  })
              }}
            />
          </div>
          {saves === null && !error && (
            <p className="inline-empty" role="status">
              저장된 세계를 불러오는 중입니다.
            </p>
          )}
          {saves?.length === 0 && (
            <div className="empty">
              <Files size={25} />
              <p>저장된 세계가 없습니다. 새 시나리오를 시작해 보세요.</p>
            </div>
          )}
          <div className="save-list">
            {saves?.map((save) => (
              <div className="save-row" key={save.id}>
                <FolderOpen size={20} />
                <button
                  className="save-label"
                  disabled={busy}
                  aria-current={slot?.id === save.id ? 'true' : undefined}
                  onClick={() => run(() => onOpen(save))}
                >
                  <b>
                    {save.name}
                    {slot?.id === save.id && <span className="chip current-world">현재 세계</span>}
                  </b>
                  <small>
                    턴 {save.turn} · 저장{' '}
                    <time dateTime={save.updatedAt}>
                      {new Date(save.updatedAt).toLocaleString('ko-KR', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                        hour12: false,
                      })}
                    </time>
                  </small>
                </button>
                <button
                  className="icon-btn"
                  aria-label={save.name + ' 분기'}
                  title="과거 시점에서 분기"
                  id={'branch-save-' + save.id}
                  disabled={busy}
                  onClick={() => {
                    void run(async () => {
                      const history = await GameSaves.history(save.id)
                      setTurns(history)
                      setChosenTurn(save.turn)
                      setName(save.name.slice(0, 120 - ' · 분기'.length) + ' · 분기')
                      setBranchFrom(save.id)
                    })
                  }}
                >
                  <GitBranch size={16} />
                  <span>분기</span>
                </button>
                <button
                  className="icon-btn"
                  aria-label={save.name + ' 백업 내보내기'}
                  title="백업 내보내기"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      if (await GameSaves.exportFile(save.id))
                        setMessage(save.name + ' 백업 파일을 내보냈습니다.')
                    })
                  }
                >
                  <Download size={16} />
                  <span>백업</span>
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </Dialog>
  )
}

export function Records({
  state,
  page,
  onInspect,
  onBranch,
  onDecide,
  onNewFromBackground,
}: {
  state: GameState
  page: Page
  onInspect: (turn: number) => Promise<void>
  onBranch: (turn: number) => void
  onDecide?: (id: string) => void
  onNewFromBackground?: () => void
}) {
  const [query, setQuery] = useState(''),
    [selected, setSelected] = useState<number | 'latest'>('latest'),
    [limit, setLimit] = useState(40),
    [filter, setFilter] = useState('전체')
  const report =
    selected === 'latest' ? state.reports.at(-1) : state.reports.find((r) => r.turn === selected)
  const money = new Intl.NumberFormat('ko-KR', {
    style: 'currency',
    currency: state.scenario.currency,
    maximumFractionDigits: 0,
  })
  if (page === 'reports') {
    if (!report)
      return (
        <div className="panel empty">
          <BookOpenText size={26} />
          <p>첫 턴을 마치면 경영보고서를 확인할 수 있습니다.</p>
        </div>
      )
    const index = state.reports.indexOf(report)
    const prior = state.reports[index - 1]
    const next = state.reports[index + 1]
    const events = state.events.filter((event) => report.events.includes(event.id))
    const risks = report.risks.filter((risk) => !events.some((event) => event.title === risk))
    const metrics = report.turn === 0
      ? [['가용현금', 'cash'], ['총자산', 'assets'], ['총부채', 'liabilities']] as const
      : [['매출', 'revenue'], ['영업이익', 'operatingProfit'], ['현금흐름', 'cashFlow']] as const
    return (
      <article className="stack records-page formal-report">
        <section className="panel">
          <div className="panel-heading report-heading">
            <div>
              <h2>
                {state.scenario.companyName}{' '}
                {report.turn === 0 ? '개시 보고서' : periodLabels[state.scenario.timeUnit] + ' 결산'}
              </h2>
              <div className="report-period">
                <CalendarDays size={15} />
                {report.startDate === report.date
                  ? report.date
                  : report.startDate + ' — ' + report.date}
                <b>TURN {report.turn}</b>
              </div>
            </div>
            {state.reports.length > 1 && (
              <div className="report-switch">
                <button className="secondary" aria-label="이전 결산" title="이전 결산"
                  disabled={!prior} onClick={() => setSelected(prior.turn)}>
                  <ChevronLeft size={17} />
                </button>
                <select
                  aria-label="결산 기간"
                  value={selected}
                  onChange={(e) =>
                    setSelected(e.target.value === 'latest' ? 'latest' : Number(e.target.value))
                  }
                >
                  <option value="latest">최근 결산 · 턴 {state.reports.at(-1)?.turn}</option>
                  {state.reports.slice().reverse().map((r) => (
                    <option key={r.id} value={r.turn}>
                      {r.date} · {r.turn === 0 ? '개시 보고' : '턴 ' + r.turn}
                    </option>
                  ))}
                </select>
                <button className="secondary" aria-label="다음 결산" title="다음 결산"
                  disabled={!next} onClick={() => setSelected(next === state.reports.at(-1) ? 'latest' : next.turn)}>
                  <ChevronRight size={17} />
                </button>
              </div>
            )}
          </div>
          <div className="summary-grid">
            {metrics.map(([label, key]) => {
              const amount = report.metrics[key]
              const change = prior?.turn ? amount - prior.metrics[key] : undefined
              return (
                <div key={key}>
                  <small>{label}</small>
                  <strong>{money.format(amount)}</strong>
                  {change !== undefined && (
                    <small className="report-change">직전 대비{' '}
                      <b className={change > 0 ? 'increase' : change < 0 ? 'decrease' : ''}>
                        {change === 0 ? '변동 없음' : (change > 0 ? '+' : '') + money.format(change)}
                      </b>
                    </small>
                  )}
                </div>
              )
            })}
          </div>
          {!events.some((event) => event.title === report.headline) && <h3>{report.headline}</h3>}
          <p>{report.summary}</p>
        </section>
        <div className="report-details">
          <section className="panel">
            <h3><ChartNoAxesCombined size={19} />{report.turn === 0 ? '경영 목표' : '실적 변동 요인'}</h3>
            <ul>
              {report.drivers.map((driver, i) => (
                <li key={i}>{driver}</li>
              ))}
            </ul>
            <button className="secondary" onClick={() => onInspect(report.turn)}>
              <History size={15} />이 시점의 장부와 운영 현황
            </button>
          </section>
          <section className="panel">
            <h3><ListChecks size={19} />{report.turn === 0 ? '개시 조건과 안건' : '위험 요인과 관련 안건'}</h3>
            {risks.map((risk, i) => <p key={i}>{risk}</p>)}
            {!risks.length && !events.length && <p>보고된 위험이나 안건이 없습니다.</p>}
            {events.map((event) => (
              <div className="report-event" key={event.id}>
                <div>
                  <span className={event.severity}>
                    {event.severity === 'critical' ? '긴급' : event.severity === 'warning' ? '주의' : '안내'}
                  </span>
                  <b>{event.title}</b>
                </div>
                <p>{event.description}</p>
                {event.resolved ? (
                  <small>현재 처리 완료{event.response && ' · ' + event.response}</small>
                ) : (
                  <button className="secondary" onClick={() => onDecide?.(event.id)}
                    disabled={!onDecide} aria-label={event.title + ' 안건 검토'}>
                    안건 검토 <ArrowRight size={15} />
                  </button>
                )}
              </div>
            ))}
          </section>
        </div>
      </article>
    )
  }
  if (page === 'documents')
    return (
      <div className="stack records-page">
        <section className="panel">
          <div className="panel-heading dossier-heading">
            <h3>시나리오 원본</h3>
            <div className="button-row">
              {state.scenario.companyBackground && (
                <button className="secondary" onClick={() => document.getElementById('company-story')?.focus()}>
                  기업 배경
                </button>
              )}
              <button className="secondary" onClick={() => document.getElementById('data-sources')?.focus()}>
                자료 출처
              </button>
              <button className="secondary" onClick={() => document.getElementById('archived-reports')?.focus()}>
                보고서 {state.reports.length}건
              </button>
            </div>
          </div>
          <dl className="property-grid">
            {Object.entries({
              기업명: state.scenario.companyName,
              '사업자·조직 형태': state.scenario.legalForm,
              대표자: state.scenario.founder,
              ...(state.scenario.businessOperators
                ? { '장부 범위': state.scenario.founder + ' 개인사업자' }
                : {}),
              '공동 창업자': state.scenario.cofounders || '—',
              설립일: state.scenario.foundedDate || state.scenario.startDate,
              '플레이어 역할': state.scenario.role,
              '초기 지분 구조': state.scenario.ownership,
              '현재 창업자 지분': state.founderShare.toFixed(2) + '%',
              '경영 목표': state.scenario.goals.join(' · '),
              산업: state.scenario.industry,
              '수익 모델': state.scenario.businessModel,
              지역: state.scenario.country + ' ' + state.scenario.region,
            }).map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          {state.scenario.openingAmounts &&
            Object.keys(state.scenario.openingAmounts).length > 0 && (
              <>
                <h4>{state.scenario.businessOperators ? '브랜드 원문 금액' : '원문 기초 금액'}</h4>
                <dl className="property-grid">
                  {Object.entries(state.scenario.openingAmounts).filter(([key]) => key !== 'debtScope').map(([key, value]) => (
                    <div key={key}>
                      <dt>
                        {
                          {
                            capital: '자본금',
                            spent: '사용한 자본금',
                            remainingCapital: '지출 후 자본 잔액',
                            cash: '원문 기준 가용현금',
                            debt: state.scenario.openingAmounts?.debtScope === 'combined' ? '사업자 합산 대출 잔액' : '대출 잔액',
                            landPurchasePrice: '토지 취득가',
                            constructionBudget: '예정 공사비',
                            constructionPaid: '지급한 공사비',
                          }[key]
                        }
                      </dt>
                      <dd>
                        {value.toLocaleString('ko-KR')} {state.scenario.currency}
                      </dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
          {state.scenario.operatorProfiles && (
            <>
              <h4>대표자별 경력</h4>
              <DataTable
                mobileRecords
                headers={['대표자', '경력']}
                rows={Object.entries(state.scenario.operatorProfiles)}
              />
            </>
          )}
          {!!state.scenario.operatingPlans?.length && (
            <>
              <h4>시설과 운영 일정</h4>
              <DataTable
                mobileRecords
                headers={['항목', '담당 사업자', '예정 시기', '내용', '진행 상태']}
                rows={state.scenario.operatingPlans.map((p) => {
                  const review = state.operatingReviews?.[p.id]
                  return [
                    p.title,
                    p.owner ??
                      (state.scenario.businessOperators ? '귀속 미정' : state.scenario.founder),
                    p.period ?? '—',
                    p.detail,
                    review?.status === 'confirmed'
                      ? review.date +
                        ' 확인' +
                        (review.quantity !== undefined
                          ? ' · ' + review.quantity + (p.unit ?? '')
                          : '')
                      : review?.status === 'deferred'
                        ? review.nextMonth + ' 재검토'
                        : p.kind === 'facility'
                          ? '필지 등록'
                          : '예정',
                  ]
                })}
              />
            </>
          )}
          {state.scenario.companyBackground && (
            <>
              <h4 id="company-story" tabIndex={-1}>대표와 기업의 배경</h4>
              <p className="company-background">{state.scenario.companyBackground}</p>
              <button
                type="button"
                className="secondary"
                onClick={onNewFromBackground}
                disabled={!onNewFromBackground}
              >
                <Plus size={15} />이 배경으로 새 시나리오
              </button>
            </>
          )}
        </section>
        <section className="panel">
          <h3 id="data-sources" tabIndex={-1}>시나리오 자료 출처</h3>
          <DataTable
            mobileRecords
            numericColumns={[3, 4]}
            headers={['자료', '출처', '기준 기간', '값', '신뢰도', '구분']}
            rows={state.scenario.sources.map((s) => [
              s.title,
              <span>
                {/^https?:\/\//i.test(s.source) ? (
                  <a href={s.source} target="_blank" rel="noreferrer">
                    {s.dataset || s.source}
                  </a>
                ) : (
                  <>
                    {s.dataset || s.source}
                    {s.dataset && <small className="source-url">{s.source}</small>}
                  </>
                )}
                {s.publishedAt && <small className="source-url">공표 {s.publishedAt}</small>}
                {s.retrievedAt && <small className="source-url">수집 {s.retrievedAt}</small>}
              </span>,
              <span>
                {s.period || s.date}
                {s.comparison && <small className="source-url">{s.comparison}</small>}
              </span>,
              s.value === undefined
                ? '—'
                : s.value.toLocaleString('ko-KR', { maximumFractionDigits: 4 }) +
                  (s.field === 'exchangeRate'
                    ? ' ' + (s.currencyPair?.split('/')[1] ?? state.scenario.currency)
                    : s.field
                      ? '%'
                      : ''),
              s.confidence + '%',
              s.estimated
                ? '추정값'
                : s.origin === 'official-baseline'
                  ? s.status || '공식 통계'
                  : s.dataset?.startsWith('World Bank')
                    ? '세계은행 공표값'
                    : '사용자 제공 실측 자료',
            ])}
            empty="제공된 현실 자료가 없습니다. 초기 수치는 시나리오 추정값입니다."
          />
          <p className="muted">게임 시작 이후의 지표와 사건은 시뮬레이션 결과입니다.</p>
          {state.scenario.taxRules.length > 0 && (
            <>
              <h4>국가·법인별 세율 일정</h4>
              <DataTable
                mobileRecords
                numericColumns={[3]}
                headers={['일정', '적용 국가·법인', '시행일', '세율', '근거']}
                rows={state.scenario.taxRules.map((rule) => [
                  rule.name,
                  rule.country + ' · ' + rule.legalForm,
                  rule.effectiveFrom,
                  rule.rate + '%',
                  rule.source || (rule.estimated ? '시나리오 추정' : '사용자 확인'),
                ])}
              />
            </>
          )}
        </section>
        <section className="panel">
          <h3 id="archived-reports" tabIndex={-1}>보고서 보관함</h3>
          {state.reports
            .slice()
            .reverse()
            .slice(0, limit)
            .map((r) => (
              <details className="record" key={r.id}>
                <summary>
                  <span>
                    <b>{r.headline}</b>
                    <small>
                      {r.date} · 턴 {r.turn}
                    </small>
                  </span>
                  <ChevronDown size={15} />
                </summary>
                <p>{r.summary}</p>
                <button className="secondary" onClick={() => onInspect(r.turn)}>
                  <History size={15} />이 시점 조회
                </button>
              </details>
            ))}
          {!state.reports.length && (
            <p className="inline-empty">첫 결산을 마치면 보고서가 보관됩니다.</p>
          )}
          {state.reports.length > limit && (
            <button className="secondary" onClick={() => setLimit(limit + 40)}>
              이전 보고서 더 보기
            </button>
          )}
        </section>
      </div>
    )
  const entries = [
    ...state.reports.map((r) => ({
      id: r.id,
      type: '결산',
      turn: r.turn,
      date: r.date,
      title: r.turn === 0
        ? '개시 가용현금 ' + money.format(r.metrics.cash)
        : '매출 ' + money.format(r.metrics.revenue) + ' · 영업이익 ' + money.format(r.metrics.operatingProfit),
      body: r.headline + ' · ' + r.summary,
    })),
    ...state.decisions.map((d) => ({
      id: d.id,
      type: '결정',
      turn: d.turn,
      date: d.date,
      title: d.title,
      body: d.background + ' ' + d.outcome,
    })),
    ...state.events.map((e) => ({
      id: e.id,
      type: '사건',
      turn: e.turn,
      date: e.date,
      title: e.title,
      body: [e.description, e.response].filter(Boolean).join(' '),
    })),
  ]
    .filter(
      (entry) =>
        (filter === '전체' || entry.type === filter) &&
        [entry.title, entry.body, entry.date, '턴 ' + entry.turn, entry.type]
          .join(' ')
          .toLocaleLowerCase('ko-KR')
          .includes(query.trim().toLocaleLowerCase('ko-KR')),
    )
    .sort((a, b) => b.turn - a.turn)
  return (
    <section className="panel records-page timeline-panel">
      <div className="panel-heading">
        <h3>기업 연혁 <small aria-live="polite">{entries.length.toLocaleString('ko-KR')}건</small></h3>
        <label className="search">
          <Search size={15} />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setLimit(40)
            }}
            aria-label="이력 검색"
            placeholder="제목, 내용, 날짜, 턴 검색"
          />
        </label>
      </div>
      <div className="tabs" role="group" aria-label="기록 유형">
        {['전체', '결산', '결정', '사건'].map((v) => (
          <button
            key={v}
            aria-pressed={v === filter}
            onClick={() => {
              setFilter(v)
              setLimit(40)
            }}
          >
            {v}
          </button>
        ))}
      </div>
      {entries.slice(0, limit).map((r) => (
        <details className="record" key={r.type + r.id}>
          <summary>
            <span className="chip timeline-kind" data-type={r.type}>{r.type}</span>
            <span>
              <b>{r.title}</b>
              <small>
                {r.date} · 턴 {r.turn}
              </small>
            </span>
            <ChevronDown size={15} />
          </summary>
          <p>{r.body}</p>
          <div className="button-row">
            <button className="secondary" onClick={() => onInspect(r.turn)}>
              <History size={14} />이 시점 조회
            </button>
            <button className="secondary" onClick={() => onBranch(r.turn)}>
              <GitBranch size={14} />
              여기서 분기
            </button>
          </div>
        </details>
      ))}
      {!entries.length && (
        <div className="empty">
          <p>
            {query.trim() || filter !== '전체'
              ? '조건에 맞는 기록이 없습니다.'
              : '첫 결산과 의사결정이 여기에 기록됩니다.'}
          </p>
          {(query || filter !== '전체') && (
            <button
              className="secondary"
              onClick={() => {
                setQuery('')
                setFilter('전체')
                setLimit(40)
              }}
            >
              전체 기록 보기
            </button>
          )}
        </div>
      )}
      {entries.length > limit && (
        <button className="secondary" onClick={() => setLimit(limit + 40)}>
          이전 기록 더 보기 <ArrowRight size={13} />
        </button>
      )}
    </section>
  )
}

export function HistoricalSnapshot({
  state,
  onClose,
  onBranch,
}: {
  state: GameState
  onClose: () => void
  onBranch: (turn: number) => void
}) {
  const [tab, setTab] = useState('재무'),
    [limit, setLimit] = useState(40)
  const m = state.metrics
  const amount = new Intl.NumberFormat('ko-KR', {
    style: 'currency',
    currency: state.scenario.currency,
    maximumFractionDigits: 0,
  })
  const rows: Record<string, { headers: string[]; rows: ReactNode[][] }> = {
    재무: {
      headers: ['계정', '금액'],
      rows: Object.entries({
        가용현금: m.cash,
        매출채권: m.receivables,
        총자산: m.assets,
        총부채: m.liabilities,
        자본총계: m.equity,
        '기간 매출': m.revenue,
        영업이익: m.operatingProfit,
        당기순이익: m.netProfit,
        영업현금흐름: m.operatingCashFlow,
      }).map(([k, v]) => [k, amount.format(v)]),
    },
    인물: {
      headers: ['이름', '직책', '입사일', '연봉'],
      rows: state.employees.map((e) => [e.name, e.role, e.hired, amount.format(e.annualSalary)]),
    },
    프로젝트: {
      headers: ['프로젝트', '집행액', '진행률', '목표일'],
      rows: state.projects.map((p) => [
        p.name,
        amount.format(p.spent),
        Math.round(p.progress) + '%',
        p.targetDate,
      ]),
    },
    계약: {
      headers: ['계약', '상대방', '잔액', '만기'],
      rows: state.contracts.map((c) => [c.name, c.counterparty, amount.format(c.remaining), c.end]),
    },
    정책: {
      headers: ['지속 정책', '적용 시작', '강도', '월 예산 한도'],
      rows: state.policies.map((p) => [
        p.title,
        '턴 ' + p.turn,
        p.intensity + '%',
        p.monthlyBudget === undefined ? '—' : amount.format(p.monthlyBudget),
      ]),
    },
    사건: {
      headers: ['발생일', '사건', '처리 상태'],
      rows: state.events
        .slice()
        .reverse()
        .map((e) => [e.date, e.title, e.resolved ? '처리됨' : '미결']),
    },
    결정: {
      headers: ['결정일', '결정', '결과'],
      rows: state.decisions
        .slice()
        .reverse()
        .map((d) => [d.date, d.title, d.outcome]),
    },
    원장: {
      headers: ['거래일', '거래', '금액'],
      rows: state.ledger
        .slice()
        .reverse()
        .map((t) => [t.date, t.description, amount.format(t.amount)]),
    },
  }
  return (
    <Dialog
      title={'턴 ' + state.turn + ' · 과거 시점'}
      onClose={onClose}
      footer={
        <button className="primary" onClick={() => onBranch(state.turn)}>
          <GitBranch size={15} />이 시점에서 분기
        </button>
      }
    >
      <p>
        {[state.date, state.scenario.companyName, state.reports.at(-1)?.headline]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <div className="tabs snapshot-tabs" role="group" aria-label="과거 기록 종류">
        {Object.keys(rows).map((key) => (
          <button
            key={key}
            onClick={() => {
              setTab(key)
              setLimit(40)
            }}
            aria-pressed={key === tab}
          >
            {key}
          </button>
        ))}
      </div>
      <DataTable
        mobileRecords={rows[tab].headers.length > 2}
        numericColumns={rows[tab].headers.flatMap((label, index) =>
          ['금액', '연봉', '집행액', '진행률', '잔액', '강도', '월 예산 한도'].includes(label)
            ? [index]
            : [],
        )}
        headers={rows[tab].headers}
        rows={rows[tab].rows.slice(0, limit)}
      />
      {rows[tab].rows.length > limit && (
        <button className="secondary" onClick={() => setLimit(limit + 40)}>
          더 보기
        </button>
      )}
    </Dialog>
  )
}
