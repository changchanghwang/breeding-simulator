import { expect, it } from 'vitest'
import { GameEngine, GameStateSchema, GeneralLedger, ScenarioSchema } from '../src/domain'
import { OperatingCycle } from '../src/domain/operations'
import { WorldRandom } from '../src/domain/world'

it('USD로 결산하면 첫날과 이후 결산 모두 1달러의 환율은 1이다', () => {
  const scenario = ScenarioSchema.parse({ companyName: '달러 시나리오', industry: '서비스', currency: 'USD' })
  const initial = GameEngine.create(scenario, 73)
  expect(initial.economy.exchangeRate).toBe(1)
  expect(GameEngine.advance(initial).economy.exchangeRate).toBe(1)
})

it('게임을 시작할 때 확정한 성장률을 그대로 적용하고 경기 상황을 소비심리에 반영한다', () => {
  const start = ScenarioSchema.parse({ companyName: '경기 관측', industry: '서비스', growthRate: 3.5 })
  const recession = GameEngine.create({ ...start, economicClimate: '경기 침체' }, 42)
  const recovery = GameEngine.create({ ...start, economicClimate: '회복' }, 42)
  expect(recession.economy.growth).toBe(3.5)
  expect(recovery.economy.growth).toBe(3.5)
  expect(recession.economy.confidence).toBeLessThan(recovery.economy.confidence)
})

it('윤년 직후 2월 말 결산에서 최근 12개월만 매출에 포함한다', () => {
  let state = GameEngine.create(
    ScenarioSchema.parse({ companyName: '연간 결산', industry: '서비스', startDate: '2024-01-31' }),
    21,
  )
  for (let turn = 0; turn < 13; turn++) state = GameEngine.advance(state)
  expect(state.date).toBe('2025-02-28')
  const rows = state.reports.filter((report) => report.turn > 0)
  expect(state.metrics.annualRevenue).toBe(
    rows.slice(-12).reduce((sum, r) => sum + r.metrics.revenue, 0),
  )
  const legacy = structuredClone(state)
  delete legacy.annualRevenueBasis
  legacy.metrics.annualRevenue = rows.reduce((sum, r) => sum + r.metrics.revenue, 0)
  legacy.metrics.valuation = Math.round(
    Math.max(0, legacy.metrics.equity * 0.65 + legacy.metrics.annualRevenue * 0.65),
  )
  expect(() => new GeneralLedger(legacy, legacy.turn, legacy.date).audit()).not.toThrow()
})

it('분기 결산에서도 각 월의 원금 잔액에만 이자를 부과하며 중간 만기 뒤에는 멈춘다', () => {
  const start = GameEngine.create(
    ScenarioSchema.parse({
      companyName: '원금 만기',
      industry: '제조업',
      cash: 1000000,
      debt: 30000,
      interestRate: 12,
      graceMonths: 0,
      repaymentMonths: 3,
      timeUnit: 'quarter',
    }),
    12,
  )
  start.turn = 1
  start.date = '2026-04-01'
  new OperatingCycle(start, new WorldRandom(start), 3).settleLoans()
  expect(start.accounts.interest).toBe(600)
  expect(start.accounts.debt).toBe(0)
  expect(start.contracts[0].remaining).toBe(0)
  const short = GameEngine.create(
    ScenarioSchema.parse({
      companyName: '한 달 만기',
      industry: '제조업',
      cash: 1000000,
      monthlyRevenue: 1000000,
      interestRate: 3,
      timeUnit: 'quarter',
    }),
    12,
  )
  short.economy.interest = 12
  const signed = GameEngine.decide(short, {
    id: 'loan',
    kind: 'loan',
    title: '단기 대출',
    amount: 30000,
    duration: 1,
  })
  signed.turn = 1
  signed.date = '2026-04-01'
  new OperatingCycle(signed, new WorldRandom(signed), 3).settleLoans()
  expect(signed.accounts.interest).toBe(Math.round((30000 * signed.contracts[0].rate) / 1200))
  expect(signed.contracts[0].elapsed).toBe(1)
})

it('채용 승인 인원과 1인당 연봉을 모집 예산·고용 인원에 반영하고 채용 예정 인원까지 확인한다', () => {
  let state = GameEngine.create(
    ScenarioSchema.parse({
      companyName: '채용 실험',
      industry: '제조업',
      employees: 2,
      cash: 300000000,
    }),
    31,
  )
  const before = state.employees.length
  const offer = {
    id: 'hire-three',
    kind: 'hire' as const,
    title: '세 명 채용',
    amount: 42000000,
    value: 3,
    duration: 1,
  }
  expect(() => GameEngine.decide(state, { ...offer, value: 1.5 })).toThrow('채용 인원')
  state = GameEngine.decide(state, offer)
  expect(state.projects[0].budget).toBe(9450000)
  expect(() => GameEngine.decide(state, { ...offer, id: 'too-many', value: 2996 })).toThrow(
    '채용 인원',
  )
  for (let turn = 0; turn < 8 && state.projects[0].status !== 'completed'; turn++)
    state = GameEngine.advance(state)
  expect(state.projects[0].status).toBe('completed')
  expect(state.employees.slice(before).map((employee) => employee.annualSalary)).toEqual([
    42000000, 42000000, 42000000,
  ])
})

it('수용량을 초과하는 확장안은 접수 시 안내하고, 과거 승인된 무효 계획도 다음 결산을 막지 않는다', () => {
  let state = GameEngine.create(
    ScenarioSchema.parse({ companyName: '시설 점검', industry: '소프트웨어', cash: 300000000 }),
    41,
  )
  const offer = {
    id: 'facility',
    kind: 'expansion' as const,
    title: '앵무새 집중 관리동',
    targetId: '앵무새 브리딩',
    amount: 1000000,
    duration: 1,
    industrySettings: { '개체 수': 10, '사육시설 수용 개체 수': 2 },
  }
  expect(() => GameEngine.decide(state, offer)).toThrow('수용')
  state = GameEngine.decide(state, {
    ...offer,
    industrySettings: { ...offer.industrySettings, '개체 수': 2 },
  })
  state.decisions[0].industrySettings = offer.industrySettings
  for (let turn = 0; turn < 5 && state.projects[0].status !== 'failed'; turn++)
    state = GameEngine.advance(state)
  expect(state.projects[0].status).toBe('failed')
  expect(state.facilities).toHaveLength(0)
  expect(state.divisions).toHaveLength(1)
  expect(GameStateSchema.safeParse(state).success).toBe(true)
})

it('확인 화면과 엔진이 같은 기본 예산·기간을 사용하고 기존 안건의 무변경 항목을 보존한다', () => {
  let state = GameEngine.create({ companyName: '연구 센터', industry: '연구개발' }, 3)
  const idea = { id: 'r1', kind: 'research' as const, title: '연구 착수' }
  const preview = GameEngine.prepareIntent(state, idea)
  expect(preview.amount).toBe(state.monthlyBase * 0.2)
  expect(preview.duration).toBe(3)
  state = GameEngine.decide(state, preview)
  expect(state.projects[0]).toMatchObject({ budget: preview.amount, duration: preview.duration })
  const edit = GameEngine.prepareIntent(state, {
    id: 'r1-edit',
    kind: 'project',
    title: '담당 변경',
    targetId: 'r1',
    ownerId: state.employees[1].id,
  })
  expect(edit.amount).toBeUndefined()
  expect(edit.duration).toBeUndefined()
  expect(GameEngine.decide(state, edit).projects[0].budget).toBe(preview.amount)
})

it('고객 계약 납품에도 직접원가가 발생하며, 기존 납품 약정을 중복 수주할 수 없다', () => {
  const scenario = ScenarioSchema.parse({
    companyName: '납품 원가',
    industry: '제조업',
    monthlyRevenue: 0,
    variableCostRate: 50,
    openingContracts: [
      {
        name: '전용 설비 공급',
        counterparty: '구매사',
        kind: 'customer',
        start: '2025-12-01',
        end: '2026-02-01',
        amount: 12000000,
        remaining: 12000000,
      },
    ],
  })
  const state = GameEngine.create(scenario, 42)
  const closing = GameEngine.advance(state)
  expect(closing.metrics.revenue).toBe(12000000)
  expect(closing.accounts.costOfSales).toBeGreaterThan(5000000)
  expect(closing.divisions[0].directCost).toBe(closing.accounts.costOfSales)
  expect(closing.ledger.some((l) => l.credit === 'inventory' && l.debit === 'costOfSales')).toBe(
    true,
  )
  const normal = GameEngine.create({ companyName: '공급 한도', industry: '제조업' }, 42)
  const first = GameEngine.decide(normal, {
    id: 'customer-a',
    kind: 'contract',
    title: '1차 계약',
    amount: Math.round(normal.capacity * 0.4),
    duration: 1,
  })
  expect(first.contracts.some((c) => c.id === 'customer-a')).toBe(true)
  expect(() =>
    GameEngine.decide(first, {
      id: 'customer-b',
      kind: 'contract',
      title: '2차 계약',
      amount: Math.ceil(normal.capacity * 1.7),
      duration: 1,
    }),
  ).toThrow('기존 약정')
})

it('영업 중 체결한 리스 만기 연장 후에는 잔여 기간의 원금만 재배분한다', () => {
  let state = GameEngine.create({ companyName: '리스 회계', industry: '유통업' }, 12)
  state = GameEngine.decide(state, {
    id: 'equipment',
    kind: 'contract',
    title: '점포 설비',
    targetId: 'lease',
    duration: 3,
    amount: 900000,
  })
  state = GameEngine.advance(state)
  expect(state.contracts[0].remaining).toBe(600000)
  state = GameEngine.decide(state, {
    id: 'new-terms',
    kind: 'contractChange',
    title: '만기 연장',
    targetId: 'equipment',
    duration: 2,
  })
  const march = GameEngine.advance(state)
  expect(march.contracts[0].remaining).toBe(600000 - Math.round((600000 * 28) / 120))
})

it('가짜 동일 계정 분개와 누락된 과거 보고서를 저장 전 원장 대조에서 검출한다', () => {
  const state = GameEngine.advance(
    GameEngine.create({ companyName: '감사 검증', industry: '금융업' }, 12),
  )
  state.ledger.push({
    ...state.ledger[0],
    id: 'bad-line',
    debit: 'cash',
    credit: 'cash',
    amount: 1,
  })
  expect(() => new GeneralLedger(state, state.turn, state.date).audit()).toThrow('분개')
  state.ledger.pop()
  state.reports.shift()
  expect(() => new GeneralLedger(state, state.turn, state.date).audit()).toThrow('보고서')
})
