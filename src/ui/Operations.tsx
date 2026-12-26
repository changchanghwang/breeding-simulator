import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Activity,
  BriefcaseBusiness,
  Check,
  ChevronDown,
  FileClock,
  Folders,
  Landmark,
  Layers,
  Plus,
  Scale,
  Search,
  Wallet,
} from 'lucide-react'
import type { GameState, Intent } from '../domain'
import { gameMaster, type IndustryQuestion } from '../ai'
import { accountLabels, type Page } from './navigation'
import { IndustryRegistry } from './IndustryRegistry'
import { CurrencyInput } from './CurrencyInput'
import { IndustrySettingField } from '../scenario/IndustrySettingField'
import { intentLabels, type Approve } from './Decisions'
import './operations.css'

export function DataTable({
  headers,
  rows,
  empty = '조회할 기록이 없습니다.',
  mobileRecords = false,
  numericColumns = [],
}: {
  headers: string[]
  rows: ReactNode[][]
  empty?: string
  mobileRecords?: boolean
  numericColumns?: number[]
}) {
  return rows.length ? (
    <div className={'table-scroll' + (mobileRecords ? ' mobile-record-table' : '')}>
      <table role="table">
        <thead role="rowgroup">
          <tr role="row">
            {headers.map((h, i) => (
              <th key={h} scope="col" role="columnheader" className={numericColumns.includes(i) ? 'number-cell' : undefined}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((row, i) => (
            <tr key={i} role="row">
              {row.map((v, j) => (
                <td
                  key={j}
                  role="cell"
                  className={numericColumns.includes(j) ? 'number-cell' : undefined}
                  data-wide={mobileRecords && typeof v === 'string' && v.length > (numericColumns.includes(j) ? 16 : 35) || undefined}
                >
                  {mobileRecords && <span className="mobile-column-title" aria-hidden="true">{headers[j]}</span>}
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <div className="empty">
      <FileClock size={23} />
      <p>{empty}</p>
    </div>
  )
}

type ActionFormProps = {
  state: GameState
  kinds: Intent['kind'][]
  approve: Approve
  busy: boolean
}

export function ActionForm({ summary, ...props }: ActionFormProps & { summary: string }) {
  const { scenario } = props.state
  const [selected, setSelected] = useState(props.kinds[0])
  const restoreFocus = useRef(false)
  const [open, setOpen] = useState(
    props.state.status === 'bankrupt' && props.kinds.includes('restructure'),
  )
  return (
    <div className="operation-control">
      <div>
        <b>{scenario.businessOperators ? scenario.founder + ' 사업자 장부' : scenario.companyName}</b>
        <span>{summary}</span>
      </div>
      {props.state.status === 'bankrupt' && !props.kinds.includes('restructure') ? null : open ? (
        <OperationProposal {...props} initialKind={selected} onClose={() => {
          restoreFocus.current = true
          setOpen(false)
        }} />
      ) : (
        <div className="proposal-launcher">
          {props.kinds.length > 1 && (
            <select aria-label="작성할 안건 유형" disabled={props.busy} value={selected} onChange={(e) => setSelected(e.target.value as Intent['kind'])}>
              {props.kinds.map((kind) => <option key={kind} value={kind}>{intentLabels[kind]}</option>)}
            </select>
          )}
          <button
            ref={(node) => {
              if (node && restoreFocus.current) {
                node.focus({ preventScroll: true })
                restoreFocus.current = false
              }
            }}
            className="secondary"
            disabled={props.busy}
            aria-label={intentLabels[selected] + ' 제안'}
            onClick={() => setOpen(true)}
          >
            <Plus size={15} />
            {props.kinds.length === 1 ? intentLabels[selected] + ' 제안' : '제안'}
          </button>
        </div>
      )}
    </div>
  )
}

function OperationProposal({
  state,
  kinds,
  approve,
  busy,
  onClose,
  initialKind,
}: ActionFormProps & { initialKind: Intent['kind']; onClose: () => void }) {
  const [kind, setKind] = useState(initialKind),
    [title, setTitle] = useState(''),
    [amount, setAmount] = useState(''),
    [duration, setDuration] = useState(initialKind === 'contractChange' ? '' : '6'),
    [target, setTarget] = useState(''),
    [value, setValue] = useState(''),
    [mode, setMode] = useState('default')
  const [questions, setQuestions] = useState<IndustryQuestion[]>([]),
    [industrySettings, setIndustrySettings] = useState<Record<string, string | number>>({}),
    [proposing, setProposing] = useState(false),
    [providerNote, setProviderNote] = useState('')
  const [owner, setOwner] = useState(''),
    [prerequisite, setPrerequisite] = useState(''),
    [criteria, setCriteria] = useState('')
  const projectPlan = ['project', 'research', 'asset', 'hire', 'expansion'].includes(kind)
  const variants: Partial<Record<Intent['kind'], [string, string][]>> = {
    equity: [
      ['default', '신주 발행'],
      ['transfer', '보유 지분 양도'],
    ],
    delegate: [
      ['default', '팀장 임명 및 권한 위임'],
      ['salary', '연봉 협상'],
      ['options', '스톡옵션 부여'],
    ],
    contract: [
      ['default', '고객 계약'],
      ['supplier', '공급 계약'],
      ['lease', '설비 리스'],
    ],
    investment: [
      ['default', '금융자산 매수'],
      ['sell', '금융자산 매각'],
    ],
    project: [
      ['default', '신규 프로젝트'],
      ['amend', '예산·일정·담당 변경'],
    ],
  }
  const targets =
    kind === 'delegate'
      ? state.employees.filter((e) => e.status === 'active')
      : kind === 'contractChange'
        ? state.contracts.filter((c) => c.status === 'active' && c.kind !== 'loan')
        : kind === 'acquisition'
          ? state.competitors.filter((c) => c.status === 'active')
          : kind === 'project' && mode === 'amend'
            ? state.projects.filter((p) => p.status === 'active' || p.status === 'delayed')
            : []
  const needsTarget =
    ['delegate', 'contractChange', 'acquisition'].includes(kind) ||
    (kind === 'project' && mode === 'amend')
  const freeTarget = kind === 'expansion' || (kind === 'equity' && mode === 'transfer')
  const contract =
    kind === 'contractChange' ? state.contracts.find((entry) => entry.id === target) : undefined
  const needsAmount = !['delegate', 'restructure'].includes(kind) || mode === 'salary'
  const needsValue = kind === 'equity' || kind === 'hire' || mode === 'options'
  const hasDuration = [
    'project',
    'hire',
    'contract',
    'contractChange',
    'loan',
    'asset',
    'expansion',
    'research',
  ].includes(kind)
  return (
    <form
      className="panel action-form"
      onSubmit={async (e) => {
        e.preventDefault()
        const intent: Intent = { id: crypto.randomUUID(), kind, title: title.trim() }
        if (needsAmount && amount !== '') intent.amount = Number(amount)
        if (hasDuration && duration !== '') intent.duration = Number(duration)
        if (needsTarget || freeTarget) intent.targetId = target.trim()
        if (kind === 'contract' && mode !== 'default') intent.targetId = mode
        if (needsValue && value !== '') intent.value = Number(value)
        if (kind === 'investment' && mode === 'sell') intent.value = -1
        if (kind === 'expansion') intent.industrySettings = industrySettings
        if (projectPlan) {
          if (owner) intent.ownerId = owner
          if (prerequisite) intent.prerequisiteId = prerequisite === 'clear' ? null : prerequisite
          if (criteria.trim()) intent.completionCriteria = criteria.trim()
        }
        if (await approve([{ intent }])) onClose()
      }}
    >
      <fieldset className="proposal-fields" disabled={busy}>
        <label className="field">
          안건 유형
          <select
            aria-label="안건 유형"
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as Intent['kind'])
              setDuration(e.target.value === 'contractChange' ? '' : '6')
              setOwner('')
              setPrerequisite('')
              setCriteria('')
              setTarget('')
              setValue('')
              setAmount('')
              setMode('default')
              setQuestions([])
              setIndustrySettings({})
              setProviderNote('')
            }}
            disabled={proposing}
          >
            {kinds.map((k) => (
              <option key={k} value={k}>
                {intentLabels[k]}
              </option>
            ))}
          </select>
        </label>
        {variants[kind] && (
          <label className="field">
            세부 유형
            <select
              value={mode}
              onChange={(e) => {
                setMode(e.target.value)
                setDuration(e.target.value === 'amend' ? '' : '6')
                setOwner('')
                setPrerequisite('')
                setCriteria('')
                setTarget('')
                setAmount('')
                setValue('')
              }}
            >
              {variants[kind]!.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          안건명
          <input
            autoFocus
            required
            value={title}
            maxLength={120}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="안건 이름"
          />
        </label>
        {needsTarget && (
          <label className="field">
            대상
            <select
              required
              value={target}
              onChange={(e) => {
                setTarget(e.target.value)
                if (kind === 'contractChange') {
                  setAmount('')
                  setDuration('')
                }
              }}
            >
              <option value="">{targets.length ? '선택' : '선택 가능한 대상 없음'}</option>
              {targets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {freeTarget && (
          <label className="field">
            {kind === 'expansion' ? '진출 산업' : '지분 양수인'}
            <input
              required
              value={target}
              onChange={(e) => {
                setTarget(e.target.value)
                setQuestions([])
                setIndustrySettings({})
                setProviderNote('')
              }}
              maxLength={100}
              disabled={proposing}
            />
          </label>
        )}
        {kind === 'expansion' && (
          <div className="industry-proposal">
            <button
              type="button"
              className="secondary"
              disabled={!target.trim() || proposing}
              onClick={async () => {
                setProposing(true)
                setProviderNote('')
                try {
                  const proposal = await gameMaster.questions(
                    { ...state.scenario, industry: target, industrySettings: {} },
                    title,
                  )
                  setQuestions(proposal.value)
                  setIndustrySettings(
                    Object.fromEntries(proposal.value.map((q) => [q.label, q.suggestion])),
                  )
                  setProviderNote(proposal.notice || '제안된 운영 가정을 검토하고 수정해 주세요.')
                } catch (e) {
                  setProviderNote(String(e))
                } finally {
                  setProposing(false)
                }
              }}
            >
              {proposing ? '질문 생성 중' : '업종별 운영 조건 제안'}
            </button>
            {providerNote && <p className="muted">{providerNote}</p>}
            {questions.map((q) => (
              <IndustrySettingField
                key={q.label}
                label={q.label}
                value={industrySettings[q.label] ?? ''}
                currency={state.scenario.currency}
                question={q}
                onChange={(value) =>
                  setIndustrySettings((previous) => ({ ...previous, [q.label]: value }))
                }
              />
            ))}
          </div>
        )}
        {projectPlan && (
          <>
            <label className="field">
              담당자
              <select value={owner} onChange={(e) => setOwner(e.target.value)}>
                <option value="">{mode === 'amend' ? '현재 담당자 유지' : '자동 배정'}</option>
                {state.employees
                  .filter((person) => person.status === 'active')
                  .map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name} · {person.role}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field">
              선행 프로젝트
              <select value={prerequisite} onChange={(e) => setPrerequisite(e.target.value)}>
                <option value="">{mode === 'amend' ? '기존 조건 유지' : '없음'}</option>
                {mode === 'amend' && <option value="clear">기존 의존 관계 해제</option>}
                {state.projects
                  .filter((p) => p.id !== target && p.status !== 'failed')
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field">
              완료 검수 기준
              <input
                maxLength={160}
                value={criteria}
                onChange={(e) => setCriteria(e.target.value)}
                placeholder={mode === 'amend' ? '현재 기준 유지' : '예: 고객 인수 테스트 통과'}
              />
            </label>
          </>
        )}
        {needsAmount && (
          <label className="field">
            {kind === 'hire'
              ? '1인당 연봉'
              : mode === 'salary'
                ? '연봉'
                : kind === 'contractChange'
                  ? '변경 후 총계약금액'
                  : '금액'}{' '}
            ({state.scenario.currency})
            <CurrencyInput
              key={kind + '-' + mode + (kind === 'contractChange' ? '-' + target : '')}
              currency={state.scenario.currency}
              required={kind !== 'contractChange' && mode !== 'amend'}
              min={1}
              placeholder={contract ? '현재 ' + contract.amount.toLocaleString('ko-KR') : '0'}
              value={amount}
              onValueChange={setAmount}
            />
          </label>
        )}
        {needsValue && (
          <label className="field">
            {kind === 'hire'
              ? '채용 인원'
              : mode === 'options'
                ? '스톡옵션 비율'
                : mode === 'transfer'
                  ? '양도할 지분'
                  : '허용할 희석 한도'}{' '}
            {kind === 'hire' ? '(명)' : '(%)'}
            <input
              value={value}
              type="number"
              step={kind === 'hire' ? 1 : '.01'}
              min={kind === 'hire' ? 1 : mode === 'transfer' ? '.01' : '0'}
              max={kind === 'hire' ? 3000 : 100}
              required={mode !== 'default'}
              placeholder={kind === 'hire' ? '1' : mode === 'default' ? '100' : ''}
              onChange={(e) => setValue(e.target.value)}
            />
          </label>
        )}
        {hasDuration && (
          <label className="field">
            {kind === 'contractChange'
              ? '만기 연장 (개월)'
              : mode === 'amend'
                ? '일정 연장 (개월)'
                : '기간 (개월)'}
            <input
              type="number"
              required={kind !== 'contractChange' && mode !== 'amend'}
              placeholder={contract ? '현재 만기 ' + contract.end : undefined}
              min="1"
              max="600"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
            />
          </label>
        )}
        <div className="button-row">
          <button className="secondary" type="button" disabled={busy} onClick={onClose}>
            취소
          </button>
          <button
            className="primary"
            disabled={busy || proposing || (needsTarget && !targets.length) || (kind === 'contractChange' && !amount && !duration)}
          >
            <Check size={15} />
            승인
          </button>
        </div>
      </fieldset>
    </form>
  )
}

export function EntityHistory({ id, state }: { id: string; state: GameState }) {
  const [limit, setLimit] = useState(10)
  const records = [
    ...state.feedback
      .filter((review) => review.employeeId === id || review.authorId === id)
      .map((review) => ({
        id: review.id,
        date: review.date,
        title: review.assessment + ' · ' + review.comment,
      })),
    ...state.events
      .filter((e) => e.actorId === id)
      .map((e) => ({ id: e.id, date: e.date, title: e.title })),
    ...state.decisions
      .filter((d) => d.targetId === id || d.actorId === id || d.id === id)
      .map((d) => ({ id: d.id, date: d.date, title: d.title + ' · ' + d.outcome })),
    ...state.ledger
      .filter((t) => t.reference === id)
      .map((t) => ({
        id: t.id,
        date: t.date,
        title: t.description + ' · ' + t.amount.toLocaleString() + ' ' + state.scenario.currency,
      })),
  ]
  return (
    <div className="entity-history">
      <h4>관련 이력</h4>
      {records.length ? (
        records
          .sort((a, b) => b.date.localeCompare(a.date))
          .slice(0, limit)
          .map((r, i) => (
            <div key={r.id + i}>
              <time>{r.date}</time>
              {r.title}
            </div>
          ))
      ) : (
        <small>연결된 거래와 사건이 없습니다.</small>
      )}
      {records.length > limit && (
        <button className="secondary" onClick={() => setLimit((current) => current + 20)}>
          이전 이력 더 보기
        </button>
      )}
    </div>
  )
}

export function Finance({
  state,
  approve,
  busy,
  initialTab = '재무상태표',
}: {
  state: GameState
  approve: Approve
  busy: boolean
  initialTab?: '재무상태표' | '손익계산서' | '대출·지원금'
}) {
  const [tab, setTab] = useState<string>(initialTab),
    [limit, setLimit] = useState(60),
    [query, setQuery] = useState('')
  const m = state.metrics,
    report = state.reports.at(-1),
    closed = report?.metrics ?? m,
    currency = new Intl.NumberFormat('ko-KR', {
      style: 'currency',
      currency: state.scenario.currency,
      maximumFractionDigits: 0,
    })
  const sections: Record<string, [string, number, boolean?][][]> = {
    재무상태표: [
      [
        ['자산총계', m.assets, true],
        ...(
          [
            'cash',
            'restrictedCash',
            'receivables',
            'inventory',
            'financialAssets',
            'land',
            'buildings',
            'equipment',
            'intangibles',
            'depreciation',
          ] as const
        ).map((k) => [accountLabels[k], state.accounts[k]] as [string, number]),
      ],
      [
        ['부채총계', m.liabilities, true],
        ...(
          [
            'debt',
            'payables',
            'wagesPayable',
            'interestPayable',
            'deferredRevenue',
            'leases',
            'taxPayable',
            'grantLiability',
          ] as const
        ).map((k) => [accountLabels[k], -state.accounts[k]] as [string, number]),
        ['자본총계', m.equity, true],
        ['부채 및 자본총계', m.liabilities + m.equity, true],
      ],
    ],
    손익계산서: [
      [
        ['매출', closed.revenue],
        ['매출원가', closed.revenue - closed.grossProfit],
        ['매출총이익', closed.grossProfit, true],
        ['영업비용', closed.grossProfit - closed.operatingProfit],
        ['영업이익', closed.operatingProfit, true],
        [
          '기타 영업외손익',
          closed.netProfit + closed.tax + closed.interest - closed.operatingProfit,
        ],
        ['이자비용', closed.interest],
        ['법인세', closed.tax],
        ['당기순이익', closed.netProfit, true],
      ],
    ],
    현금흐름표: [
      [
        ['기초 현금 (제한 현금 포함)', closed.cash + closed.restrictedCash - closed.cashFlow],
        ['영업활동 현금흐름', closed.operatingCashFlow],
        ['투자활동 현금흐름', closed.investingCashFlow],
        ['재무활동 현금흐름', closed.financingCashFlow],
        ['현금 순증감', closed.cashFlow, true],
        ['기말 가용현금', closed.cash, true],
        ['기말 사용제한 현금', closed.restrictedCash],
      ],
    ],
  }
  const sourceNames = new Map<string, string>([
    ['bank', '금융기관'], ['tax-office', '세무 당국'], ['customers', '고객'],
    ['suppliers', '공급업체'], ['payroll', '급여'], ['operations', '기업 운영'],
    ['fixed-assets', '고정자산'], ['portfolio', '금융자산'], ['grant', '정부지원금'],
    ['sales', '영업 활동'], ['husbandry', '사육 운영'], ['opening', '개시 잔액'],
  ])
  if (tab === '거래 원장') {
    const entities = [
      ...state.contracts, ...state.projects, ...state.divisions, ...state.employees, ...state.shareholders,
    ]
    entities.forEach((entity) => sourceNames.set(entity.id, entity.name))
    state.decisions.forEach((decision) => sourceNames.set(decision.id, decision.title))
  }
  const journal = tab === '거래 원장' ? state.ledger
    .filter((t) =>
      [t.description, accountLabels[t.debit], accountLabels[t.credit], t.reference, sourceNames.get(t.reference), t.date]
        .join(' ').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
    )
    .slice()
    .reverse() : []
  return (
    <div className="stack operations-workspace">
      <div className="summary-grid finance-totals">
        {(
          [
            ['총자산', m.assets, Wallet, 'var(--blue-ink)'],
            ['총부채', m.liabilities, Landmark, 'var(--apricot-ink)'],
            ['자본총계', m.equity, Scale, 'var(--mint-ink)'],
          ] as const
        ).map(([label, value, Icon, color]) => (
          <div className="panel" key={label}>
            <span className="data-label">
              <Icon size={16} color={color} />
              {label}
            </span>
            <strong className={value < 0 ? 'loss' : undefined}>{currency.format(value)}</strong>
          </div>
        ))}
      </div>
      <ActionForm
        key={state.status === 'bankrupt' ? 'recovery' : 'finance'}
        summary={
          (tab === '손익계산서' || tab === '현금흐름표'
            ? report
              ? report.startDate + ' ~ ' + report.date + ' 결산'
              : state.date + ' 개시 기준'
            : state.date + ' 기준') + ' · ' + state.scenario.currency
        }
        state={state}
        kinds={
          state.status === 'bankrupt'
            ? ['restructure']
            : ['loan', 'equity', 'investment', 'dividend', 'restructure']
        }
        approve={approve}
        busy={busy}
      />
      <section className="panel">
        <div className="tabs finance-tabs" role="group" aria-label="재무 자료">
          {[...Object.keys(sections), '거래 원장', '주주 명부', '대출·지원금'].map((k) => (
            <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>
              {k}
            </button>
          ))}
        </div>
        {tab === '대출·지원금' ? (
          <div className="stack finance-agreements">
            <section>
              <h3>대출 약정과 잔액</h3>
              <DataTable
                mobileRecords
                headers={['대출 상품', '약정 금리', '거치기간', '상환 조건', '만기', '원금 잔액']}
                numericColumns={[2, 5]}
                empty="대출 약정이 없습니다."
                rows={state.contracts
                  .filter((contract) => contract.kind === 'loan')
                  .map((contract) => [
                    contract.name,
                    (contract.rateType === 'fixed' ? '고정 ' : '변동 · 약정 시점 ') +
                      contract.rate +
                      '%',
                    contract.grace + '개월',
                    { equalPrincipal: '원금균등', annuity: '원리금균등', bullet: '만기일시' }[
                      contract.method
                    ] +
                      ' · ' +
                      (contract.months - contract.grace) +
                      '개월 · ' +
                      contract.interval +
                      '개월 주기',
                    contract.end,
                    currency.format(contract.remaining),
                  ])}
              />
            </section>
            <section>
              <h3>지원금 지급 약정</h3>
              <DataTable
                mobileRecords
                headers={['사업명', '첫 지급일', '기간', '월 지급액 / 인', '수령인', '수령 계좌']}
                numericColumns={[2, 3]}
                empty="등록한 지급 일정이 없습니다."
                rows={(state.scenario.supportSchedules ?? [])
                  .filter(
                    (r) =>
                      !state.scenario.businessOperators ||
                      r.recipients.includes(state.scenario.founder),
                  )
                  .map((r) => [
                    r.program,
                    r.firstPayment,
                    r.months + '개월',
                    currency.format(r.monthlyAmount),
                    state.scenario.businessOperators
                      ? state.scenario.founder
                      : r.recipients.join(', '),
                    r.account === 'personal' ? '대표 개인' : '사업용 · 용도 제한',
                  ])}
              />
            </section>
            <section>
              <h3>지원금 수령 내역</h3>
              <DataTable
                mobileRecords
                headers={['지급일', '사업명', '수령인', '입금 구분', '지급액']}
                numericColumns={[4]}
                empty="현재 게임 날짜까지 수령한 지원금이 없습니다."
                rows={(state.supportReceipts ?? [])
                  .slice()
                  .reverse()
                  .map((r) => [
                    r.date,
                    state.scenario.supportSchedules?.find((s) => s.id === r.scheduleId)?.program ??
                      '지원금',
                    r.recipient,
                    r.account === 'personal' ? '개인 수령' : '사업자 제한현금',
                    currency.format(r.amount),
                  ])}
              />
            </section>
          </div>
        ) : tab === '주주 명부' ? (
          <DataTable
            mobileRecords
            numericColumns={[1, 2, 3, 4]}
            headers={['주주', '지분', '납입 자본', '누적 배당', '개인 양도 대금']}
            rows={state.shareholders.map((s) => [
              s.name,
              s.share.toFixed(2) + '%',
              currency.format(s.paidIn),
              currency.format(s.dividends),
              currency.format(s.privateProceeds),
            ])}
          />
        ) : tab === '거래 원장' ? (
          <>
            <label className="search">
              <Search size={15} />
              <input
                aria-label="원장 검색"
                placeholder="일자, 계정과목 또는 거래 검색"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setLimit(60)
                }}
              />
            </label>
            <DataTable
              mobileRecords
              numericColumns={[4]}
              empty={
                query.trim() ? '검색어와 일치하는 거래가 없습니다.' : '기록된 거래가 없습니다.'
              }
              headers={['거래일', '거래 내용', '차변', '대변', '금액', '관련 기록']}
              rows={journal
                .slice(0, limit)
                .map((t) => [
                  t.date,
                  t.description,
                  accountLabels[t.debit],
                  accountLabels[t.credit],
                  currency.format(t.amount),
                  sourceNames.get(t.reference) || t.reference || '—',
                ])}
            />
            {journal.length > limit && (
              <button className="secondary" onClick={() => setLimit(limit + 60)}>
                이전 거래 더 보기
              </button>
            )}
          </>
        ) : (
          <div className="statement">
            {sections[tab].map((group, i) => (
              <DataTable
                key={group[0][0]}
                headers={[
                  tab === '재무상태표' ? (i ? '부채와 자본' : '자산') : '계정과목',
                  tab === '재무상태표' ? '현재 잔액' : report ? '최근 결산' : '개시 금액',
                ]}
                numericColumns={[1]}
                rows={group.map(([label, value, total]) => [
                  total ? <strong>{label}</strong> : label,
                  <span className={value < 0 ? 'loss' : value === 0 ? 'muted' : undefined}>
                    {currency.format(value || 0)}
                  </span>,
                ])}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

export function Operations({
  state,
  page,
  approve,
  busy,
  selectedProjectId,
  openPlanEvent,
}: {
  state: GameState
  page: Page
  approve: Approve
  busy: boolean
  selectedProjectId?: string
  openPlanEvent?: (eventId: string) => void
}) {
  const projectList = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!selectedProjectId || page !== 'projects') return
    const record = projectList.current?.querySelector<HTMLDetailsElement>(
      '[data-project-id="' + CSS.escape(selectedProjectId) + '"]',
    )
    if (record) {
      record.open = true
      const heading = record.querySelector('summary')
      heading?.focus({ preventScroll: true })
      heading?.scrollIntoView({ block: 'nearest' })
    }
  }, [page, selectedProjectId])
  const [query, setQuery] = useState(''),
    [limit, setLimit] = useState(40)
  const money = new Intl.NumberFormat('ko-KR', {
    style: 'currency',
    currency: state.scenario.currency,
    maximumFractionDigits: 0,
  })
  const monetaryMetrics = [
    'MRR', 'ARR', 'CAC', 'LTV', '인프라 비용', '사육·재배비', '원재료비', '객단가', '물류비',
    '연구비 집행액', '기간 수수료 수입', '인당 매출',
  ]
  const labels: Record<string, string> = {
    active: '진행 중',
    completed: '완료',
    failed: '실패',
    delayed: '지연',
    defaulted: '채무불이행',
    acquired: '인수됨',
    leave: '휴직',
    departed: '퇴사',
  }
  const personLabels = { active: '재직', leave: '휴직', departed: '퇴사' }
  if (page === 'people') {
    const staff = state.employees.filter((e) =>
      [e.name, e.role, e.expertise, personLabels[e.status]].some((field) =>
        field.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
      ),
    )
    return (
      <div className="stack operations-workspace">
        <ActionForm
          summary={`재직 ${state.employees.filter((e) => e.status === 'active').length}명 · 휴직 ${state.employees.filter((e) => e.status === 'leave').length}명`}
          state={state}
          kinds={['hire', 'delegate']}
          approve={approve}
          busy={busy}
        />
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h3>
                직원 명부 <b className="count">{staff.length}</b>
              </h3>
            </div>
            <label className="search">
              <Search size={15} />
              <input
                placeholder="직원·직책 검색"
                aria-label="직원 검색"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setLimit(40)
                }}
              />
            </label>
          </div>
          {staff.slice(0, limit).map((e) => (
            <details className="record" key={e.id}>
              <summary>
                <span className="avatar">{e.name.slice(-2)}</span>
                <span>
                  <b>{e.name}</b>
                  <small>
                    {e.role}{e.expertise && e.expertise !== e.role && ' · ' + e.expertise}
                  </small>
                </span>
                <span className="chip subtle push">{personLabels[e.status]}</span>
                <ChevronDown size={15} />
              </summary>
              <dl className="property-grid">
                {Object.entries({
                  입사일: e.hired,
                  연봉: money.format(e.annualSalary),
                  나이: e.age + '세',
                  학력: e.education,
                  경력: e.experience,
                  성격: e.personality,
                  '개인 목표': e.goal,
                  역량: Math.round(e.skill),
                  만족도: Math.round(e.satisfaction),
                  '조직 신뢰': Math.round(e.trust),
                  성과: Math.round(e.performance),
                  스톡옵션: e.stockOptions + '%',
                  관리자:
                    state.employees.find((p) => p.id === e.managerId)?.name || state.scenario.founder,
                  대인관계:
                    e.relationships
                      .map((id) => state.employees.find((p) => p.id === id)?.name || id)
                      .join(', ') || '—',
                }).map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
              <EntityHistory id={e.id} state={state} />
            </details>
          ))}
          {!staff.length && <p className="inline-empty">
            {query.trim() ? '조건에 맞는 직원이 없습니다.' : '아직 채용한 직원이 없습니다.'}
          </p>}
          {staff.length > limit && (
            <button className="secondary" onClick={() => setLimit(limit + 40)}>
              더 보기
            </button>
          )}
        </section>
      </div>
    )
  }
  if (page === 'market')
    return (
      <div className="stack operations-workspace">
        <ActionForm
          summary={`영업 중인 경쟁사 ${state.competitors.filter((c) => c.status === 'active').length}곳 · 시장 성장률 ${state.economy.marketGrowth.toFixed(1)}%`}
          state={state}
          kinds={['acquisition']}
          approve={approve}
          busy={busy}
        />
        <section className="panel">
          <h3>경제 및 시장 지표</h3>
          <p className="muted">
            {state.date} 기준 · {state.turn === 0
              ? '시나리오 시작값입니다. 공표 자료는 문서 보관함에서 확인할 수 있습니다.'
              : '게임 내 경제를 시뮬레이션한 값입니다.'}
          </p>
          <dl className="property-grid">
            {Object.entries({
              경제성장률: state.economy.growth.toFixed(2) + '%',
              물가상승률: state.economy.inflation.toFixed(2) + '%',
              기준금리: state.economy.interest.toFixed(2) + '%',
              실업률: state.economy.unemployment.toFixed(2) + '%',
              임금상승률: state.economy.wageGrowth.toFixed(2) + '%',
              '1 USD당 환율':
                state.economy.exchangeRate.toLocaleString('ko-KR', { maximumFractionDigits: 4 }) +
                ' ' + state.scenario.currency,
              소비심리: state.economy.confidence.toFixed(1),
              '에너지 지수': state.economy.energy.toFixed(1),
              '원자재 지수': state.economy.materials.toFixed(1),
              '시장 규모': money.format(state.economy.marketSize),
              '수요 지수': state.economy.demand.toFixed(2),
              '공급 지수': state.economy.supply.toFixed(2),
            }).map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="panel">
          <h3>경쟁사</h3>
          {state.competitors.map((c) => (
            <details className="record" key={c.id}>
              <summary>
                <span className="icon-tile blue">
                  <BriefcaseBusiness size={18} />
                </span>
                <span>
                  <b>{c.name}</b>
                  <small>
                    {c.business} · {c.strategy}
                  </small>
                </span>
                <b className="push">{c.share.toFixed(1)}%</b>
                <ChevronDown size={15} />
              </summary>
              <p>
                {c.personality} · {c.status === 'active' ? '영업 중' : labels[c.status]} · 현금{' '}
                {money.format(c.cash)} · 가격 지수 {c.priceIndex.toFixed(2)} · 기술력{' '}
                {Math.round(c.technology)} · 브랜드 {Math.round(c.brand)} · 자금조달 역량{' '}
                {Math.round(c.financing)}
              </p>
              <EntityHistory id={c.id} state={state} />
            </details>
          ))}
        </section>
      </div>
    )
  const plans = state.scenario.operatingPlans?.filter((entry) =>
    page === 'divisions' || (page === 'assets' && (entry.kind === 'facility' || entry.kind === 'completion')),
  )
  const hasBudget = plans?.some((plan) => plan.budget !== undefined || plan.paid !== undefined)
  const planRegister = !!plans?.length && (
    <section className="panel">
      <h3>{page === 'assets' ? '시설 계획과 확인 현황' : '운영 일정과 실제 확인'}</h3>
      <DataTable mobileRecords headers={['계획', '필지', '검토 시기', '예정 수량', ...(hasBudget ? ['공사비'] : []), '확인 결과']}
        rows={plans.map((plan) => {
          const review = state.operatingReviews?.[plan.id]
          const event = state.events.find((item) => item.operatingPlanId === plan.id && !item.resolved)
          const result = review?.status === 'confirmed'
            ? review.date + ' 확인' + (review.quantity === undefined ? '' : ' · ' + review.quantity.toLocaleString('ko-KR') + (plan.unit ?? ''))
            : event && openPlanEvent
              ? <button className="text-link" aria-label={plan.title + ' 안건 열기'} onClick={() => openPlanEvent(event.id)}>확인 안건 열기</button>
              : event ? '확인 대기' : review?.status === 'deferred' ? '검토 연기' : '예정'
          return [plan.title, plan.parcel ?? '미지정', review?.nextMonth ?? plan.period ?? '개시 시 확인',
            plan.quantity === undefined ? '—' : plan.quantity.toLocaleString('ko-KR') + (plan.unit ?? ''),
            ...(hasBudget ? [[plan.budget === undefined ? '' : '총예산 ' + money.format(plan.budget),
              plan.paid === undefined ? '' : '기지급 ' + money.format(plan.paid)].filter(Boolean).join(' · ') || '—'] : []), result]
        })} />
    </section>
  )
  if (page === 'divisions')
    return (
      <div className="stack operations-workspace">
        <ActionForm
          summary={`사업부 ${state.divisions.length}곳 · 가동 인원 ${state.divisions.reduce((sum, d) => sum + d.headcount, 0)}명`}
          state={state}
          kinds={['expansion']}
          approve={approve}
          busy={busy}
        />
        {planRegister}
        <IndustryRegistry state={state} />
        {state.divisions.map((d) => (
          <section className="panel" key={d.id}>
            <h3>
              <Layers size={18} />
              {d.name}
            </h3>
            <p className="muted">
              {d.industry} · 가동 인원 {d.headcount}명 · 점유율 {d.share.toFixed(2)}%
            </p>
            <dl className="property-grid">
              {Object.entries({
                매출: money.format(d.revenue),
                직접원가: money.format(d.directCost),
                인건비: money.format(d.payroll),
                공통비: money.format(d.overhead),
                영업이익: money.format(d.profit),
                생산능력: Math.round(d.capacity).toLocaleString(),
                ...Object.fromEntries(
                  Object.entries(d.metrics).map(([k, v]) => [
                    k,
                    monetaryMetrics.includes(k) ? money.format(v) : Number(v.toFixed(2)).toLocaleString('ko-KR'),
                  ]),
                ),
              }).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            {Object.keys(d.industrySettings || {}).length > 0 && (
              <details className="record">
                <summary>
                  사업부 운영 가정
                  <ChevronDown size={15} />
                </summary>
                <dl className="property-grid">
                  {Object.entries(d.industrySettings || {}).map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            )}
            <EntityHistory state={state} id={d.id} />
          </section>
        ))}
      </div>
    )
  if (page === 'assets')
    return (
      <div className="stack operations-workspace">
        <ActionForm
          summary={`총자산 ${money.format(state.metrics.assets)} · 재고 ${money.format(state.metrics.inventory)}`}
          state={state}
          kinds={['asset', 'investment']}
          approve={approve}
          busy={busy}
        />
        {planRegister}
        <section className="panel">
          <h3>시설 및 자산 장부</h3>
          <DataTable
            numericColumns={[1]}
            headers={['자산 분류', '장부금액']}
            rows={(
              [
                'land',
                'buildings',
                'equipment',
                'depreciation',
                'intangibles',
                'inventory',
                'financialAssets',
                'cash',
                'restrictedCash',
                'receivables',
              ] as const
            ).map((k) => [accountLabels[k], money.format(state.accounts[k])])}
          />
        </section>
      </div>
    )
  if (page === 'contracts')
    return (
      <div className="stack operations-workspace">
        <ActionForm
          state={state}
          summary={`유효 계약 ${state.contracts.filter((c) => c.status === 'active').length}건 · 전체 ${state.contracts.length}건`}
          kinds={['contract', 'contractChange', 'loan']}
          approve={approve}
          busy={busy}
        />
        <section className="panel">
          <h3>계약 원부</h3>
          {state.contracts.map((c) => (
            <details className="record" key={c.id}>
              <summary>
                <span>
                  <b>{c.name}</b>
                  <small>
                    {c.counterparty} · <time>{c.start}</time> — <time>{c.end}</time>
                  </small>
                </span>
                <span className="chip subtle push">{labels[c.status]}</span>
                <ChevronDown size={15} />
              </summary>
              <p>
                계약금액 {money.format(c.amount)} · 잔액 {money.format(c.remaining)} · 기간{' '}
                {Number(c.months.toFixed(2))}개월
                {c.kind === 'loan' && ' · 이자율 ' + c.rate.toFixed(2) + '%'}
              </p>
              <EntityHistory id={c.id} state={state} />
            </details>
          ))}
          {!state.contracts.length && (
            <div className="empty">
              <FileClock size={25} />
              <p>체결한 계약이 없습니다.</p>
            </div>
          )}
        </section>
      </div>
    )
  const projects = state.projects
    .filter((p) => (page === 'research' ? p.kind === 'research' : true))
    .slice()
    .reverse()
  return (
    <div className="stack operations-workspace">
      <ActionForm
        summary={`진행 중 ${projects.filter((p) => p.status === 'active').length}건 · 지연 ${projects.filter((p) => p.status === 'delayed').length}건`}
        state={state}
        kinds={
          page === 'research' ? ['research'] : ['project', 'research', 'expansion', 'asset', 'hire']
        }
        approve={approve}
        busy={busy}
      />
      <section className="panel" ref={projectList}>
        <h3>
          {page === 'research' ? '연구 과제' : '프로젝트 포트폴리오'} <b className="count">{projects.length}</b>
        </h3>
        {projects.map((p) => (
          <details className="record project-record" key={p.id} data-project-id={p.id}>
            <summary>
              <span className="icon-tile violet">
                <Folders size={17} />
              </span>
              <span>
                <b>{p.name}</b>
                <small>
                  <time>{p.start}</time> — <time>{p.targetDate}</time>
                </small>
              </span>
              <span className="push">
                {p.progress >= 100 && p.reviewStatus === 'pending' && p.status !== 'completed' ? '검수 대기' : labels[p.status]} · {Math.round(p.progress)}%
                <progress max={100} value={p.progress} aria-label={p.name + ' 진행률'} />
              </span>
              <ChevronDown size={15} />
            </summary>
            <dl className="property-grid">
              {Object.entries({
                담당: state.employees.find((e) => e.id === p.ownerId)?.name || state.scenario.founder,
                예산: money.format(p.budget),
                '누적 집행': money.format(p.spent),
                위험도: Math.round(p.risk) + '%',
                선행조건:
                  state.projects.find((project) => project.id === p.prerequisiteId)?.name ??
                  p.requirement,
                '완료 기준': p.completion,
              }).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            {p.progress >= 100 && p.reviewStatus === 'pending' && p.status !== 'completed' && (
              <button
                className="primary"
                disabled={busy}
                onClick={() =>
                  approve([
                    {
                      intent: {
                        id: crypto.randomUUID(),
                        kind: 'project',
                        title: p.name.slice(0, 180 - ' 검수 승인'.length) + ' 검수 승인',
                        targetId: p.id,
                        value: 1,
                      },
                    },
                  ])
                }
              >
                <Check size={14} />
                완료 기준 충족 승인
              </button>
            )}
            <EntityHistory id={p.id} state={state} />
          </details>
        ))}
        {!projects.length && (
          <div className="empty">
            <Activity size={26} />
            <p>등록된 프로젝트가 없습니다.</p>
          </div>
        )}
      </section>
      {page === 'research' && (
        <section className="panel">
          <h3>보유 기술</h3>
          <p>{state.scenario.technologies.join(' · ') || '등록된 초기 보유 기술이 없습니다.'}</p>
        </section>
      )}
    </div>
  )
}
