import { useEffect, useState } from 'react'
import {
  ArrowRight,
  Check,
  CheckCheck,
  ChevronDown,
  CircleAlert,
  ClipboardCheck,
  PenLine,
  Send,
  Sparkles,
} from 'lucide-react'
import { gameMaster } from '../ai'
import { GameEngine, type GameState, type Intent } from '../domain'
import { categoryLabels } from './navigation'
import { WorldClock } from '../domain/world'
export const eventPriority = { critical: 2, warning: 1, info: 0 }
const budgetKinds = ['project', 'research', 'expansion', 'asset']
export type Approval = { eventId?: string; intent: Intent }
export type Approve = (batch: Approval[]) => Promise<boolean>
export const intentLabels: Record<Intent['kind'], string> = {
  price: '가격 조정',
  hire: '채용',
  project: '프로젝트',
  contract: '계약 체결',
  policy: '지속 정책',
  loan: '대출 신청',
  equity: '투자 유치',
  dividend: '배당',
  restructure: '구조조정',
  research: '연구개발',
  expansion: '사업 확장',
  asset: '설비 투자',
  information: '정보 요청',
  hold: '현상 유지',
  investment: '금융자산 투자',
  acquisition: '기업 인수',
  delegate: '권한 위임',
  contractChange: '계약 변경',
  planReview: '운영 계획 확인',
}

function DecisionTerms({
  intent: draft,
  state,
  budget,
  related,
  direct,
}: {
  intent: Intent
  state: GameState
  budget: Intl.NumberFormat
  related?: string
  direct?: boolean
}) {
  const targetName =
    draft.targetId &&
    (state.employees.find((person) => person.id === draft.targetId)?.name ??
      state.competitors.find((company) => company.id === draft.targetId)?.name ??
      state.projects.find((project) => project.id === draft.targetId)?.name ??
      state.contracts.find((contract) => contract.id === draft.targetId)?.name ??
      state.divisions.find((division) => division.id === draft.targetId)?.name ??
      (
        { company: '법인', supplier: '공급업체', lease: '임대인', customer: '고객사' } as Record<
          string,
          string
        >
      )[draft.targetId] ??
      draft.targetId)
  const plan = state.scenario.operatingPlans?.find((item) => item.id === draft.targetId)
  const terms = [
    related && '관련 안건 ' + related,
    targetName && '대상 ' + (plan?.title ?? targetName),
    draft.reviewMonth && '재검토 ' + draft.reviewMonth,
    draft.reviewQuantity !== undefined && '확인 수량 ' + draft.reviewQuantity + (plan?.unit ?? ''),
    draft.kind === 'hire' && '채용 ' + draft.value + '명',
    draft.amount !== undefined &&
      (draft.kind === 'hire'
        ? '1인당 연봉 '
        : draft.kind === 'delegate'
          ? '연봉 '
          : draft.kind === 'investment'
            ? (draft.value ?? 0) < 0
              ? '매각 금액 '
              : '매입 금액 '
            : draft.kind === 'contractChange'
              ? '변경 후 총계약금액 '
              : draft.kind === 'policy'
                ? '월 예산 한도 '
                : budgetKinds.includes(draft.kind)
                  ? '사업 예산 '
                  : '제안 금액 ') + budget.format(draft.amount),
    draft.kind === 'price' &&
      '가격 변동 ' + ((draft.value ?? 0) > 0 ? '+' : '') + draft.value + '%',
    draft.kind === 'policy' &&
      draft.policy &&
      {
        quality: '품질',
        welfare: '복지',
        risk: '위험 관리',
        marketing: '마케팅',
        efficiency: '효율화',
      }[draft.policy] +
        ' 정책 강도 ' +
        draft.value +
        '%',
    draft.kind === 'equity' &&
      draft.value !== undefined &&
      (draft.targetId && draft.targetId !== 'company' ? '양도 지분 ' : '허용 지분 희석 한도 ') +
        draft.value +
        '%',
    draft.kind === 'delegate' && draft.value !== undefined && '스톡옵션 ' + draft.value + '%',
    draft.duration &&
      (draft.kind === 'contractChange' ||
      (draft.kind === 'project' && state.projects.some((p) => p.id === draft.targetId))
        ? '연장 '
        : '기본 기간 ') +
        draft.duration +
        '개월',
    draft.ownerId &&
      '담당자 ' +
        (state.employees.find((person) => person.id === draft.ownerId)?.name ?? draft.ownerId),
    draft.prerequisiteId &&
      '선행 프로젝트 ' +
        (state.projects.find((project) => project.id === draft.prerequisiteId)?.name ??
          draft.prerequisiteId),
    draft.prerequisiteId === null && '선행조건 해제',
    draft.completionCriteria && '완료 기준 ' + draft.completionCriteria,
  ]
  return (
    <small>
      {[
        ...terms,
        direct
          ? '승인하면 엔진이 실행 가능성을 검토합니다.'
          : draft.kind === 'hold'
            ? '추가 조치 없이 안건 종료'
            : draft.kind === 'information'
              ? '자료를 확인한 뒤 다시 결정'
              : intentLabels[draft.kind],
      ]
        .filter(Boolean)
        .join(' · ')}
    </small>
  )
}

export function Decisions({
  state,
  approve,
  busy,
  focusedEvent,
  tab,
  setTab,
}: {
  state: GameState
  approve: Approve
  busy: boolean
  focusedEvent?: string
  tab: string
  setTab: (tab: string) => void
}) {
  const [selection, setSelection] = useState<Record<string, Intent>>({}),
    [agendaLimit, setAgendaLimit] = useState(24),
    [recordLimit, setRecordLimit] = useState(40)
  const [directive, setDirective] = useState(''),
    [target, setTarget] = useState(''),
    [review, setReview] = useState<{
      intent?: Intent
      text: string
      target: string
      turn: number
      decisions: number
      notice?: string
    } | null>(null),
    [working, setWorking] = useState(false)
  const nextReviewMonth = WorldClock.afterMonths(state.date, 1).slice(0, 7)
  const pending = state.events
    .filter((event) => !event.resolved)
    .reverse()
    .sort((a, b) => eventPriority[b.severity] - eventPriority[a.severity])
  const visibleCount = Math.max(agendaLimit, pending.findIndex((e) => e.id === focusedEvent) + 1)
  useEffect(() => {
    setSelection({})
  }, [state.turn, state.decisions.length])
  useEffect(() => {
    if (focusedEvent)
      document.getElementById('agenda-' + focusedEvent)?.focus({ preventScroll: false })
  }, [focusedEvent, tab])
  const selected = pending.filter((e) => selection[e.id])
  const projectBudget = selected.reduce((sum, event) => {
    const intent = selection[event.id]
    return budgetKinds.includes(intent.kind) ? sum + (intent.amount ?? 0) : sum
  }, 0)
  const invalidPlans = selected.filter((event) => {
    const intent = selection[event.id]
    if (intent.kind !== 'planReview') return false
    if (intent.reviewAction === 'defer')
      return !intent.reviewMonth || intent.reviewMonth <= state.date.slice(0, 7)
    const plan = state.scenario.operatingPlans?.find((item) => item.id === event.operatingPlanId)
    return (
      plan?.quantity !== undefined &&
      (intent.reviewQuantity === undefined ||
        !Number.isInteger(intent.reviewQuantity) ||
        intent.reviewQuantity < 0 ||
        intent.reviewQuantity > 100000)
    )
  })
  const related = pending.find((event) => event.id === target)
  const effectiveTarget = related?.id ?? ''
  const matchingInput = review?.text === directive && review.target === effectiveTarget
  const currentReview =
    matchingInput && review.turn === state.turn && review.decisions === state.decisions.length
  const draft = currentReview ? review.intent : null
  const reviewNotice =
    matchingInput &&
    (currentReview
      ? review.notice
      : '세계 상태가 변경되었습니다. 현재 조건으로 지시를 다시 해석해 주세요.')
  const budget = new Intl.NumberFormat('ko-KR', {
    style: 'currency',
    currency: state.scenario.currency,
    maximumFractionDigits: 0,
  })
  return (
    <div className="stack decision-workspace">
      <div className="tabs" role="group" aria-label="의사결정 보기">
        {['결재 대기', '지속 정책', '결정 기록'].map((label) => (
          <button key={label} aria-pressed={tab === label} onClick={() => setTab(label)}>
            {label}
            {label === '결재 대기' && <b>{pending.length}</b>}
          </button>
        ))}
      </div>
      {tab === '결재 대기' ? (
        <>
          <section className="panel directive">
            <div className="section-title">
              <span className="icon-tile violet">
                <PenLine size={19} />
              </span>
              <h3>직접 경영 지시</h3>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                if (working || busy || !directive.trim()) return
                setWorking(true)
                const request = {
                  text: directive,
                  target: effectiveTarget,
                  turn: state.turn,
                  decisions: state.decisions.length,
                }
                setReview(null)
                try {
                  const result = await gameMaster.interpret(
                    directive,
                    state,
                    effectiveTarget || undefined,
                  )
                  setReview({
                    intent: GameEngine.prepareIntent(state, result.intent),
                    ...request,
                    notice: result.notice,
                  })
                } catch (error) {
                  setReview({
                    ...request,
                    notice: error instanceof Error ? error.message : '지시를 해석할 수 없습니다.',
                  })
                } finally {
                  setWorking(false)
                }
              }}
            >
              <label className="field">
                <select
                  aria-label="관련 안건"
                  value={effectiveTarget}
                  disabled={busy}
                  onChange={(e) => {
                    setTarget(e.target.value)
                    setReview(null)
                  }}
                >
                  <option value="">관련 안건 없음</option>
                  {pending.map((event) => (
                    <option key={event.id} value={event.id}>
                      {event.title}
                    </option>
                  ))}
                </select>
              </label>
              <div className="input-action">
                <input
                  value={directive}
                  disabled={busy}
                  onChange={(e) => {
                    setDirective(e.target.value)
                    setReview(null)
                  }}
                  maxLength={1500}
                  placeholder="예: 제품 가격 3% 인하"
                  aria-label="자유 입력 경영 지시"
                />
                <button className="primary" disabled={working || busy || !directive.trim()}>
                  <Sparkles size={15} />
                  {working ? '해석 중' : '지시 해석'}
                </button>
              </div>
            </form>
            {reviewNotice && (
              <p className="notice" role="status">
                {reviewNotice}
              </p>
            )}
            {draft && (
              <div className="proposal">
                <span>
                  <b>
                    {intentLabels[draft.kind]} · {draft.title}
                  </b>
                  <DecisionTerms
                    intent={draft}
                    state={state}
                    budget={budget}
                    related={related?.title}
                    direct
                  />
                </span>
                <button
                  className="primary"
                  disabled={busy}
                  onClick={async () => {
                    if (await approve([{ eventId: effectiveTarget || undefined, intent: draft }])) {
                      setReview(null)
                      setDirective('')
                      setTarget('')
                    }
                  }}
                >
                  지시 승인
                  <ArrowRight size={14} />
                </button>
              </div>
            )}
          </section>
          <div
            className={'list-heading decision-batch' + (selected.length ? ' has-selection' : '')}
          >
            <div className="batch-summary">
              {selected.length ? (
                <>
                  <button className="text-link" disabled={busy} onClick={() => setSelection({})}>
                    선택 해제
                  </button>
                  {projectBudget > 0 && <span>사업 예산 {budget.format(projectBudget)}</span>}
                </>
              ) : (
                <>
                  <h3>경영 안건</h3>
                  <span>중요도순</span>
                </>
              )}
            </div>
            <button
              disabled={busy || !selected.length || invalidPlans.length > 0}
              className={selected.length ? 'primary' : 'secondary'}
              onClick={async () => {
                if (
                  await approve(
                    selected.map((event) => ({ eventId: event.id, intent: selection[event.id] })),
                  )
                )
                  setSelection({})
              }}
            >
              <CheckCheck size={15} />
              선택한 {selected.length}건 일괄 결재
            </button>
          </div>
          {pending.slice(0, visibleCount).map((event) => (
            <article
              className="panel agenda"
              data-severity={event.severity}
              key={event.id}
              id={'agenda-' + event.id}
              tabIndex={-1}
            >
              <div className="agenda-meta">
                <span
                  className={
                    'chip ' +
                    (event.severity === 'critical'
                      ? 'rose'
                      : event.severity === 'warning'
                        ? 'apricot'
                        : 'violet')
                  }
                >
                  {event.operatingPlanId ? '운영 일정' : categoryLabels[event.category]}
                </span>
                {event.severity === 'critical' && <b className="negative">긴급</b>}
                {event.severity === 'warning' && <b className="attention">주의</b>}
                <span className="push">
                  {event.date} · 턴 {event.turn}
                </span>
              </div>
              <h3>{event.title}</h3>
              <p>{event.description}</p>
              {event.response && <p className="notice">{event.response}</p>}
              <div className="agenda-actions">
                <details>
                  <summary>
                    발생 배경과 영향 <ChevronDown size={14} />
                  </summary>
                  <p>
                    {event.cause}
                    {!event.operatingPlanId && ' · 예상 지속 ' + event.duration + '턴'} ·{' '}
                    {event.scope}
                    {event.exposure && <> · {event.exposure}</>}
                    {event.probability !== undefined && (
                      <>
                        {' '}
                        · 판정 확률 {(event.probability * 100).toFixed(1)}% {event.probabilityBasis}
                      </>
                    )}
                    {' · '}
                    {state.employees.find((p) => p.id === event.actorId)?.name ??
                      state.competitors.find((c) => c.id === event.actorId)?.name ??
                      state.projects.find((p) => p.id === event.actorId)?.name ??
                      state.contracts.find((c) => c.id === event.actorId)?.name ??
                      (event.operatingPlanId ? event.actorId : '경영 환경')}
                  </p>
                </details>
                {!event.operatingPlanId && (
                  <button
                    className="text-link"
                    disabled={busy}
                    onClick={() => {
                      setTarget(event.id)
                      setReview(null)
                      document
                        .querySelector<HTMLInputElement>('.directive .input-action input')
                        ?.focus()
                    }}
                  >
                    <Send size={14} />
                    다른 조건 제안
                  </button>
                )}
              </div>
              <div className="options">
                {event.options.map((intent, index) => {
                  let prepared: Intent
                  try {
                    prepared = GameEngine.prepareIntent(
                      state,
                      intent.reviewAction === 'defer'
                        ? { ...intent, reviewMonth: nextReviewMonth }
                        : intent,
                    )
                  } catch (error) {
                    return (
                      <button key={intent.id} disabled>
                        <b>{String.fromCharCode(65 + index)}</b>
                        <span>
                          {intent.title}
                          <small>
                            {error instanceof Error
                              ? error.message
                              : '현재 조건으로 승인할 수 없습니다.'}
                          </small>
                        </span>
                      </button>
                    )
                  }
                  return (
                    <button
                      key={intent.id}
                      disabled={busy}
                      aria-pressed={selection[event.id]?.id === intent.id}
                      onClick={() =>
                        setSelection((old) => {
                          const next = { ...old }
                          if (next[event.id]?.id === intent.id) delete next[event.id]
                          else next[event.id] = prepared
                          return next
                        })
                      }
                    >
                      <b>{String.fromCharCode(65 + index)}</b>
                      <span>
                        {intent.title}
                        <DecisionTerms
                          intent={
                            selection[event.id]?.id === intent.id ? selection[event.id] : prepared
                          }
                          state={state}
                          budget={budget}
                        />
                      </span>
                      {selection[event.id]?.id === intent.id && <Check size={15} />}
                    </button>
                  )
                })}
              </div>
              {selection[event.id]?.reviewAction === 'defer' && (
                <label className="field">
                  다시 확인할 월
                  <input
                    type="month"
                    required
                    disabled={busy}
                    value={selection[event.id].reviewMonth ?? ''}
                    min={nextReviewMonth}
                    onChange={(e) =>
                      setSelection({
                        ...selection,
                        [event.id]: { ...selection[event.id], reviewMonth: e.target.value },
                      })
                    }
                  />
                </label>
              )}
              {selection[event.id]?.reviewAction === 'confirm' &&
                event.options.some((option) => option.reviewQuantity !== undefined) && (
                  <label className="field">
                    실제 확인 수량 (
                    {
                      state.scenario.operatingPlans?.find(
                        (plan) => plan.id === event.operatingPlanId,
                      )?.unit
                    }
                    )
                    <input
                      type="number"
                      required
                      min={0}
                      max={100000}
                      step={1}
                      disabled={busy}
                      value={selection[event.id].reviewQuantity ?? ''}
                      onChange={(e) =>
                        setSelection({
                          ...selection,
                          [event.id]: {
                            ...selection[event.id],
                            reviewQuantity:
                              e.target.value === '' ? undefined : e.target.valueAsNumber,
                          },
                        })
                      }
                    />
                  </label>
                )}
              {invalidPlans.includes(event) && (
                <p className="plan-warning" role="alert">
                  {selection[event.id].reviewAction === 'defer'
                    ? '다음 달 이후의 날짜를 선택해 주세요.'
                    : '실제 수량은 0~100,000 사이 정수로 입력해 주세요.'}
                </p>
              )}
            </article>
          ))}
          {pending.length > visibleCount && (
            <button className="secondary" onClick={() => setAgendaLimit(visibleCount + 24)}>
              안건 더 보기 ({pending.length - visibleCount}건 남음)
            </button>
          )}
          {!pending.length && (
            <div className="panel empty">
              <ClipboardCheck size={26} />
              <p>모든 안건을 처리했습니다.</p>
            </div>
          )}
        </>
      ) : tab === '지속 정책' ? (
        <section className="panel">
          <h3>시행 중인 정책</h3>
          {state.policies.length ? (
            state.policies.map((policy) => (
              <div className="record-row" key={policy.id}>
                <span>
                  <b>{policy.title}</b>
                  <small>
                    턴 {policy.turn}부터 적용
                    {policy.monthlyBudget !== undefined &&
                      ' · 월 예산 한도 ' + budget.format(policy.monthlyBudget)}
                  </small>
                </span>
                <strong>{policy.intensity}%</strong>
              </div>
            ))
          ) : (
            <div className="empty">
              <p>시행 중인 지속 정책이 없습니다.</p>
              <button
                className="secondary"
                onClick={() => {
                  setTab('결재 대기')
                  requestAnimationFrame(() =>
                    document
                      .querySelector<HTMLInputElement>('.directive .input-action input')
                      ?.focus(),
                  )
                }}
              >
                <PenLine size={15} />
                정책 지시 작성
              </button>
            </div>
          )}
        </section>
      ) : (
        <section className="panel">
          <h3>결정 기록</h3>
          {state.decisions
            .slice(-recordLimit)
            .reverse()
            .map((d) => (
              <details className="record" key={d.id}>
                <summary>
                  <span>
                    <b>{d.title}</b>
                    <small>
                      {d.date} · {intentLabels[d.kind]}
                    </small>
                  </span>
                  <ChevronDown size={15} />
                </summary>
                <p>{d.background}</p>
                <p>{d.outcome}</p>
              </details>
            ))}
          {state.decisions.length > recordLimit && (
            <button className="secondary" onClick={() => setRecordLimit(recordLimit + 40)}>
              이전 결정 더 보기 ({state.decisions.length - recordLimit}건 남음)
            </button>
          )}
          {!state.decisions.length && (
            <div className="inline-empty">
              <CircleAlert size={15} />
              아직 승인한 결정이 없습니다.
            </div>
          )}
        </section>
      )}
    </div>
  )
}
