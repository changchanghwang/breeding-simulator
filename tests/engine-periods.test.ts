import { expect, it } from 'vitest'
import { GameEngine, GameStateSchema, GeneralLedger, ScenarioSchema } from '../src/domain'
import { OperatingCycle } from '../src/domain/operations'
import { WorldClock, WorldRandom } from '../src/domain/world'

it('기준금리와 개시 대출 약정금리를 독립적으로 적용하고 이전 설정을 읽는다', () => {
  const scenario = ScenarioSchema.parse({
    companyName: '기간 금융',
    industry: '금융업',
    cash: 100000,
    debt: 12000,
    baseInterestRate: 2,
    interestRate: 8,
    repaymentMethod: 'bullet',
    repaymentMonths: 12,
  })
  const g = GameEngine.create(scenario, 5)
  expect(g.economy.interest).toBe(2)
  expect(g.contracts[0]).toMatchObject({ rate: 8, benchmarkAtSigning: 2 })
  g.turn = 1
  g.date = '2026-02-01'
  new OperatingCycle(g, new WorldRandom(g), 1).settleLoans()
  expect(g.accounts.interest).toBe(80)
  const legacy = GameEngine.create(
    ScenarioSchema.parse({ ...scenario, baseInterestRate: undefined }),
    5,
  )
  expect(legacy.economy.interest).toBe(8)
  expect(GameStateSchema.parse(JSON.parse(JSON.stringify(legacy))).economy.interest).toBe(8)
})

it('2월의 28번 일별 결산에서 월정 급여·임대료·관리비와 소액 납품을 누락하지 않는다', () => {
  let g = GameEngine.create(
    ScenarioSchema.parse({
      companyName: '소액 회계',
      industry: '서비스업',
      startDate: '2026-02-01',
      timeUnit: 'day',
      currency: 'USD',
      monthlyRevenue: 1000,
      cash: 100000,
      employees: 1,
      annualSalary: 120,
      rent: 12,
      fixedCosts: 14,
      equipment: 0,
      variableCostRate: 0,
    }),
    5,
  )
  g = GameEngine.decide(g, {
    id: 'petty',
    kind: 'contract',
    title: '월간 납품',
    amount: 14,
    duration: 1,
  })
  Array.from({ length: 14 }).forEach(() => {
    g = GameEngine.advance(g)
  })
  expect(g.contracts[0].remaining).toBe(7)
  g = GameStateSchema.parse(JSON.parse(JSON.stringify(g)))
  Array.from({ length: 14 }).forEach(() => {
    g = GameEngine.advance(g)
  })
  expect(g.date).toBe('2026-03-01')
  expect(g.accounts).toMatchObject({ payroll: 10, rent: 12, overhead: 14 })
  expect(g.contracts[0]).toMatchObject({ remaining: 0, status: 'completed' })
  expect(new GeneralLedger(g, g.turn, g.date).audit()).toEqual(g.metrics)
})

it('주중에 걸친 연간 매출은 경계 주에 겹친 일수만 합산하고 구버전 주간 결산은 재검증한다', () => {
  let g = GameEngine.create(
    ScenarioSchema.parse({
      companyName: '주간 결산',
      industry: '제조업',
      startDate: '2024-01-01',
      timeUnit: 'week',
    }),
    7,
  )
  Array.from({ length: 53 }).forEach(() => {
    g = GameEngine.advance(g)
  })
  const boundary = Date.parse(WorldClock.afterMonths(g.date, -12))
  const rows = g.reports.filter((r) => r.turn > 0 && Date.parse(r.date) > boundary)
  const expected = rows.reduce(
    (sum, r) =>
      sum +
      Math.round(
        (r.metrics.revenue * (Date.parse(r.date) - Math.max(boundary, Date.parse(r.startDate)))) /
          (Date.parse(r.date) - Date.parse(r.startDate)),
      ),
    0,
  )
  expect(g.metrics.annualRevenue).toBe(expected)
  const legacy = structuredClone(g)
  legacy.annualRevenueBasis = 'closed-periods'
  legacy.metrics.annualRevenue = rows.reduce((sum, r) => sum + r.metrics.revenue, 0)
  legacy.metrics.valuation = Math.round(
    Math.max(0, legacy.metrics.equity * 0.65 + legacy.metrics.annualRevenue * 0.65),
  )
  expect(() => new GeneralLedger(legacy, legacy.turn, legacy.date).audit()).not.toThrow()
})

it('결산일에 완성된 채용은 해당 분기의 급여·운영에 소급 반영하지 않는다', () => {
  let g = GameEngine.create(
    ScenarioSchema.parse({
      companyName: '입사 시점',
      industry: '연구개발',
      timeUnit: 'quarter',
      employees: 0,
      annualSalary: 0,
      cash: 300000000,
    }),
    31,
  )
  g = GameEngine.decide(g, {
    id: 'hire',
    kind: 'hire',
    title: '채용',
    duration: 1,
    amount: 1200000,
  })
  for (let n = 0; n < 8 && !g.employees.length; n++) g = GameEngine.advance(g)
  expect(g.employees[0].hired).toBe(g.date)
  expect(g.accounts.payroll).toBe(0)
  g = GameEngine.advance(g)
  expect(g.accounts.payroll).toBe(300000)
})

it('분기 마지막 날 첫 원금 연체는 경보를 발생시키며 연체가 3개월 지속된 뒤에 파산한다', () => {
  let g = GameEngine.create(
    ScenarioSchema.parse({
      companyName: '기한 경과',
      industry: '서비스업',
      cash: 1000,
      capital: 0,
      debt: 10000,
      interestRate: 0,
      repaymentMethod: 'bullet',
      repaymentMonths: 3,
      monthlyRevenue: 0,
      employees: 0,
      rent: 0,
      fixedCosts: 0,
      equipment: 30000,
      timeUnit: 'quarter',
    }),
    5,
  )
  g = GameEngine.advance(g)
  expect(g.contracts[0].end).toBe(g.date)
  expect(g.status).toBe('distressed')
  expect(g.distressMonths).toBeCloseTo(0)
  g = GameEngine.advance(g)
  expect(g.status).toBe('bankrupt')
})

it('예전 턴의 재무제표는 당시 자산·현금을 보여 주고 원장은 보관 보고서의 숫자도 대조한다', () => {
  const start = GameEngine.create({ companyName: '보고서 검증', industry: '유통업' }, 12)
  const feb = GameEngine.advance(start)
  const debt = GameEngine.decide(feb, {
    id: 'loan-2',
    kind: 'loan',
    title: '운전자금',
    amount: 1000000,
  })
  const march = GameEngine.advance(debt)
  expect(new GeneralLedger(march, march.turn, march.date).statements(1)).toEqual(feb.metrics)
  march.reports[1].metrics.cash += 1
  expect(() => new GeneralLedger(march, march.turn, march.date).audit()).toThrow('보고서')
})

it('등록된 부모의 성별을 대조하며 외부 부모 식별자는 보존한다', () => {
  const parent = {
    id: 'hen',
    name: '부모',
    breed: '관상조',
    sex: 'female' as const,
    health: 90,
    birthDate: '2018-01-01',
  }
  const chick = {
    id: 'young',
    name: '어린 새',
    breed: '관상조',
    sex: 'unknown' as const,
    health: 90,
    birthDate: '2021-01-01',
    sireId: 'hen',
  }
  const scenario = { companyName: '혈통 기록', industry: '브리딩', initialAnimals: [parent, chick] }
  expect(() => GameEngine.create(ScenarioSchema.parse(scenario), 12)).toThrow('성별')
  const accepted = GameEngine.create(
    ScenarioSchema.parse({
      ...scenario,
      initialAnimals: [parent, { ...chick, sireId: '외부 수컷', damId: 'hen' }],
    }),
    12,
  )
  expect(accepted.animals[1]).toMatchObject({ sireId: '외부 수컷', damId: 'hen' })
})

it('시나리오 한도 안의 긴 설립자·지역·복수 목표를 원본 보존하고 회사 설립과 후속 프로젝트를 결산한다', () => {
  const founder = '나'.repeat(800),
    cofounders = '공'.repeat(800),
    region = '가'.repeat(800)
  const goals = Array.from({ length: 30 }, (_, i) => String(i) + '목'.repeat(176))
  let g = GameEngine.create(
    ScenarioSchema.parse({
      companyName: '운영 기관',
      industry: '서비스업',
      founder,
      cofounders,
      region,
      goals,
      ownership: '창업자 60%',
      employees: 0,
    }),
    4,
  )
  expect(g.scenario).toMatchObject({ founder, cofounders, region, goals })
  expect(g.shareholders.map((owner) => owner.name)).toEqual([founder, cofounders])
  g = GameEngine.decide(g, { id: 'owner-1', kind: 'project', title: '대표 직접 운영' })
  expect(g.projects[0].ownerId).toBe('founder')
  expect(GameStateSchema.safeParse(g).success).toBe(true)
  expect(GameStateSchema.safeParse(GameEngine.advance(g)).success).toBe(true)
})

it('연봉을 생략한 직원 명부는 회사 통화의 설정값을 상속하고 직접 지정한 0원도 유지한다', () => {
  const g = GameEngine.create(
    ScenarioSchema.parse({
      companyName: '달러 연구소',
      industry: '연구개발',
      employees: 0,
      currency: 'USD',
      annualSalary: 48000,
      staff: [{ name: '연구원' }, { name: '창업자', annualSalary: 0 }],
    }),
    8,
  )
  expect(g.employees.map((p) => p.annualSalary)).toEqual([48000, 0])
  expect(GameEngine.advance(g).accounts.payroll).toBe(4000)
})

it('제조 기업에 추가한 사육 사업부의 승인된 개체당 사육비가 해당 사업부의 원장에만 집계된다', () => {
  let g = GameEngine.create(
    ScenarioSchema.parse({
      companyName: '시설 운영',
      industry: '제조업',
      cash: 300000000,
      monthlyRevenue: 10000000,
    }),
    41,
  )
  g = GameEngine.decide(g, {
    id: 'exp-aviary',
    kind: 'expansion',
    title: '조류 사업부',
    targetId: '앵무새 브리딩',
    amount: 1000000,
    duration: 1,
    industrySettings: { '개체 수': 2, '사육시설 수용 개체 수': 2, '개체당 사육비': 7100 },
  })
  for (let turn = 0; turn < 8 && g.divisions.length === 1; turn++) g = GameEngine.advance(g)
  expect(g.divisions).toHaveLength(2)
  g = GameEngine.advance(g)
  const care = g.ledger.filter(
    (l) => l.turn === g.turn && l.description === '개체별 사육 및 시설 유지비',
  )
  expect(care).toHaveLength(1)
  expect(care[0]).toMatchObject({ amount: 14200, reference: g.divisions[1].id })
  expect(g.divisions[1].overhead).toBeGreaterThanOrEqual(14200)
})

it.each([
  ['소프트웨어 및 SaaS', 'quarter'],
  ['제조업', 'week'],
  ['앵무새 브리딩', 'day'],
  ['유통 및 커머스', 'quarter'],
  ['금융 및 투자', 'week'],
  ['연구개발', 'day'],
  ['서비스업', 'quarter'],
] as const)(
  '%s에서 %s 단위 120회 원장·현금흐름·부채를 대조하고 중간 상태를 재개한다',
  (industry, timeUnit) => {
    let g = GameEngine.create(
      ScenarioSchema.parse({
        companyName: '단위 대조',
        industry,
        timeUnit,
        startDate: '2024-02-29',
        currency: 'USD',
        cash: 50000000,
        capital: 50000000,
        monthlyRevenue: 150000,
        annualSalary: 24001,
        employees: 5,
        fixedCosts: 300,
        rent: 99,
        grant: 1000,
        debt: 10000,
        baseInterestRate: 1.5,
        interestRate: 5.75,
        repaymentMonths: 18,
        equipment: 5000,
        uncertainty: 20,
      }),
      17,
    )
    Array.from({ length: 120 }).forEach((_, index) => {
      const cash = g.metrics.cash + g.metrics.restrictedCash
      if (index === 7)
        g = GameEngine.decide(g, {
          id: 'lease',
          kind: 'contract',
          title: '설비 리스',
          targetId: 'lease',
          amount: 2000,
          duration: 4,
        })
      if (index === 18)
        g = GameEngine.decide(g, {
          id: 'funds',
          kind: 'loan',
          title: '운영 한도',
          amount: 5000,
          duration: 6,
        })
      if (index === 60) {
        const restored = GameStateSchema.parse(JSON.parse(JSON.stringify(g)))
        expect(GameEngine.advance(restored)).toEqual(GameEngine.advance(g))
        g = restored
      }
      g = GameEngine.advance(g)
      const m = g.metrics
      expect(m.cash + m.restrictedCash - cash).toBe(
        m.operatingCashFlow + m.investingCashFlow + m.financingCashFlow,
      )
      expect(m.assets).toBe(m.liabilities + m.equity)
      expect(m.debt).toBe(
        g.contracts.filter((c) => c.kind === 'loan').reduce((sum, c) => sum + c.remaining, 0),
      )
      expect(g.divisions.reduce((sum, d) => sum + d.profit, 0)).toBe(m.operatingProfit)
      expect(m.cash).toBeGreaterThanOrEqual(0)
    })
    expect(new GeneralLedger(g, g.turn, g.date).audit()).toEqual(g.metrics)
    expect(g.reports).toHaveLength(121)
  },
)

it('수동 개체번호가 다음 사업부의 자동번호와 겹쳐도 확장을 완료하고 기록을 보존한다', () => {
  let g = GameEngine.create(
    ScenarioSchema.parse({
      companyName: '혈통 사업부',
      industry: '앵무새 브리딩',
      cash: 300000000,
      initialAnimals: [
        {
          id: 'animal-division-2-1',
          name: '기초 개체',
          breed: '기초',
          sex: 'female',
          birthDate: '2022-01-01',
          health: 90,
        },
      ],
    }),
    41,
  )
  g = GameEngine.decide(g, {
    id: 'aviary-2',
    kind: 'expansion',
    title: '새 사육시설',
    targetId: '앵무새 브리딩',
    amount: 1000000,
    duration: 1,
    industrySettings: { '개체 수': 2, '사육시설 수용 개체 수': 2 },
  })
  for (let n = 0; n < 8 && g.divisions.length < 2; n++) g = GameEngine.advance(g)
  expect(g.divisions).toHaveLength(2)
  expect(new Set(g.animals.map((a) => a.id)).size).toBe(g.animals.length)
  expect(g.animals.filter((a) => a.divisionId === 'division-2')).toHaveLength(2)
})
