import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  ArrowRight,
  BookOpenText,
  CalendarDays,
  Check,
  ChevronDown,
  Download,
  Files,
  FolderOpen,
  GitBranch,
  History,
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
      eyebrow="WORLD ARCHIVE"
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
            <strong>{source.name}</strong>의 선택한 턴까지 복사해 새 세계를 만듭니다.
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
                  턴 {turn}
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
                    {slot?.id === save.id && <Check size={13} aria-label="현재 세계" />}
                  </b>
                  <small>
                    턴 {save.turn} ·{' '}
                    {new Date(save.updatedAt).toLocaleString('ko-KR', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                      hour12: false,
                    })}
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
  onNewFromBackground,
}: {
  state: GameState
  page: Page
  onInspect: (turn: number) => Promise<void>
  onBranch: (turn: number) => void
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
  if (page === 'reports')
    return (
      <div className="stack records-page">
        {state.reports.length > 1 && (
          <div className="toolbar-line">
            <label className="field inline">
              결산 기간
              <select
                value={selected}
                onChange={(e) =>
                  setSelected(e.target.value === 'latest' ? 'latest' : Number(e.target.value))
                }
              >
                <option value="latest">최근 결산 · 턴 {state.reports.at(-1)?.turn ?? 0}</option>
                {state.reports
                  .slice()
                  .reverse()
                  .map((r) => (
                    <option key={r.id} value={r.turn}>
                      {r.date} · {r.turn === 0 ? '개시 보고' : '턴 ' + r.turn}
                    </option>
                  ))}
              </select>
            </label>
          </div>
        )}
        {report ? (
          <article className="panel formal-report">
            <div className="eyebrow">MANAGEMENT REPORT</div>
            <h2>
              {state.scenario.companyName}{' '}
              {report.turn === 0
                ? '개시 보고서'
                : periodLabels[state.scenario.timeUnit] + ' 경영보고서'}
            </h2>
            <div className="report-period">
              <CalendarDays size={15} />
              {report.startDate === report.date
                ? report.date
                : report.startDate + ' — ' + report.date}{' '}
              <b>TURN {report.turn}</b>
            </div>
            <h3>{report.headline}</h3>
            <p>{report.summary}</p>
            <div className="summary-grid">
              {(report.turn === 0
                ? [
                    ['가용현금', report.metrics.cash],
                    ['총자산', report.metrics.assets],
                    ['총부채', report.metrics.liabilities],
                  ]
                : [
                    ['매출', report.metrics.revenue],
                    ['영업이익', report.metrics.operatingProfit],
                    ['현금흐름', report.metrics.cashFlow],
                  ]
              ).map(([k, v]) => (
                <div key={k}>
                  <small>{k}</small>
                  <strong>{money.format(Number(v))}</strong>
                </div>
              ))}
            </div>
            <h4>{report.turn === 0 ? '경영 목표' : '실적 변동 요인'}</h4>
            <ul>
              {report.drivers.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
            <h4>위험 요인</h4>
            <ul>
              {report.risks.length ? (
                report.risks.map((d, i) => <li key={i}>{d}</li>)
              ) : (
                <li>특별 위험 보고가 없습니다.</li>
              )}
            </ul>
            {report.events.length > 0 && (
              <>
                <h4>관련 사건</h4>
                <ul>
                  {report.events.map((id) => (
                    <li key={id}>{state.events.find((e) => e.id === id)?.title || id}</li>
                  ))}
                </ul>
              </>
            )}
          </article>
        ) : (
          <div className="panel empty">
            <BookOpenText size={26} />
            <p>첫 턴을 마치면 경영보고서를 확인할 수 있습니다.</p>
          </div>
        )}
      </div>
    )
  if (page === 'documents')
    return (
      <div className="stack records-page">
        <section className="panel">
          <div className="eyebrow">SCENARIO DOSSIER</div>
          <h3>시나리오 원본</h3>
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
              <h4>대표와 기업의 배경</h4>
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
          <div className="eyebrow">SOURCE REGISTER</div>
          <h3>시나리오 자료 출처</h3>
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
          <div className="eyebrow">REPORT ARCHIVE</div>
          <h3>보고서 보관함</h3>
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
      title: r.headline,
      body: r.summary,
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
        <div>
          <div className="eyebrow">COMPANY TIMELINE</div>
          <h3>기업 연혁</h3>
        </div>
        <label className="search">
          <Search size={15} />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setLimit(40)
            }}
            aria-label="이력 검색"
            placeholder="기록 검색"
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
            <span className="chip timeline-kind">{r.type}</span>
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
      eyebrow="HISTORICAL SNAPSHOT"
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
