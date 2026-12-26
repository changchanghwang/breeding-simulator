import { useLayoutEffect, useRef, useState, type SyntheticEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Building2,
  ChevronRight,
  Database,
  FileUp,
  Info,
  Layers3,
  LoaderCircle,
  Plus,
  SlidersHorizontal,
  Trash2,
  WandSparkles,
  Zap,
} from 'lucide-react'
import { ScenarioSchema, SourceSchema, StaffSchema, type Scenario } from '../domain/schema'
import { gameMaster, type IndustryQuestion } from '../ai'
import { KoreanAmount, type OpeningFinancialFacts } from '../ai/KoreanAmount'
import {
  fields,
  currencyNames,
  monetaryFields,
  goals,
  industries,
  recommendedFields,
  regionsByCountry,
  currencyByCountry,
  roles,
  ScenarioCatalog,
  steps,
  type ScenarioField,
} from './catalog'
import { ChoiceField } from './ChoiceField'
import { IndustrySettingField } from './IndustrySettingField'
import { CurrencyInput } from '../ui/CurrencyInput'
import { SupportScheduleEditor } from './SupportScheduleEditor'
import { StudioDialog } from './StudioDialog'
import { TaxRules } from './TaxRules'
import { OpeningContractEditor } from './OpeningContractEditor'
import { AnimalRoster } from './AnimalRoster'
import { WorldBankImport } from './WorldBankImport'
import { WorldBankSeries } from './world-bank'
import { EconomicBaseline } from './economic-baseline'
import { EconomicConditions } from './EconomicConditions'

const terms: Record<string, string> = {
  day: '일간',
  week: '주간',
  month: '월간',
  quarter: '분기',
  equalPrincipal: '원금균등',
  annuity: '원리금균등',
  bullet: '만기일시상환',
  undecided: '균등상환 · 세부 방식 선택',
  fixed: '고정금리',
  variable: '변동금리',
  afterGrace: '거치 종료 후 상환기간',
  includingGrace: '거치를 포함한 총기간',
}
const choices = [
  { value: 'quick', label: '빠른 시작', summary: '업종별 추천값 사용', icon: Zap },
  { value: 'detail', label: '상세 설정', summary: '9단계로 직접 설정', icon: SlidersHorizontal },
  { value: 'story', label: '자유 입력', summary: '나와 회사의 이야기로 시작', icon: WandSparkles },
] as const
type Mode = (typeof choices)[number]['value']
type Update = (key: keyof Scenario, value: unknown, importedIndustry?: string) => void
const loanKeys: (keyof Scenario)[] = ['loanName', 'loanRateType', 'interestRate', 'graceMonths', 'repaymentMonths', 'loanTermBasis', 'repaymentInterval', 'repaymentMethod']
const operatorBalances = [
  { key: 'capital', label: '사업자 자본금' },
  { key: 'cash', label: '사업자 가용현금' },
  { key: 'debt', label: '사업자 대출 잔액' },
  { key: 'land', label: '장부에 반영할 토지 금액' },
] as const

function EditableField({
  field,
  draft,
  onUpdate,
  readOnly = false,
}: {
  readOnly?: boolean
  field: ScenarioField
  draft: Scenario
  onUpdate: Update
}) {
  const { key, label, lines } = field
  const domesticDollar = key === 'exchangeRate' && draft.currency === 'USD'
  const unit =
    key === 'exchangeRate'
      ? '1 USD당 ' + draft.currency
      : monetaryFields.has(key)
        ? draft.currency
        : field.unit
  const value = key === 'loanRateType' ? draft.loanRateType ?? 'variable'
    : key === 'loanTermBasis' ? draft.loanTermBasis ?? 'includingGrace'
    : domesticDollar
    ? 1
    : key === 'baseInterestRate'
      ? (draft.baseInterestRate ?? draft.interestRate)
      : draft[key]
  const options =
    key === 'region' && Object.hasOwn(regionsByCountry, draft.country)
      ? regionsByCountry[draft.country]
      : field.options
  const numeric = typeof value === 'number'
  if (options)
    return (
      <ChoiceField
        key={key === 'region' ? draft.country : key}
        label={label}
        value={String(value ?? '')}
        options={options}
        labels={key === 'currency' ? currencyNames : terms}
        custom={!['timeUnit', 'repaymentMethod', 'loanRateType', 'loanTermBasis'].includes(key)}
        required={['industry', 'currency', 'country', 'role'].includes(key)}
        wide={lines}
        maxLength={key === 'currency' ? 3 : key === 'businessModel' ? 800 : 180}
        uppercase={key === 'currency'}
        onChange={(entry) => onUpdate(key, entry)}
      />
    )
  return (
    <label className={'studio-field' + (lines ? ' wide' : '')}>
      <span>
        {label}
        {unit && <small>{unit}</small>}
      </span>
      {monetaryFields.has(key) ? (
        <CurrencyInput
          data-scenario-condition=""
          aria-label={label}
          max={field.max}
          readOnly={readOnly}
          currency={draft.currency}
          value={Number(value)}
          required
          onValueChange={(digits) => onUpdate(key, digits === '' ? NaN : Number(digits))}
        />
      ) : lines ? (
        <textarea
          rows={2}
          value={Array.isArray(value) ? value.join('\n') : String(value ?? '')}
          onChange={(event) =>
            onUpdate(key, Array.isArray(value) ? event.target.value.split('\n') : event.target.value)
          }
        />
      ) : (
        <input
          data-scenario-condition=""
          type={numeric ? 'number' : key === 'startDate' || key === 'foundedDate' ? 'date' : 'text'}
          step={numeric ? (field.step ?? 'any') : undefined}
          min={field.min}
          max={field.max}
          readOnly={domesticDollar}
          required={numeric || key === 'startDate' || key === 'companyName'}
          value={typeof value === 'number' && Number.isNaN(value) ? '' : String(value ?? '')}
          onChange={(event) =>
            onUpdate(
              key,
              numeric
                ? event.target.value === ''
                  ? NaN
                  : Number(event.target.value)
                : (key === 'foundedDate' || key === 'loanName') && !event.target.value
                  ? undefined
                  : event.target.value,
            )
          }
        />
      )}
    </label>
  )
}

function IndustryFields({
  draft,
  questions,
  onUpdate,
}: {
  draft: Scenario
  questions: IndustryQuestion[]
  onUpdate: Update
}) {
  const [custom, setCustom] = useState('')
  return (
    <div>
      <div className="studio-form">
        {Object.entries(draft.industrySettings).map(([label, value]) => (
          <IndustrySettingField
            key={draft.industry + '-' + label}
            label={label}
            value={value}
            currency={draft.currency}
            question={questions.find((item) => item.label === label)}
            onChange={(entry) =>
              onUpdate('industrySettings', { ...draft.industrySettings, [label]: entry })
            }
          />
        ))}
      </div>
      <div className="studio-inline">
        <input
          aria-label="추가할 산업 조건"
          placeholder="직접 정의할 조건"
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          maxLength={80}
        />
        <button
          type="button"
          className="studio-button"
          disabled={
            !custom.trim() ||
            Object.hasOwn(draft.industrySettings, custom.trim()) ||
            Object.keys(draft.industrySettings).length >= 64
          }
          onClick={() => {
            onUpdate('industrySettings', { ...draft.industrySettings, [custom.trim()]: '' })
            setCustom('')
          }}
        >
          <Plus size={15} />
          조건 추가
        </button>
      </div>
    </div>
  )
}

function ScenarioSources({
  draft,
  onUpdate,
  currencyPinned,
}: {
  draft: Scenario
  onUpdate: Update
  currencyPinned: boolean
}) {
  const [title, setTitle] = useState(''),
    [source, setSource] = useState(''),
    [date, setDate] = useState(draft.startDate),
    [confidence, setConfidence] = useState(75),
    [estimated, setEstimated] = useState(true),
    [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  return (
    <details className="studio-source">
      <summary>
        <Database size={16} />
        초기 데이터와 출처 <span>{draft.sources.length}건</span>
        <ChevronDown size={14} />
      </summary>
      <div>
        <p className="studio-muted">
          직접 확인한 통계의 자료명·출처·기준일을 기록할 수 있습니다. 출처가 없는 초기값과 게임 시작
          이후의 수치는 시뮬레이션 추정치입니다.
        </p>
        {draft.sources.map((item, index) => (
          <div className="studio-record" key={index}>
            <span>
              <strong>{item.title}</strong>
              <small>
                {EconomicBaseline.owns(item)
                  ? [item.dataset, item.status, item.publishedAt && '발표 ' + item.publishedAt]
                      .filter(Boolean)
                      .join(' · ')
                  : item.dataset?.startsWith('World Bank')
                    ? item.estimated
                      ? '세계은행 공표 추정치'
                      : '세계은행 공표값'
                    : item.estimated
                      ? '추정 자료'
                      : '사용자 확인 자료'}{' '}
                · {item.date} · {item.confidence}% · {item.source}
              </small>
            </span>
            <button
              className="studio-iconbtn"
              aria-label={item.title + ' 출처 삭제'}
              onClick={() =>
                onUpdate(
                  'sources',
                  draft.sources.filter((_, i) => i !== index),
                )
              }
            >
              <Trash2 size={15} />
            </button>
          </div>
        ))}
        <div className="studio-form">
          <label className="studio-field">
            <span>자료명</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="예: 소비자물가지수"
            />
          </label>
          <label className="studio-field">
            <span>출처 또는 URL</span>
            <input
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="발행 기관, 자료 위치"
            />
          </label>
          <label className="studio-field">
            <span>기준일</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="studio-field">
            <span>신뢰도 (%)</span>
            <input
              type="number"
              min="0"
              max="100"
              value={confidence}
              onChange={(e) => setConfidence(Number(e.target.value))}
            />
          </label>
        </div>
        <label className="studio-check">
          <input type="checkbox" checked={estimated} onChange={(e) => setEstimated(e.target.checked)} />{' '}
          추정 자료로 표시
        </label>
        <div className="studio-actions">
          <button
            type="button"
            className="studio-button"
            disabled={!title.trim() || !source.trim() || draft.sources.length >= 100}
            onClick={() => {
              const result = SourceSchema.safeParse({ title, source, date, confidence, estimated })
              if (!result.success) {
                setError('기준일과 신뢰도(0~100)를 확인해 주세요.')
                return
              }
              onUpdate('sources', [...draft.sources, result.data])
              setTitle('')
              setSource('')
              setError('')
            }}
          >
            <Plus size={14} />
            출처 추가
          </button>
          <button type="button" className="studio-button" onClick={() => fileRef.current?.click()}>
            <FileUp size={14} />
            초기 데이터 JSON 가져오기
          </button>
          <input
            ref={fileRef}
            hidden
            type="file"
            accept="application/json,.json"
            onChange={async (e) => {
              const file = e.currentTarget.files?.[0]
              e.currentTarget.value = ''
              if (!file) return
              try {
                if (file.size > 1024 * 1024) throw Error()
                const raw = JSON.parse(await file.text())
                if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !raw.sources?.length)
                  throw Error()
                const impliedCurrency =
                  !currencyPinned &&
                  typeof raw.country === 'string' &&
                  raw.country !== draft.country &&
                  Object.hasOwn(currencyByCountry, raw.country)
                    ? currencyByCountry[raw.country]
                    : draft.currency
                const checked = ScenarioSchema.strict().parse({
                  ...draft,
                  currency: impliedCurrency,
                  ...raw,
                })
                if (checked.sources.some((item) => !item.source.trim())) throw Error()
                const availableRegions = Object.hasOwn(regionsByCountry, checked.country)
                  ? regionsByCountry[checked.country]
                  : undefined
                if (
                  Object.hasOwn(raw, 'region') &&
                  availableRegions &&
                  Object.values(regionsByCountry).some((list) => list.includes(checked.region)) &&
                  !availableRegions.includes(checked.region)
                ) {
                  setError('지역과 국가의 조합을 확인해 주세요.')
                  return
                }
                if (
                  checked.currency === 'USD' &&
                  raw.exchangeRate !== undefined &&
                  raw.exchangeRate !== 1
                ) {
                  setError('USD 시나리오의 1 USD당 환율은 1입니다.')
                  return
                }
                const countryCode = WorldBankSeries.countryCode(checked.country)
                if (
                  checked.sources.some(
                    (item) =>
                      item.field &&
                      (checked[item.field] !== item.value ||
                        item.date > checked.startDate ||
                        (item.publishedAt && item.publishedAt > checked.startDate) ||
                        (item.countryCode && item.countryCode !== countryCode) ||
                        (item.currencyPair && item.currencyPair !== 'USD/' + checked.currency)),
                  )
                ) {
                  setError(
                    '지표의 값·대상 국가·통화쌍과 관측일·발표일이 시나리오 기준에 맞는지 확인해 주세요.',
                  )
                  return
                }
                const imported = checked.sources.map((item) => ({
                  ...item,
                  origin: undefined,
                  dataset: item.dataset ? '사용자 제공 · ' + item.dataset : undefined,
                }))
                const fieldsInFile = new Set(imported.map((item) => item.field).filter(Boolean))
                const retained = draft.sources.filter(
                  (item) => !item.field || !fieldsInFile.has(item.field),
                )
                if (retained.length + imported.length > 100) throw Error()
                Object.keys(raw)
                  .filter((key) => key !== 'sources')
                  .sort((left, right) => Number(right === 'country') - Number(left === 'country'))
                  .forEach((key) =>
                    onUpdate(key as keyof Scenario, checked[key as keyof Scenario], checked.industry),
                  )
                onUpdate('sources', imported, checked.industry)
                setError('초기 데이터와 출처를 반영했습니다.')
              } catch {
                setError(
                  '시나리오 필드와 sources 배열(자료명·출처·기준일·신뢰도·추정 여부)이 들어 있는 1MB 이하 JSON 파일을 선택해 주세요.',
                )
              }
            }}
          />
        </div>
        <details className="studio-example">
          <summary>
            JSON 형식 예시 <ChevronDown size={15} />
          </summary>
          <pre>
            {JSON.stringify(
              {
                inflation: 2.1,
                sources: [
                  {
                    title: '물가상승률 가정',
                    source: '사용자 작성 예시',
                    date: draft.startDate,
                    confidence: 60,
                    estimated: true,
                  },
                ],
              },
              null,
              2,
            )}
          </pre>
        </details>
        {error && (
          <p className="studio-note" role="status">
            {error}
          </p>
        )}
      </div>
    </details>
  )
}

function StaffRoster({ draft, onUpdate }: { draft: Scenario; onUpdate: Update }) {
  const [name, setName] = useState(''),
    [role, setRole] = useState('운영 담당'),
    [salary, setSalary] = useState<string>()
  const annualSalary =
    salary === undefined ? draft.annualSalary : salary.trim() === '' ? NaN : Number(salary)
  return (
    <div className="studio-block">
      <h4>초기 직원 지정</h4>
      <p className="studio-muted">직접 지정하지 않은 인원은 게임 시작 시 생성됩니다.</p>
      {draft.staff.map((person, index) => (
        <div key={index} className="studio-record">
          <span>
            <strong>{person.name}</strong>
            <small>
              {person.role} · {(person.annualSalary ?? draft.annualSalary).toLocaleString()}{' '}
              {draft.currency}
            </small>
          </span>
          <button
            className="studio-iconbtn"
            aria-label={person.name + ' 삭제'}
            onClick={() =>
              onUpdate(
                'staff',
                draft.staff.filter((_, i) => i !== index),
              )
            }
          >
            <Trash2 size={15} />
          </button>
        </div>
      ))}
      <div className="studio-inline staff">
        <label className="studio-field">
          <span>이름</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <ChoiceField
          label="직책"
          value={role}
          options={[
            '운영 담당',
            '개발자',
            '생산 담당',
            '재무 담당',
            '영업 담당',
            '연구원',
            '팀장',
            '임원',
          ]}
          onChange={setRole}
        />
        <label className="studio-field">
          <span>
            연봉 <small>{draft.currency}</small>
          </span>
          <CurrencyInput
            currency={draft.currency}
            aria-label="연봉"
            value={salary ?? draft.annualSalary}
            onValueChange={setSalary}
          />
        </label>
        <div className="studio-field-action">
          <button
            className="studio-button"
            disabled={
              !name.trim() ||
              !role.trim() ||
              !Number.isSafeInteger(annualSalary) ||
              annualSalary < 0 ||
              annualSalary > 1e15 ||
              draft.staff.length >= 3000
            }
            onClick={(event) => {
              const invalid = event.currentTarget
                .closest('.staff')
                ?.querySelector<HTMLInputElement>('input[data-currency-input]:invalid')
              if (invalid) {
                invalid.reportValidity()
                return
              }
              const person = StaffSchema.safeParse({ name, role, annualSalary })
              if (!person.success) return
              onUpdate('staff', [...draft.staff, person.data])
              if (draft.employees < draft.staff.length + 1) onUpdate('employees', draft.staff.length + 1)
              setName('')
              setSalary(undefined)
            }}
          >
            <Plus size={14} />
            직원 추가
          </button>
        </div>
      </div>
    </div>
  )
}

function ScenarioStep({
  index,
  draft,
  questions,
  update,
  showEconomy = true,
  scoped = false,
  financeShown = false,
  supportShown = false,
  currencyPinned,
}: {
  currencyPinned: boolean
  showEconomy?: boolean
  scoped?: boolean
  financeShown?: boolean
  supportShown?: boolean
  index: number
  draft: Scenario
  questions: IndustryQuestion[]
  update: Update
}) {
  const [customGoal, setCustomGoal] = useState('')
  return (
    <div className="studio-step-content">
      {!!fields[index].length && (
        <div className="studio-form">
          {fields[index]
            .filter(({ key }) => !(financeShown && loanKeys.includes(key)))
            .filter(
              ({ key }) =>
                !scoped ||
                ![
                  'founder',
                  'cofounders',
                  'ownership',
                  'legalForm',
                  'capital',
                  'cash',
                  'debt',
                  'land',
                ].includes(key),
            )
            .map((field) => (
              <EditableField key={field.key} field={field} draft={draft} onUpdate={update} />
            ))}
        </div>
      )}
      {index === 2 && (
        <>
          <p className="studio-muted">
            통화를 바꾸면 추천 금액을 다시 계산합니다. 직접 입력한 금액은 새 통화 단위로 유지됩니다.
          </p>
          {showEconomy && <EconomicConditions scenario={draft} onUpdate={update} />}
          <WorldBankImport key={draft.country + '-' + draft.startDate} draft={draft} onUpdate={update} />
          <ScenarioSources draft={draft} onUpdate={update} currencyPinned={currencyPinned} />
        </>
      )}
      {index === 4 && !supportShown && <SupportScheduleEditor draft={draft} onChange={(rows) => update('supportSchedules', rows)} />}
      {index === 4 && <TaxRules draft={draft} onChange={(rules) => update('taxRules', rules)} />}
      {index === 3 && <OpeningContractEditor scenario={draft} onUpdate={update} />}
      {index === 5 && (
        <>
          <StaffRoster draft={draft} onUpdate={update} />
          <label className="studio-check">
            <input
              type="checkbox"
              checked={draft.performanceReviews}
              onChange={(e) => update('performanceReviews', e.target.checked)}
            />
            정기 성과평가
          </label>
          <label className="studio-check">
            <input
              type="checkbox"
              checked={draft.peerFeedback}
              onChange={(e) => update('peerFeedback', e.target.checked)}
            />
            동료 피드백
          </label>
        </>
      )}
      {index === 6 && (
        <>
          <div className="studio-chips">
            {Array.from(new Set([...goals, ...draft.goals])).map((goal) => (
              <label
                key={goal}
                className={'studio-chip' + (draft.goals.includes(goal) ? ' chosen' : '')}
              >
                <input
                  type="checkbox"
                  checked={draft.goals.includes(goal)}
                  onChange={(e) =>
                    update(
                      'goals',
                      e.target.checked ? [...draft.goals, goal] : draft.goals.filter((g) => g !== goal),
                    )
                  }
                />
                {draft.goals.includes(goal) && <Check size={14} />} {goal}
              </label>
            ))}
          </div>
          <div className="studio-inline">
            <input
              aria-label="사용자 정의 경영 목표"
              placeholder="직접 설정할 목표"
              value={customGoal}
              maxLength={120}
              onChange={(e) => setCustomGoal(e.target.value)}
            />
            <button
              className="studio-button"
              disabled={!customGoal.trim() || draft.goals.includes(customGoal.trim())}
              onClick={() => {
                update('goals', [...draft.goals, customGoal.trim()])
                setCustomGoal('')
              }}
            >
              <Plus size={14} />
              목표 추가
            </button>
          </div>
        </>
      )}
      {index === 7 && (
        <label className="studio-check">
          <input
            type="checkbox"
            checked={draft.autoDifficulty}
            onChange={(e) => update('autoDifficulty', e.target.checked)}
          />
          성장 단계에 따라 경영 과제 복잡도 조절
        </label>
      )}
      {index === 8 && <IndustryFields draft={draft} questions={questions} onUpdate={update} />}
      {index === 8 &&
        (draft.initialAnimals.length > 0 ||
          /농업|축산|브리딩|농원|농장|앵무|사육|가축|aviary|farm|breeding/i.test(
            draft.industry + ' ' + draft.businessModel,
          )) && <AnimalRoster draft={draft} onUpdate={update} />}
    </div>
  )
}

export function ScenarioWizard({
  onCreate,
  onClose,
  currentBusiness,
  fromBackground = false,
}: {
  onCreate: (scenario: Scenario) => void | Promise<void>
  onClose: () => void
  currentBusiness?: Scenario
  fromBackground?: boolean
}) {
  const reused = fromBackground ? currentBusiness : undefined
  const [mode, setMode] = useState<Mode>(reused?.companyBackground ? 'story' : 'quick'),
    [phase, setPhase] = useState<'setup' | 'review'>('setup'),
    [step, setStep] = useState(0)
  const [draft, setDraft] = useState<Scenario>(() => {
      const initial = ScenarioCatalog.suggest(reused?.industry ?? industries[0], reused?.currency ?? 'KRW')
      const today = new Intl.DateTimeFormat('sv-SE', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date())
      return {
        ...initial,
        startDate: reused?.startDate ?? today,
        region: reused?.region ?? initial.region,
        country: reused?.country ?? initial.country,
        currency: reused?.currency ?? initial.currency,
        ...EconomicBaseline.at(reused?.country ?? initial.country, reused?.startDate ?? today, reused?.currency ?? initial.currency),
      }
    }),
    [story, setStory] = useState(reused?.companyBackground ?? ''),
    [questions, setQuestions] = useState<IndustryQuestion[]>([])
  const [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false)
  const touched = useRef(new Set<keyof Scenario>())
  const [financialFacts, setFinancialFacts] = useState<OpeningFinancialFacts>({})
  const [statedEmployees, setStatedEmployees] = useState<number>()
  const [ownerChoice, setOwnerChoice] = useState('')
  const [reviewSupport, setReviewSupport] = useState(false)
  const independent = phase === 'review' && draft.businessOperators !== undefined
  const beforeStory = useRef<Scenario | null>(null)
  const beforeStoryLocks = useRef(new Set<keyof Scenario>())
  const beforeOwnerSettings = useRef(new Map<string, Scenario['industrySettings']>())
  const importedBusiness = useRef<Scenario | undefined>(reused)
  const combinedDebt = independent && financialFacts.debtScope === 'combined' ? financialFacts.debt : undefined
  const [reuseDebt, setReuseDebt] = useState(false)
  const ownerTemplate = useRef<Scenario | null>(null)
  const ownerDrafts = useRef(
    new Map<
      string,
      {
        draft: Scenario
        touched: Set<keyof Scenario>
        settings: Map<string, Scenario['industrySettings']>
      }
    >(),
  )
  const editedSettings = useRef(new Map<string, Scenario['industrySettings']>())
  const screenHeading = useRef<HTMLHeadingElement>(null)
  const storyInput = useRef<HTMLTextAreaElement>(null)
  const screen = phase + '/' + mode + '/' + step
  const previousScreen = useRef(screen)
  useLayoutEffect(() => {
    if (screen === previousScreen.current) return
    previousScreen.current = screen
    screenHeading.current?.closest('.studio-scroll')?.scrollTo({ top: 0 })
    screenHeading.current?.focus({ preventScroll: true })
  }, [screen])
  const returnToSetup = () => {
    setPhase('setup')
    setError('')
    setNotice('')
    if (mode === 'story' && beforeStory.current) {
      const previous = beforeStory.current
      // Only manual edits carry into the next reading. Removed statements must lose their old values.
      const edits = independent
        ? {}
        : Object.fromEntries([...touched.current].map((key) => [key, draft[key]]))
      const world = Object.fromEntries(
        [
          'country',
          'region',
          'currency',
          'startDate',
          'growthRate',
          'inflation',
          'exchangeRate',
          'baseInterestRate',
          'sources',
        ].map((key) => [key, draft[key as keyof Scenario]]),
      )
      if (!touched.current.has('region')) world.region = previous.region
      setDraft({ ...previous, ...edits, ...world })
      if (independent) {
        touched.current = new Set(beforeStoryLocks.current)
        editedSettings.current = new Map(beforeOwnerSettings.current)
      }
      setOwnerChoice('')
      ownerDrafts.current.clear()
      ownerTemplate.current = null
    }
  }
  const chooseOwner = (name: string) => {
    if (!ownerTemplate.current) return
    if (ownerChoice)
      ownerDrafts.current.set(ownerChoice, {
        draft,
        touched: new Set(touched.current),
        settings: new Map(editedSettings.current),
      })
    const saved = ownerDrafts.current.get(name)
    const founder = name === '__custom__' ? '' : name
    touched.current = new Set(saved?.touched ?? beforeStoryLocks.current)
    editedSettings.current = new Map(saved?.settings ?? beforeOwnerSettings.current)
    const shared = ownerTemplate.current
    setDraft({
      ...(saved?.draft ?? shared),
      founder: name === '__custom__' ? saved?.draft.founder ?? founder : founder,
      operatorBalances: shared.operatorBalances,
      supportSchedules: shared.supportSchedules,
      operatingPlans: shared.operatingPlans,
      ...Object.fromEntries(loanKeys.map((key) => [key, shared[key]])),
      ...shared.operatorBalances?.[founder],
    })
    setOwnerChoice(name)
    setError('')
  }
  const update: Update = (key, value, importedIndustry) => {
    if (independent && ownerTemplate.current) {
      if (key === 'operatingPlans' || key === 'supportSchedules' || loanKeys.includes(key)) {
        ownerTemplate.current = { ...ownerTemplate.current, [key]: value }
      }
      if (ownerChoice && draft.founder && operatorBalances.some((field) => field.key === key)) {
        const balances = { ...ownerTemplate.current.operatorBalances }
        const amount = typeof value === 'number' && Number.isFinite(value) ? value : undefined
        balances[draft.founder] = { ...balances[draft.founder], [key]: amount }
        if (key === 'debt' && combinedDebt !== undefined && draft.businessOperators?.length === 2) {
          const other = draft.businessOperators.find((name) => name !== draft.founder)
          if (other) balances[other] = {
            ...balances[other],
            debt: amount !== undefined && amount <= combinedDebt ? combinedDebt - amount : undefined,
          }
        }
        ownerTemplate.current.operatorBalances = balances
      }
    }
    if (key === 'industrySettings') {
      const changed = Object.entries(value as Scenario['industrySettings']).filter(
        ([name, entry]) => importedIndustry !== undefined || entry !== draft.industrySettings[name],
      )
      editedSettings.current.set(importedIndustry ?? draft.industry, {
        ...editedSettings.current.get(importedIndustry ?? draft.industry),
        ...Object.fromEntries(changed),
      })
    }
    touched.current.add(key)
    setError('')
    const manual = new Set(touched.current)
    setDraft((previous) => {
      const next = { ...previous, [key]: value }
      if (key === 'exchangeRate' && next.currency === 'USD') next.exchangeRate = 1
      if (value === previous[key]) return previous
      if (key === 'country') {
        const regions = Object.hasOwn(regionsByCountry, next.country)
          ? regionsByCountry[next.country]
          : []
        if (!regions.includes(previous.region)) next.region = regions[0] ?? ''
        if (!manual.has('currency') && Object.hasOwn(currencyByCountry, next.country))
          next.currency = currencyByCountry[next.country]
      }
      const industryChanged = next.industry !== previous.industry || next.currency !== previous.currency
      if (
        industryChanged &&
        ScenarioSchema.shape.currency.safeParse(next.currency).success &&
        ScenarioSchema.shape.industry.safeParse(next.industry).success
      ) {
        const suggested = ScenarioCatalog.suggest(next.industry, next.currency, story)
        Object.assign(
          next,
          Object.fromEntries(
            recommendedFields
              .filter(
                (field) =>
                  field !== 'industrySettings' &&
                  !manual.has(field) &&
                  !(
                    phase === 'review' &&
                    mode === 'story' &&
                    (independent ||
                      field === 'employees' ||
                      (field === 'cash' && financialFacts.cash !== undefined) ||
                      (field === 'capital' && financialFacts.capital !== undefined))
                  ),
              )
              .map((field) => [field, suggested[field]]),
          ),
        )
        next.industrySettings = {
          ...suggested.industrySettings,
          ...editedSettings.current.get(next.industry),
        }
      }
      if (key === 'sources') {
        const country = WorldBankSeries.countryCode(next.country)
        if (importedIndustry !== undefined) {
          const imported = next.sources
          const kept = previous.sources.filter(
            (item) => !item.field || !imported.some((row) => row.field === item.field),
          )
          next.sources = [
            ...new Map([...kept, ...imported].map((item) => [JSON.stringify(item), item])).values(),
          ]
        }
        next.sources = next.sources.filter(
          (source) =>
            !source.field ||
            (source.value === next[source.field] &&
              source.date <= next.startDate &&
              (!source.countryCode || source.countryCode === country) &&
              (!source.currencyPair || source.currencyPair === 'USD/' + next.currency) &&
              (!source.publishedAt || source.publishedAt <= next.startDate)),
        )
      } else if (
        next.country !== previous.country ||
        next.startDate !== previous.startDate ||
        next.currency !== previous.currency
      ) {
        const catalog = ScenarioCatalog.suggest(
          next.industry || industries[0],
          /^[A-Z]{3}$/.test(next.currency) ? next.currency : 'KRW',
        )
        const observed = EconomicBaseline.at(next.country, next.startDate, next.currency)
        const economicFields = ['growthRate', 'inflation', 'exchangeRate', 'baseInterestRate'] as const
        const retained = previous.sources.filter(
          (source) => !source.field && !EconomicBaseline.owns(source),
        )
        next.sources = [...retained]
        economicFields.forEach((field) => {
          const prior = previous.sources.find((source) => source.field === field)
          if (field === 'exchangeRate' && next.currency === 'USD') {
            next.exchangeRate = 1
            return
          }
          if (
            next.startDate === previous.startDate &&
            next.country === previous.country &&
            field !== 'exchangeRate'
          ) {
            if (prior) next.sources.push(prior)
            return
          }
          if (
            manual.has(field) &&
            !prior &&
            !(field === 'exchangeRate' && next.currency !== previous.currency)
          )
            return
          const source = observed.sources.find((item) => item.field === field)
          if (source && next.sources.length < 100) {
            next[field] = observed[field]!
            next.sources.push(source)
          } else {
            next[field] = (source ? undefined : observed[field]) ?? catalog[field]!
          }
        })
      } else {
        next.sources = next.sources.filter((source) => source.field !== key)
      }
      return next
    })
  }
  const proceed = async () => {
    setError('')
    setNotice('')
    if (independent && (!ownerChoice || !draft.founder.trim())) {
      setError('이 세계에서 경영할 사업자의 대표자를 선택하거나 입력해 주세요.')
      return
    }
    const invalid = document.querySelector<HTMLInputElement>(
      'dialog[open] input:is([data-scenario-condition], [data-currency-input]):invalid',
    )
    if (invalid) {
      document.querySelectorAll<HTMLDetailsElement>('dialog[open] details').forEach((group) => {
        if (group.contains(invalid)) group.open = true
      })
      invalid.reportValidity()
      const label = invalid.getAttribute('aria-label')
      setError(
        independent && invalid.validity.valueMissing && label
          ? label + ' 항목에 이 사업자의 금액을 입력해 주세요. 해당 금액이 없으면 0을 입력하세요.'
          : '표시된 입력값의 범위와 단위를 확인해 주세요.',
      )
      return
    }
    if (phase === 'review' && draft.debt > 0 && draft.repaymentMethod === 'undecided') {
      setError('대출 상환 방식을 선택해 주세요. 원금균등과 원리금균등은 매월 상환액이 다릅니다.')
      const method = document.querySelector<HTMLSelectElement>('dialog .studio-field:has(option[value="undecided"]) select')
      method?.closest('details')?.setAttribute('open', '')
      method?.focus()
      return
    }
    const result = ScenarioSchema.safeParse({
      ...draft,
      ...(independent ? { operatorBalances: ownerTemplate.current?.operatorBalances } : {}),
      initialContracts: draft.initialContracts.filter(Boolean),
      technologies: draft.technologies.filter(Boolean),
    })
    if (!result.success) {
      const issue = result.error.issues[0],
        key = String(issue.path[0])
      setError(
        (fields.flat().find((f) => f.key === key)?.label ?? key) +
          ' 값을 확인해 주세요. ' +
          issue.message,
      )
      return
    }
    let valid = result.data
    if (phase === 'review' && valid.initialContracts.length) {
      setError(
        '기업의 초기 상태에서 이름만 등록된 기존 계약의 조건을 입력하거나 해당 계약을 제외해 주세요.',
      )
      return
    }
    if (
      valid.openingContracts.some((term) => term.start > valid.startDate || term.end <= valid.startDate)
    ) {
      setError(
        '시작일 현재 유효하지 않은 계약이 있습니다. 기업의 초기 상태에서 개시일과 만기일을 확인해 주세요.',
      )
      return
    }
    if (valid.staff.length > valid.employees) {
      setError('직원 수를 직접 지정한 직원 숫자 이상으로 입력해 주세요.')
      return
    }
    if (valid.foundedDate && valid.foundedDate > valid.startDate) {
      setError('설립일은 시뮬레이션 시작일과 같거나 이전이어야 합니다.')
      return
    }
    if (mode === 'story' && phase === 'setup' && !story.trim()) {
      setError('기업의 이름, 사업이나 대표자의 역할을 한 문장 이상 적어 주세요.')
      storyInput.current?.focus()
      return
    }
    setBusy(true)
    try {
      if (phase === 'review') {
        if (mode === 'story' && beforeStory.current?.currency !== valid.currency) {
          KoreanAmount.opening(story, valid.currency, valid.businessOperators)
        }
        await onCreate(
          independent
            ? {
                ...valid,
                businessOperators: [...new Set([...(valid.businessOperators ?? []), valid.founder])],
              }
            : valid,
        )
        return
      }
      if (mode !== 'detail') {
        if (mode === 'story') {
          beforeStory.current = valid
          beforeStoryLocks.current = new Set(touched.current)
          beforeOwnerSettings.current = new Map(editedSettings.current)
        }
        const proposal = await gameMaster.scenario(
          valid,
          mode === 'story' ? story : '',
          [...touched.current].filter((key) => key !== 'industrySettings'),
        )
        setFinancialFacts(proposal.financialFacts)
        setStatedEmployees(proposal.statedEmployees)
        valid = {
          ...proposal.value,
          industrySettings: {
            ...proposal.value.industrySettings,
            ...editedSettings.current.get(proposal.value.industry),
          },
        }
        if (proposal.notice) setNotice(proposal.notice)
      }
      if (mode !== 'detail' || step === 7) {
        const proposal = await gameMaster.questions(valid, story || valid.businessModel)
        setQuestions(proposal.value)
        const suggestions = Object.fromEntries(
          proposal.value
            .filter((question) => !Object.hasOwn(valid.industrySettings, question.label))
            .slice(0, Math.max(0, 64 - Object.keys(valid.industrySettings).length))
            .map((question) => [question.label, question.suggestion]),
        )
        valid = { ...valid, industrySettings: { ...suggestions, ...valid.industrySettings } }
        if (mode === 'story' && valid.businessOperators !== undefined) {
          // The description covers several separate owners. Opening balances belong to one business.
          valid = {
            ...valid,
            legalForm: '개인사업자',
            founder: '',
            cofounders: '',
            ownership: '대표 100%',
            capital: NaN,
            cash: NaN,
            debt: NaN,
            land: NaN,
            buildings: 0,
            equipment: 0,
            inventory: 0,
            financialAssets: 0,
            intangibles: 0,
            initialInvestment: 0,
            workingCapital: 0,
            grant: 0,
            customers: 0,
            monthlyRevenue: 0,
            employees: 0,
            staff: [],
            initialAnimals: [],
            openingContracts: [],
            initialContracts: [],
            industrySettings: Object.fromEntries(
              Object.entries(valid.industrySettings).map(([key, value]) => [
                key,
                /^(?:개체 수|가축 수)$/.test(key) ? 0 : value,
              ]),
            ),
          }
          const imported = importedBusiness.current
          setReuseDebt(false)
          if (imported?.operatorBalances && imported.companyBackground === story.trim() && imported.currency === valid.currency && imported.startDate === valid.startDate) {
            const previousBalances = imported.operatorBalances
            const nowCombined = valid.openingAmounts?.debtScope === 'combined'
            const owners = valid.businessOperators!
            const complete = owners.every((name) => previousBalances[name]?.debt !== undefined)
            const sum = owners.reduce((total, name) => total + (previousBalances[name]?.debt ?? 0), 0)
            const retainBalances = !nowCombined || (complete && sum === valid.openingAmounts?.debt)
            setReuseDebt(nowCombined && retainBalances)
            valid = {
              ...valid,
              operatorBalances: retainBalances ? previousBalances : Object.fromEntries(
                owners.map((name) => [name, { ...previousBalances[name], debt: undefined }]),
              ),
              supportSchedules: imported.supportSchedules?.flatMap((prior) => {
                if (prior.sourceAccount) return [prior]
                const parsedRows = valid.supportSchedules?.filter((row) =>
                  row.id === prior.id || row.id.startsWith(prior.id + '-'),
                )
                if (!parsedRows?.some((row) => row.sourceAccount)) return [prior]
                return parsedRows.map((row) => ({
                  ...prior,
                  id: row.id,
                  account: row.sourceAccount ?? prior.account,
                  sourceAccount: row.sourceAccount,
                  recipients: parsedRows.length === 1 ? prior.recipients
                    : row.recipients.filter((name) => prior.recipients.includes(name)),
                })).filter((row) => row.recipients.length > 0)
              }) ?? valid.supportSchedules,
              operatingPlans: valid.operatingPlans?.map((plan) =>
                imported.operatingPlans?.find((prior) => prior.id === plan.id) ?? plan,
              ) ?? imported.operatingPlans,
            }
            Object.assign(valid, Object.fromEntries(loanKeys.filter((key) => imported[key] !== undefined).map((key) => [key, imported[key]])))
          }
          ownerTemplate.current = valid
          ownerDrafts.current.clear()
          setOwnerChoice('')
        }
        setDraft(valid)
        if (proposal.notice) setNotice(proposal.notice)
      }
      if (mode === 'detail' && step < steps.length - 1) {
        setStep(step + 1)
        return
      }
      setReviewSupport(mode === 'story' && !!valid.supportSchedules?.length)
      setPhase('review')
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : '설정을 처리할 수 없습니다. 입력값을 확인하고 다시 시도해 주세요.',
      )
    } finally {
      setBusy(false)
    }
  }
  const onReviewJump = (event: SyntheticEvent<HTMLButtonElement | HTMLSelectElement>) => {
    const target = document.getElementById(event.currentTarget.value)
    if (target instanceof HTMLDetailsElement) target.open = true
    const heading = target instanceof HTMLDetailsElement ? target.querySelector('summary') : target
    heading?.focus({ preventScroll: true })
    heading?.scrollIntoView({ block: 'start' })
  }
  const reviewLinks = [
    ...(mode === 'story' ? [
      ['studio-evidence', '원문 금액'],
      ...(independent ? [['studio-owner', '사업자별 배분']] : []),
      ...(financialFacts.loan ? [['studio-loan', '대출 약정']] : []),
      ...(reviewSupport ? [['studio-support', '지원금 일정']] : []),
      ...(draft.operatingPlans?.length ? [['studio-plans', '시설과 운영']] : []),
    ] : []),
    ...(!independent || ownerChoice ? [
      ['studio-opening', '시작 조건'],
      ['studio-group-3', '기업과 자산'],
      ['studio-group-4', '재무 조건'],
      ...(mode !== 'story' ? [['studio-group-5', '인력과 조직']] : []),
      ['studio-group-8', '산업별 조건'],
    ] : []),
    ['studio-economy', '경제 지표'],
  ]
  const reviewOptions =
    phase === 'review'
      ? [
          draft.role,
          draft.businessModel,
          draft.country + ' · ' + draft.currency,
          draft.legalForm,
          Number.isFinite(draft.monthlyRevenue)
            ? '월매출 ' + draft.monthlyRevenue.toLocaleString('ko-KR') + ' ' + draft.currency
            : '',
          draft.managementStyle,
          draft.goals.join(' · '),
          terms[draft.timeUnit] + ' · ' + draft.difficulty,
          Object.keys(draft.industrySettings).length + '개 항목',
        ]
      : []
  return (
    <StudioDialog
      title={phase === 'review' ? '시나리오 검토' : '새 시뮬레이션'}
      icon={<Layers3 size={23} />}
      onClose={onClose}
      busy={busy}
      feedback={
        (error || notice) && (
          <div
            className={'studio-feedback' + (error ? ' error' : '')}
            role={error ? 'alert' : 'status'}
          >
            {error || notice}
          </div>
        )
      }
      footer={
        <>
          <button
            type="button"
            className="studio-button ghost"
            disabled={busy}
            onClick={() => {
              setError('')
              if (phase === 'review') returnToSetup()
              else if (mode === 'detail' && step > 0) setStep(step - 1)
              else onClose()
            }}
          >
            <ArrowLeft size={15} />
            {phase === 'review' || (mode === 'detail' && step > 0) ? '이전' : '취소'}
          </button>
          <span className="studio-footnote">
            {phase === 'review'
              ? independent && !ownerChoice
                ? '먼저 경영할 대표자를 선택해 주세요'
                : draft.debt > 0 && draft.repaymentMethod === 'undecided'
                  ? '대출 상환 방식 선택 필요'
                  : '새로운 세계로 저장됩니다'
              : mode === 'detail'
                ? step < steps.length - 1
                  ? '다음 · ' + steps[step + 1]
                  : '마지막 단계'
                : '다음 화면에서 모든 조건을 수정할 수 있습니다'}
          </span>
          <button
            type="button"
            className="studio-button primary"
            disabled={busy || (independent && !ownerChoice)}
            onClick={proceed}
          >
            {busy ? (
              <LoaderCircle className="studio-spin" size={16} />
            ) : phase === 'review' ? (
              <Check size={16} />
            ) : null}
            {busy
              ? '처리 중…'
              : phase === 'review'
                ? '시뮬레이션 시작'
                : mode === 'detail' && step < 8
                  ? '다음 단계'
                  : '시나리오 검토'}
            {!busy && phase !== 'review' && <ArrowRight size={16} />}
          </button>
        </>
      }
    >
      {phase === 'setup' ? (
        <>
          <div className="studio-modes" aria-label="시나리오 생성 방식">
            {choices.map(({ value, label, summary, icon: Icon }) => (
              <button
                type="button"
                key={value}
                className={mode === value ? 'active' : ''}
                aria-pressed={mode === value}
                disabled={busy}
                onClick={() => {
                  if (mode === value) return
                  setMode(value)
                  setStep(0)
                  setError('')
                }}
              >
                <Icon size={19} />
                <strong>{label}</strong>
                <small>{summary}</small>
              </button>
            ))}
          </div>
          {mode === 'story' ? (
            <section className="studio-section studio-setup">
              <div className="studio-entry">
                <div className="studio-actions story-actions">
                  <h3 ref={screenHeading} tabIndex={-1}>
                    나와 회사의 배경
                  </h3>
                  {!story && currentBusiness?.companyBackground && (
                    <button
                      type="button"
                      className="studio-button"
                      onClick={() => {
                        importedBusiness.current = currentBusiness
                        setStory(currentBusiness.companyBackground!)
                        touched.current.clear()
                        editedSettings.current.clear()
                        setDraft({
                          ...ScenarioCatalog.suggest(
                            currentBusiness.industry,
                            currentBusiness.currency,
                          ),
                          region: currentBusiness.region,
                          startDate: currentBusiness.startDate,
                          currency: currentBusiness.currency,
                          country: currentBusiness.country,
                          ...EconomicBaseline.at(
                            currentBusiness.country,
                            currentBusiness.startDate,
                            currentBusiness.currency,
                          ),
                        })
                      }}
                    >
                      {currentBusiness.companyName}의 기존 배경 가져오기
                    </button>
                  )}
                  <label className="studio-button ghost studio-file-button">
                    <FileUp size={15} /> 배경 텍스트 파일 불러오기
                    <input
                      type="file"
                      accept=".txt,text/plain"
                      onChange={async (e) => {
                        const file = e.target.files?.[0]
                        e.target.value = ''
                        if (!file) return
                        try {
                          if (file.size > 16000)
                            throw new Error('배경은 3,000자까지 불러올 수 있습니다.')
                          const text = (await file.text()).trim()
                          if (text.length > 3000 || !text || text.includes('\u0000'))
                            throw new Error(
                              '내용이 있는 3,000자 이하의 텍스트 파일을 선택해 주세요.',
                            )
                          importedBusiness.current = undefined
                          setStory(text)
                          setError('')
                        } catch (cause) {
                          setError(
                            cause instanceof Error
                              ? cause.message
                              : '배경 파일을 읽을 수 없습니다.',
                          )
                        }
                      }}
                    />
                  </label>
                </div>
                <p className="studio-muted">
                  기업명, 대표자, 사업 내용, 보유 자금과 대출 조건 등 알고 계신 내용만 적어 주세요.
                </p>
                <div className="studio-field">
                  <textarea
                    aria-label="나와 회사의 배경"
                    ref={storyInput}
                    rows={4}
                    maxLength={3000}
                    value={story}
                    onChange={(e) => {
                      setStory(e.target.value)
                      setError('')
                    }}
                    placeholder={
                      '예: 회사명은 “바다랩”, 대표자는 김바다입니다. 직원 5명과 기업용 소프트웨어를 만듭니다. 자본금은 2억원, 가용현금은 1억5천만원이고 목표는 장기적인 기업 성장입니다.'
                    }
                  />
                </div>
                <small className="studio-count">{story.length.toLocaleString()} / 3,000</small>
                <h4>지역과 시작일</h4>
                <p className="studio-note story-note">
                  <Info size={16} />
                  세계 경제는 선택한 국가·시작일의 공표 자료로 자동 설정합니다. 자료가 없는 지표는
                  게임 가정으로 표시합니다.
                </p>
                <div className="studio-form">
                  {fields[2]
                    .filter((field) =>
                      ['country', 'region', 'startDate', 'currency'].includes(field.key),
                    )
                    .map((field) => (
                      <EditableField
                        key={field.key}
                        field={field}
                        draft={draft}
                        onUpdate={update}
                      />
                    ))}
                </div>
              </div>
              <EconomicConditions scenario={draft} onUpdate={update} />
            </section>
          ) : mode === 'quick' ? (
            <section className="studio-section studio-setup">
              <div className="studio-entry">
                <h3 ref={screenHeading} tabIndex={-1}>
                  기업 기본 정보
                </h3>
                <p className="studio-muted">
                  산업을 선택하면 업종에 맞는 인력·자금·운영 조건을 제안합니다.
                </p>
                <div className="studio-form">
                  {(
                    [
                      { key: 'companyName', label: '기업명' },
                      { key: 'industry', label: '산업', options: industries },
                      { key: 'role', label: '플레이어의 역할', options: roles },
                      { key: 'cash', label: '가용현금', unit: draft.currency },
                      ...fields[2].filter(({ key }) =>
                        ['country', 'region', 'startDate', 'currency'].includes(key),
                      ),
                    ] as ScenarioField[]
                  ).map((field) => (
                    <EditableField key={field.key} field={field} draft={draft} onUpdate={update} />
                  ))}
                </div>
              </div>
              <EconomicConditions scenario={draft} onUpdate={update} />
            </section>
          ) : (
            <section className="studio-section studio-guided">
              <ol className="studio-progress" aria-label={'9단계 중 ' + (step + 1) + '단계'}>
                {steps.map((label, index) => (
                  <li key={label} aria-current={index === step ? 'step' : undefined}>
                    {index < step ? (
                      <button
                        type="button"
                        onClick={() => {
                          setError('')
                          setStep(index)
                        }}
                      >
                        <span>
                          <Check size={14} />
                        </span>
                        {label}
                      </button>
                    ) : (
                      <>
                        <span>{index + 1}</span>
                        {label}
                      </>
                    )}
                  </li>
                ))}
              </ol>
              <div className="studio-step-title">
                <span>
                  {step + 1} / {steps.length}단계
                </span>
                <h3 ref={screenHeading} tabIndex={-1}>
                  {steps[step]}
                </h3>
              </div>
              <ScenarioStep
                index={step}
                draft={draft}
                update={update}
                questions={questions}
                currencyPinned={touched.current.has('currency')}
              />
            </section>
          )}
        </>
      ) : (
        <section className="studio-section studio-review">
          <div className="studio-overview">
            <div className="studio-summary">
              <Building2 size={21} />
              <div>
                <h3 ref={screenHeading} tabIndex={-1}>
                  {draft.companyName}
                </h3>
                <p>
                  {draft.industry}
                  <br />
                  {draft.country}
                  {draft.region && ' · ' + draft.region}
                  <br />
                  {draft.startDate} 시작
                </p>
              </div>
            </div>
            <div className="studio-jumps" role="group" aria-label="검토 항목 바로가기">
              {reviewLinks.map(([id, label]) => (
                <button key={id} type="button" aria-controls={id} value={id} onClick={onReviewJump}>
                  {label}
                  <ChevronRight size={15} />
                </button>
              ))}
              <select aria-label="검토 항목 바로가기" value="" onChange={onReviewJump}>
                <option value="" disabled>검토 항목 바로가기</option>
                {reviewLinks.map(([id, label]) => (
                  <option key={id} value={id}>{label}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="studio-entry">
            {mode === 'story' && (
              <>
                <h4 id="studio-evidence" tabIndex={-1}>
                  입력한 배경에서 확인한 금액
                </h4>
                <dl className="studio-company-facts story-facts">
                  {(
                    [
                      ['자본금', financialFacts.capital],
                      ['이미 사용한 자본금', financialFacts.spent],
                      [
                        financialFacts.cashBasis === 'capitalLessSpent'
                          ? '자본금에서 지출을 뺀 잔액'
                          : '명시한 가용현금',
                        financialFacts.cashBasis === 'capitalOnly'
                          ? undefined
                          : financialFacts.cash,
                      ],
                      [
                        '지출 후 남은 자본금',
                        financialFacts.cashBasis === 'capitalLessSpent'
                          ? undefined
                          : financialFacts.remainingCapital,
                      ],
                      [
                        combinedDebt !== undefined ? '사업자 합산 대출 잔액' : '대출 잔액',
                        financialFacts.debt,
                      ],
                      ['토지 취득가', financialFacts.landPurchasePrice],
                      ['공사 예정 총액', financialFacts.constructionBudget],
                      ['지급한 공사비', financialFacts.constructionPaid],
                    ] as const
                  )
                    .filter(([label, value]) => value !== undefined || label === '대출 잔액')
                    .map(([label, value]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>
                          {value === undefined
                            ? independent
                              ? '전체 잔액 미기재'
                              : '미기재'
                            : value.toLocaleString('ko-KR') +
                              ' ' +
                              (beforeStory.current?.currency ?? draft.currency)}
                        </dd>
                      </div>
                    ))}
                </dl>
                {financialFacts.constructionBudget !== undefined && (
                  <p className="studio-muted">
                    공사 총액은 준공한 건물의 장부가나 대출 잔액으로 계상하지 않습니다.
                  </p>
                )}
                {independent && (
                  <section className="studio-scope" aria-label="독립 사업자 설정">
                    <h4 id="studio-owner" tabIndex={-1}>
                      이 세계에서 경영할 사업자
                    </h4>
                    <p className="studio-muted">
                      한 세계에서 한 사업자의 장부를 관리합니다. 다른 사업자는 같은 배경으로 새
                      세계를 만들어 운영하세요.
                    </p>
                    {!!draft.businessOperators?.length && (
                      <dl className="studio-company-facts">
                        {draft.businessOperators.map((name) => (
                          <div key={name}>
                            <dt>독립 사업자</dt>
                            <dd>
                              {name}
                              {draft.industrySettings[name + ' 소유 필지'] &&
                                ' · ' + draft.industrySettings[name + ' 소유 필지']}
                              {draft.operatorProfiles?.[name] && (
                                <small>{draft.operatorProfiles[name]}</small>
                              )}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    )}
                    <label className="studio-field">
                      <span>경영할 대표자</span>
                      <select
                        value={ownerChoice}
                        onChange={(event) => chooseOwner(event.target.value)}
                      >
                        <option value="">대표자 선택</option>
                        {draft.businessOperators?.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                        {(combinedDebt === undefined || !draft.businessOperators?.length) && (
                          <option value="__custom__">직접 입력</option>
                        )}
                      </select>
                    </label>
                    {ownerChoice === '__custom__' && (
                      <label className="studio-field">
                        <span>대표자 이름</span>
                        <input
                          value={draft.founder}
                          maxLength={180}
                          onChange={(event) => update('founder', event.target.value)}
                        />
                      </label>
                    )}
                    {ownerChoice && (
                      <>
                        <p className="studio-muted">
                          이 사업자에게 귀속되는 시작 금액을 입력해 주세요. 해당 금액이 없으면 0을
                          입력하세요. 개인 명의 토지는 사업 장부에 반영할 금액만 적어 주세요.
                        </p>
                        {draft.businessOperators?.includes(draft.founder) && (
                          <div className="studio-allocation">
                            <h4>원문 금액 배분</h4>
                            {financialFacts.capital !== undefined &&
                              (financialFacts.remainingCapital ?? financialFacts.cash) !==
                                undefined && (
                                <button
                                  type="button"
                                  className="studio-button ghost"
                                  onClick={() => {
                                    const template = ownerTemplate.current!
                                    const names = draft.businessOperators!
                                    const totals = {
                                      capital: financialFacts.capital!,
                                      cash: (financialFacts.cash ??
                                        financialFacts.remainingCapital)!,
                                    }
                                    const balances = { ...template.operatorBalances }
                                    names.forEach((name, i) => {
                                      balances[name] = {
                                        ...balances[name],
                                        ...Object.fromEntries(
                                          Object.entries(totals).map(([key, total]) => [
                                            key,
                                            Math.floor(total / names.length) +
                                              Number(i < total % names.length),
                                          ]),
                                        ),
                                      }
                                    })
                                    template.operatorBalances = balances
                                    setDraft((previous) => ({
                                      ...previous,
                                      operatorBalances: balances,
                                      ...balances[previous.founder],
                                    }))
                                    touched.current.add('capital')
                                    touched.current.add('cash')
                                    setError('')
                                  }}
                                >
                                  자본금과 남은 현금을 균등 배분
                                </button>
                              )}
                            <p className="studio-muted">
                              합산 금액이라면 배분 방식을 선택하거나 아래에 사업자의 실제 금액을
                              입력하세요.
                            </p>
                            <div className="studio-form">
                              {operatorBalances.map(({ key, label }) => {
                                const total = {
                                  capital: financialFacts.capital,
                                  cash: financialFacts.cash ?? financialFacts.remainingCapital,
                                  debt: financialFacts.debt,
                                  land: financialFacts.landPurchasePrice,
                                }[key]
                                if (total === undefined) return null
                                const names = draft.businessOperators!
                                const book = ownerTemplate.current?.operatorBalances
                                const equalShares = names.map(
                                  (_, i) =>
                                    Math.floor(total / names.length) +
                                    Number(i < total % names.length),
                                )
                                const sole = names.find((candidate) =>
                                  names.every(
                                    (person) =>
                                      book?.[person]?.[key] === (candidate === person ? total : 0),
                                  ),
                                )
                                const mode = names.every(
                                  (person, i) => book?.[person]?.[key] === equalShares[i],
                                )
                                  ? 'split'
                                  : sole
                                    ? 'owner:' + sole
                                    : names.every((person) => book?.[person]?.[key] === 0)
                                      ? 'off'
                                      : key === 'debt' &&
                                          names.every((person) => book?.[person]?.[key] === total)
                                        ? 'each'
                                        : ''
                                return (
                                  <label className="studio-field" key={key}>
                                    <span>{label} 배분</span>
                                    <small>
                                      원문 {total.toLocaleString('ko-KR')} {draft.currency}
                                    </small>
                                    <select
                                      value={mode}
                                      disabled={key === 'debt' && reuseDebt}
                                      onChange={(event) => {
                                        const choice = event.target.value
                                        if (!ownerTemplate.current) return
                                        const balances = {
                                          ...ownerTemplate.current.operatorBalances,
                                        }
                                        names.forEach((person, i) => {
                                          const value =
                                            choice === 'split'
                                              ? equalShares[i]
                                              : choice === 'each' || choice === 'owner:' + person
                                                ? total
                                                : choice
                                                  ? 0
                                                  : undefined
                                          balances[person] = { ...balances[person], [key]: value }
                                        })
                                        ownerTemplate.current.operatorBalances = balances
                                        setDraft((previous) => ({
                                          ...previous,
                                          operatorBalances: balances,
                                          [key]: balances[previous.founder]?.[key] ?? NaN,
                                        }))
                                        touched.current.add(key)
                                        setError('')
                                      }}
                                    >
                                      <option value="">사업자별 직접 입력</option>
                                      <option value="split">총액을 균등 배분</option>
                                      {names.map((person) => (
                                        <option key={person} value={'owner:' + person}>
                                          {person}에게 전액 귀속
                                        </option>
                                      ))}
                                      {key === 'debt' && combinedDebt === undefined && (
                                        <option value="each">
                                          각 사업자가 이 금액을 별도로 대출
                                        </option>
                                      )}
                                      {key === 'land' && (
                                        <option value="off">개인 소유로 유지</option>
                                      )}
                                    </select>
                                  </label>
                                )
                              })}
                            </div>
                          </div>
                        )}
                        <h4 className="studio-book-title">
                          {draft.founder || '선택한 사업자'}의 개시 장부
                        </h4>
                        <div className="studio-form">
                          {operatorBalances.map((field) => (
                            <EditableField
                              key={field.key}
                              field={
                                field.key === 'debt' && combinedDebt !== undefined
                                  ? { ...field, max: combinedDebt }
                                  : field
                              }
                              draft={draft}
                              onUpdate={update}
                              readOnly={field.key === 'debt' && reuseDebt}
                            />
                          ))}
                        </div>
                        {combinedDebt !== undefined && (
                          <section
                            className="studio-allocation"
                            aria-label="사업자별 대출 배분 내역"
                          >
                            <h4>사업자별 개시 대출 잔액</h4>
                            <p className="studio-muted">
                              {reuseDebt
                                ? '기존 세계에서 확정한 개시 배분을 이어받습니다.'
                                : draft.businessOperators?.length === 2
                                  ? '한 사업자의 잔액을 입력하면 합계에서 남은 금액을 다른 사업자에게 배분합니다.'
                                  : '각 사업자의 잔액을 입력해 합산 대출액과 일치시켜 주세요.'}
                            </p>
                            <dl className="studio-company-facts">
                              {draft.businessOperators?.map((name) => {
                                const share = ownerTemplate.current?.operatorBalances?.[name]?.debt
                                return (
                                  <div key={name}>
                                    <dt>{name}</dt>
                                    <dd>
                                      {share === undefined
                                        ? '배분 전'
                                        : share.toLocaleString('ko-KR') + ' ' + draft.currency}
                                    </dd>
                                  </div>
                                )
                              })}
                              <div>
                                <dt>약정 합계</dt>
                                <dd>
                                  {combinedDebt.toLocaleString('ko-KR')} {draft.currency}
                                </dd>
                              </div>
                            </dl>
                          </section>
                        )}
                      </>
                    )}
                  </section>
                )}
                {financialFacts.loan && (
                  <section className="studio-scope" data-loan-fields aria-label="대출 약정">
                    <h4 id="studio-loan" tabIndex={-1}>
                      대출 약정
                    </h4>
                    {draft.repaymentMethod === 'undecided' && draft.debt > 0 && (
                      <p className="studio-note loan-reminder">
                        <Info size={16} />
                        균등상환의 세부 방식을 선택해 주세요. 원금균등과 원리금균등은 월 상환액이
                        다릅니다.
                      </p>
                    )}
                    <p className="studio-muted">
                      계약 금리는 거치기간에도 적용됩니다. 첫 상환일은 시뮬레이션 시작일을 기준으로
                      계산합니다.
                    </p>
                    <div className="studio-form">
                      {fields[4]
                        .filter(({ key }) => loanKeys.includes(key))
                        .map((field) => (
                          <EditableField
                            key={field.key}
                            field={field}
                            draft={draft}
                            onUpdate={update}
                          />
                        ))}
                    </div>
                  </section>
                )}
                {reviewSupport && (
                  <SupportScheduleEditor
                    draft={draft}
                    onChange={(rows) => update('supportSchedules', rows)}
                  />
                )}
                {!!draft.operatingPlans?.length && (
                  <section className="studio-scope" aria-label="시설과 운영 일정">
                    <h4 id="studio-plans" tabIndex={-1}>
                      시설과 운영 일정
                    </h4>
                    {draft.operatingPlans.map((plan) => (
                      <div key={plan.id} className="studio-plan-item">
                        <strong>{plan.title}</strong>
                        <p>{plan.detail}</p>
                        {plan.period && <small>{plan.period}</small>}
                        {draft.businessOperators && (
                          <label className="studio-field">
                            <span>{plan.title} 담당 사업자</span>
                            <select
                              value={plan.owner ?? ''}
                              onChange={(event) =>
                                update(
                                  'operatingPlans',
                                  draft.operatingPlans!.map((row) =>
                                    row.id === plan.id
                                      ? { ...row, owner: event.target.value || undefined }
                                      : row,
                                  ),
                                )
                              }
                            >
                              <option value="">귀속 미정</option>
                              {draft.businessOperators.map((person) => (
                                <option key={person}>{person}</option>
                              ))}
                            </select>
                          </label>
                        )}
                      </div>
                    ))}
                  </section>
                )}
                {!draft.operatingPlans?.length &&
                  (draft.industrySettings['시설 완공 계획'] ||
                    draft.industrySettings['입식 계획']) && (
                    <div className="studio-plans">
                      <h4>예정된 일정</h4>
                      {['시설 완공 계획', '입식 계획']
                        .filter((key) => draft.industrySettings[key])
                        .map((key) => (
                          <p key={key}>
                            <strong>{key}</strong> {draft.industrySettings[key]}
                          </p>
                        ))}
                      <p className="studio-muted">
                        시작일의 완공 시설과 보유 개체에는 포함되지 않습니다. 이 일정은 계획으로
                        보관됩니다.
                      </p>
                    </div>
                  )}
              </>
            )}
            {(!independent || ownerChoice) && (
              <>
                <h4 id="studio-opening" tabIndex={-1}>
                  {independent
                    ? (draft.founder || '선택한 사업자') + '의 시작 조건'
                    : '게임에 적용할 시작 조건'}
                </h4>
                <dl className="studio-company-facts studio-opening">
                  <div>
                    <dt>가용현금</dt>
                    <dd>
                      {Number.isFinite(draft.cash)
                        ? draft.cash.toLocaleString('ko-KR') + ' ' + draft.currency
                        : '—'}
                    </dd>
                    {mode === 'story' && (
                      <small>
                        {!Number.isFinite(draft.cash)
                          ? '입력 대기'
                          : touched.current.has('cash')
                            ? '직접 입력'
                            : financialFacts.cashBasis === 'stated'
                              ? '원문 명시'
                              : financialFacts.cashBasis === 'capitalLessSpent'
                                ? '자본금에서 지출 차감'
                                : '게임 가정'}
                      </small>
                    )}
                  </div>
                  <div>
                    <dt>부채</dt>
                    <dd>
                      {Number.isFinite(draft.debt)
                        ? draft.debt.toLocaleString('ko-KR') + ' ' + draft.currency
                        : '—'}
                    </dd>
                    {mode === 'story' && (
                      <small>
                        {!Number.isFinite(draft.debt)
                          ? '입력 대기'
                          : touched.current.has('debt')
                            ? '직접 입력'
                            : financialFacts.debt !== undefined
                              ? '원문 명시'
                              : '게임 가정'}
                      </small>
                    )}
                  </div>
                  <div>
                    <dt>{mode === 'story' ? '직원 수 (대표 제외)' : '직원 수'}</dt>
                    <dd>
                      {Number.isFinite(draft.employees)
                        ? draft.employees.toLocaleString('ko-KR') + '명'
                        : '—'}
                    </dd>
                    {mode === 'story' && (
                      <small>
                        {touched.current.has('employees')
                          ? '직접 입력'
                          : statedEmployees !== undefined &&
                              draft.employees === statedEmployees &&
                              (!independent || statedEmployees === 0)
                            ? '원문 인원 기준'
                            : '게임 가정'}
                      </small>
                    )}
                  </div>
                </dl>
                <p className="studio-muted">
                  {mode === 'story'
                    ? '원문에서 확인되지 않은 초기값은 게임 가정입니다. 아래 항목을 펼쳐 실제 조건으로 수정할 수 있습니다.'
                    : '아래 항목을 펼쳐 수정하세요. 직접 바꾼 경제지표는 시뮬레이션 가정으로 표시됩니다.'}
                </p>
              </>
            )}
            {(!independent || ownerChoice) &&
              steps.map((label, index) => (
                <details
                  key={label}
                  id={'studio-group-' + index}
                  className="studio-group review-group"
                >
                  <summary>
                    {label}
                    <small>{reviewOptions[index]}</small>
                    <ChevronDown size={15} />
                  </summary>
                  <ScenarioStep
                    index={index}
                    draft={draft}
                    update={update}
                    questions={questions}
                    currencyPinned={touched.current.has('currency')}
                    showEconomy={false}
                    scoped={independent}
                    supportShown={reviewSupport}
                    financeShown={mode === 'story' && !!financialFacts.loan}
                  />
                </details>
              ))}
            {(mode === 'story' || draft.companyBackground) && (
              <div className="studio-background">
                <div>
                  <h4>나와 회사의 배경</h4>
                  {mode === 'story' && (
                    <button type="button" className="studio-button ghost" onClick={returnToSetup}>
                      배경 수정
                    </button>
                  )}
                </div>
                <textarea
                  readOnly
                  aria-label="나와 회사의 배경"
                  rows={3}
                  value={draft.companyBackground ?? ''}
                />
              </div>
            )}
            <div id="studio-economy" tabIndex={-1}>
              <EconomicConditions scenario={draft} onUpdate={update} />
            </div>
          </div>
        </section>
      )}
    </StudioDialog>
  )
}
