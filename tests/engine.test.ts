import { describe, expect, it } from 'vitest'
import {
  GameEngine,
  GameStateSchema,
  GeneralLedger,
  IntentSchema,
  ScenarioSchema,
  type GameState,
} from '../src/domain'

describe('장기 경영 시뮬레이션', () => {
  it.each([
    '소프트웨어 및 SaaS',
    '제조업',
    '농업 및 축산업',
    '금융 및 투자',
    '연구개발',
    '유통 및 커머스',
    '서비스업',
  ])('%s · 120턴의 월 결산과 불변 이력을 유지한다', (industry) => {
    const scenario = ScenarioSchema.parse({
      companyName: '장기 검증 기업',
      industry,
      startDate: '2024-01-31',
      cash: 500000000,
      equipment: 48000000,
      monthlyRevenue: 56000000,
      employees: 6,
      debt: 24000000,
      grant: 1500000,
      initialContracts: ['초기 납품 계약'],
      initialInvestment: 12000000,
    })
    let state = GameEngine.create(scenario, 321)
    state = GameEngine.decide(state, {
      id: 'persistent',
      kind: 'policy',
      title: '품질 개선',
      policy: 'quality',
      value: 60,
    })
    state = GameEngine.decide(state, {
      id: 'build',
      kind: 'asset',
      title: '시설 확장',
      amount: 3000000,
      duration: 3,
    })
    const hired = state.employees[0].hired,
      salary = state.employees[0].annualSalary
    const openingCash = state.metrics.cash + state.metrics.restrictedCash
    Array.from({ length: 120 }, (_, i) => {
      const prior = state.metrics
      state = GameEngine.advance(state, { requestId: `close-test-${i}` })
      expect(state.metrics.assets).toBe(state.metrics.liabilities + state.metrics.equity)
      expect(
        state.metrics.cash + state.metrics.restrictedCash - prior.cash - prior.restrictedCash,
      ).toBe(state.metrics.cashFlow)
      expect(state.metrics.cashFlow).toBe(
        state.metrics.operatingCashFlow +
          state.metrics.financingCashFlow +
          state.metrics.investingCashFlow,
      )
      expect(state.metrics.grossProfit - state.metrics.expenses).toBe(state.metrics.operatingProfit)
      expect(state.divisions.reduce((sum, d) => sum + d.profit, 0)).toBe(
        state.metrics.operatingProfit,
      )
      expect(state.accounts.inventory).toBeGreaterThanOrEqual(0)
      expect(state.metrics.cash).toBeGreaterThanOrEqual(0)
      expect(state.reports.at(-1)?.turn).toBe(i + 1)
    })
    expect(state.date).toBe('2034-01-31')
    expect(state.reports[1].date).toBe('2024-02-29')
    expect(state.reports).toHaveLength(121)
    expect(state.contracts.every((c) => c.status === 'completed')).toBe(true)
    expect(state.projects[0].status).toMatch(/completed|failed/)
    expect(state.policies[0].id).toBe('persistent')
    expect(state.employees[0]).toMatchObject({ hired, annualSalary: salary })
    expect(state.reports.reduce((sum, r) => sum + r.metrics.cashFlow, openingCash)).toBe(
      state.metrics.cash + state.metrics.restrictedCash,
    )
    expect(state.events.length).toBeGreaterThan(2)
    expect(state.metrics.annualRevenue).toBe(
      state.reports.slice(-12).reduce((sum, r) => sum + r.metrics.revenue, 0),
    )
    expect(GameStateSchema.safeParse(state).success).toBe(true)
    expect(new GeneralLedger(state, state.turn, state.date).audit()).toEqual(state.metrics)
  })

  it('일/주/월/분기 단위로 달력을 넘기고 12개월의 계약을 만기에 종료한다', () => {
    const results = [
      ['day', '2024-02-01', 366],
      ['week', '2024-02-07', 53],
      ['month', '2024-02-29', 12],
      ['quarter', '2024-04-30', 4],
    ] as const
    results.forEach(([timeUnit, next, turns]) => {
      let game = GameEngine.create(
        ScenarioSchema.parse({
          companyName: '달력',
          industry: '농업',
          cash: 900000000,
          startDate: '2024-01-31',
          timeUnit,
        }),
        8,
      )
      game = GameEngine.decide(game, {
        id: 'ag-1',
        kind: 'contract',
        title: '납품',
        amount: 1200000,
        duration: 12,
      })
      Array.from({ length: turns }).forEach((_, i) => {
        game = GameEngine.advance(game)
        if (i === 0) expect(game.date).toBe(next)
      })
      expect(game.contracts[0]).toMatchObject({ remaining: 0, status: 'completed' })
    })
  })

  it('검증된 AI 사건만 생성하고 중복 턴 및 안건의 반복 처리를 차단한다', () => {
    let g = GameEngine.create(
      ScenarioSchema.parse({ companyName: '제안 검증', industry: '연구개발', eventFrequency: 100 }),
      4,
    )
    const preview = structuredClone(g)
    const proposal = {
      title: '연구 공동개발 제안',
      description: '공동 검증 프로젝트에 참여 의향을 물었습니다.',
      category: 'research' as const,
      severity: 'warning' as const,
      duration: 2,
    }
    const options = {
      requestId: 'period-id-1',
      event: proposal,
      report: '검증에 필요한 자원을 검토했습니다.',
    }
    const next = GameEngine.advance(g, options)
    expect(GameEngine.advance(g, options)).toEqual(next)
    expect(g).toEqual(preview)
    expect(GameEngine.advance(next, options)).toBe(next)
    expect(next.reports.at(-1)?.summary).toBe(options.report)
    g = next
    Array.from({ length: 12 }).forEach((_, i) => {
      g = GameEngine.advance(g, { event: { ...proposal, title: proposal.title + i } })
    })
    expect(g.events.some((e) => e.origin === 'ai')).toBe(true)
    const invalid = GameEngine.advance(g, {
      event: { ...proposal, title: '변조된 제안', accounts: { cash: 0 } } as typeof proposal,
    })
    expect(invalid.events.some((e) => e.title === '변조된 제안')).toBe(false)
    const event = g.events[0],
      decision = event.options.find((o) => o.kind === 'hold')!
    const question = event.options.find((o) => o.kind === 'information')!
    const answer = GameEngine.resolve(g, event.id, question)
    expect(answer.events[0].resolved).toBe(false)
    expect(answer.events[0].response).toContain('시장 규모')
    expect(GameEngine.resolve(answer, event.id, question)).toBe(answer)
    expect(GameEngine.resolve(answer, event.id, decision).events[0].resolved).toBe(true)
    const resolved = GameEngine.resolve(g, event.id, decision)
    expect(GameEngine.resolve(resolved, event.id, decision)).toBe(resolved)
    expect(GameEngine.decide(resolved, decision)).toBe(resolved)
    expect(resolved.decisions).toHaveLength(1)
    expect(IntentSchema.safeParse({ ...decision, balances: { cash: 100 } }).success).toBe(false)
  })

  it('고용·투자·자산·주주 거래와 원금 상환을 발생주의 원장에 반영한다', () => {
    let g = GameEngine.create(
      ScenarioSchema.parse({
        companyName: '복식부기',
        industry: '제조업',
        cash: 600000000,
        capital: 300000000,
        grant: 5000000,
      }),
      16,
    )
    g = GameEngine.decide(g, {
      id: 'invest',
      kind: 'investment',
      title: '예금 편입',
      amount: 10000000,
    })
    const equityBefore = g.metrics.equity
    const afterLoan = GameEngine.decide(g, {
      id: 'loan',
      kind: 'loan',
      title: '대출',
      amount: 12000000,
      duration: 12,
    })
    expect(afterLoan.metrics.equity).toBe(equityBefore)
    expect(afterLoan.metrics.debt).toBe(12000000)
    g = GameEngine.decide(afterLoan, {
      id: 'equity',
      kind: 'equity',
      title: '신주 발행',
      amount: 24000000,
    })
    expect(g.founderShare).toBeLessThan(100)
    g = GameEngine.decide(g, {
      id: 'contract',
      kind: 'contract',
      title: '서비스 6개월 공급',
      amount: 6000000,
      duration: 6,
    })
    expect(g.accounts.deferredRevenue).toBe(-600000)
    g = GameEngine.decide(g, {
      id: 'staff-req',
      kind: 'hire',
      title: '생산 매니저 채용',
      amount: 42000000,
      duration: 2,
    })
    expect(g.employees).toHaveLength(5)
    g = GameEngine.advance(g)
    expect(g.metrics.financingCashFlow).toBe(35000000)
    expect(g.metrics.investingCashFlow).toBe(-10000000)
    expect(g.metrics.receivables).toBeGreaterThan(0)
    expect(g.metrics.interest).toBeGreaterThan(0)
    expect(g.metrics.debt).toBe(11000000)
    expect(g.accounts.grantLiability).toBeLessThanOrEqual(0)
    Array.from({ length: 13 }).forEach(() => {
      g = GameEngine.advance(g)
    })
    expect(g.contracts.find((c) => c.id === 'loan')).toMatchObject({
      remaining: 0,
      status: 'completed',
    })
    expect(g.accounts.debt).toBe(0)
    expect(g.projects[0].status).toBe('completed')
    expect(g.employees.some((p) => p.annualSalary === 42000000)).toBe(true)
    const rejected = GameEngine.decide(g, {
      id: 'outside',
      kind: 'loan',
      title: '과도한 차입',
      amount: 999999999999,
      duration: 2,
    })
    expect(rejected.decisions.at(-1)?.outcome).toContain('거절')
    expect(rejected.accounts.cash).toBe(g.accounts.cash)
  })

  it('구매력·생산능력 제약을 유지하고 안전성 투자의 비용과 지속 효과를 반영한다', () => {
    const base = GameEngine.create(
      ScenarioSchema.parse({
        companyName: '제약',
        industry: '제조업',
        monthlyRevenue: 90000000,
        industrySettings: { '월간 매출 한도': 12000000 },
      }),
      73,
    )
    const unchanged = GameEngine.advance(base)
    const discounted = GameEngine.advance(
      GameEngine.decide(base, { id: 'discount', kind: 'price', title: '할인', value: -20 }),
    )
    expect(discounted.metrics.revenue).toBeLessThan(unchanged.metrics.revenue)
    let risk = GameEngine.decide(base, {
      id: 'inspect',
      kind: 'policy',
      title: '조달 검수',
      policy: 'risk',
      value: 100,
    })
    risk = GameEngine.advance(risk)
    expect(risk.metrics.expenses).toBeGreaterThan(unchanged.metrics.expenses)
    expect(unchanged.competitors).not.toEqual(base.competitors)
    expect(risk.employees.map((p) => p.satisfaction)).not.toEqual(
      base.employees.map((p) => p.satisfaction),
    )
  })

  it('부도에 도달하고 회생 승인 후 다음 턴이 재개된다', () => {
    let g = GameEngine.create(
      ScenarioSchema.parse({
        companyName: '재무위기',
        industry: '서비스업',
        cash: 100,
        capital: 100,
        equipment: 0,
        monthlyRevenue: 0,
        employees: 5,
        debt: 10000000,
        repaymentMonths: 1,
      }),
      1,
    )
    Array.from({ length: 3 }).forEach(() => {
      g = GameEngine.advance(g)
    })
    expect(g.status).toBe('bankrupt')
    expect(() => GameEngine.advance(g)).toThrow('구조조정')
    const restructured = GameEngine.decide(g, {
      id: 'recover',
      kind: 'restructure',
      title: '회생 합의',
    })
    expect(restructured.status).toBe('restructuring')
    expect(GameEngine.advance(restructured).turn).toBe(g.turn + 1)
  })

  it('과거 상태로부터 동일한 이력과 독립 분기를 재현한다', () => {
    const first = GameEngine.create({ companyName: '분기', industry: '서비스업' }, 2)
    const saved = GameStateSchema.parse(JSON.parse(JSON.stringify(first)))
    const branch = GameEngine.decide(saved, {
      id: 'alternate',
      kind: 'price',
      title: '가격 인상',
      value: 20,
    })
    expect(GameEngine.advance(branch).metrics.revenue).not.toBe(
      GameEngine.advance(first).metrics.revenue,
    )
    expect(first.priceIndex).toBe(1)
    const corrupted: GameState = structuredClone(first)
    corrupted.accounts.cash += 1
    expect(() => new GeneralLedger(corrupted, 0, corrupted.date).audit()).toThrow('원장')
    expect(
      ScenarioSchema.safeParse({ companyName: '기준', industry: '제조업', startDate: '2025-02-31' })
        .success,
    ).toBe(false)
  })
})

describe('거래 조건과 이해관계자', () => {
  it('서로 다른 고객의 계약금을 상계하지 않으며 리스 원금과 공급 계약 원가를 구분한다', () => {
    let g = GameEngine.create({ companyName: '계약 감사', industry: '제조업' }, 552)
    g = GameEngine.decide(g, {
      id: 'long',
      kind: 'contract',
      title: '장기 납품',
      amount: 12000000,
      duration: 120,
    })
    g = GameEngine.decide(g, {
      id: 'short',
      kind: 'contract',
      title: '단기 용역',
      amount: 3000000,
      duration: 1,
    })
    g = GameEngine.decide(g, {
      id: 'lease',
      kind: 'contract',
      title: '설비 리스',
      amount: 1200000,
      duration: 12,
      targetId: 'lease',
    })
    g = GameEngine.decide(g, {
      id: 'vendor',
      kind: 'contract',
      title: '운영 외주',
      amount: 2400000,
      duration: 2,
      targetId: 'supplier',
    })
    expect(g.accounts.leases).toBe(-1200000)
    g = GameEngine.advance(g)
    expect(g.accounts.deferredRevenue).toBe(-1100000)
    expect(g.accounts.leases).toBe(-1100000)
    expect(
      g.ledger.find((line) => line.reference === 'vendor' && line.debit === 'costOfSales')?.amount,
    ).toBe(1200000)
    expect(
      g.ledger.find((line) => line.reference === 'lease' && line.debit === 'leases'),
    ).toMatchObject({ amount: 100000, flow: 'financing' })
  })

  it('주주 간 양도 대금, 법인 자본, 보상 협상 및 위임을 독립적으로 추적한다', () => {
    let g = GameEngine.create({ companyName: '지분 원장', industry: '서비스업' }, 4)
    g = GameEngine.decide(g, {
      id: 'primary',
      kind: 'equity',
      title: '1차 투자 유치',
      amount: 10000000,
    })
    const oldCash = g.metrics.cash
    g = GameEngine.decide(g, {
      id: 'secondary',
      kind: 'equity',
      title: '기존 주식 양도',
      targetId: '협력 투자자',
      value: 2,
      amount: 5000000,
    })
    expect(g.metrics.cash).toBe(oldCash)
    expect(g.shareholders.reduce((sum, holder) => sum + holder.share, 0)).toBeCloseTo(100)
    expect(
      g.shareholders.find((owner) => owner.id === 'shareholder-founder')?.privateProceeds,
    ).toBe(5000000)
    g = GameEngine.decide(g, {
      id: 'reward',
      kind: 'delegate',
      targetId: g.employees[0].id,
      title: '보상 합의',
      amount: 45600000,
      value: 1,
    })
    expect(g.employees[0]).toMatchObject({ annualSalary: 45600000, stockOptions: 1 })
    g = GameEngine.decide(g, {
      id: 'teamlead',
      kind: 'delegate',
      targetId: g.employees[0].id,
      title: '팀장 임명',
    })
    expect(g.employees[1].managerId).toBe(g.employees[0].id)
    g = GameEngine.advance(g)
    g = GameEngine.decide(g, { id: 'pay', kind: 'dividend', title: '배당', amount: 900000 })
    expect(g.shareholders.reduce((sum, h) => sum + h.dividends, 0)).toBe(900000)
    expect(GameStateSchema.parse(g).shareholders).toEqual(g.shareholders)
  })

  it('계약별 부분 원금 상환 후 다음 회차에 같은 원금을 이중 청구하지 않는다', () => {
    let g = GameEngine.create(
      ScenarioSchema.parse({
        companyName: '분할 상환',
        industry: '서비스업',
        cash: 5000,
        capital: 5000,
        equipment: 0,
        monthlyRevenue: 0,
        employees: 0,
        annualSalary: 0,
        fixedCosts: 0,
        rent: 0,
        debt: 30000,
        repaymentMonths: 3,
        graceMonths: 0,
        interestRate: 0,
      }),
      9,
    )
    g = GameEngine.advance(g)
    expect(g.contracts[0].remaining).toBe(25000)
    // Settled equity funding can support the next installment.
    const ledger = new GeneralLedger(g, g.turn + 1, g.date)
    ledger.post('회생 주주 자본 납입', 'cash', 'equity', 30000, 'funding', 'financing')
    g = GameEngine.advance(g)
    expect(g.contracts[0].remaining).toBe(10000)
    expect(g.metrics.debt).toBe(10000)
    g = GameEngine.advance(g)
    expect(g.contracts[0].status).toBe('completed')
  })

  it('같은 산업에서도 이탈률과 공급 조건이 후속 매출 및 생산을 변화시킨다', () => {
    const source = {
      companyName: '구독 서비스',
      industry: 'SaaS',
      customers: 100,
      monthlyRevenue: 24000000,
    }
    let high = GameEngine.create(
      ScenarioSchema.parse({
        ...source,
        industrySettings: { '월 고객 이탈률 (%)': 30, '월 구독 가격': 240000 },
      }),
      99,
    )
    let low = GameEngine.create(
      ScenarioSchema.parse({
        ...source,
        industrySettings: { '월 고객 이탈률 (%)': 2, '월 구독 가격': 240000 },
      }),
      99,
    )
    expect(high.monthlyBase).toBe(source.monthlyRevenue)
    Array.from({ length: 3 }).forEach(() => {
      high = GameEngine.advance(high)
      low = GameEngine.advance(low)
    })
    expect(high.customerBase).toBeLessThan(low.customerBase)
    expect(high.metrics.revenue).toBeLessThan(low.metrics.revenue)
    const abundant = GameEngine.create(
      ScenarioSchema.parse({
        ...source,
        industry: '제조업',
        industrySettings: { '월 생산능력': 3000 },
      }),
      99,
    )
    const constrained = GameEngine.create(
      ScenarioSchema.parse({
        ...source,
        industry: '제조업',
        industrySettings: { '월 생산능력': 10 },
      }),
      99,
    )
    expect(GameEngine.advance(abundant).metrics.revenue).toBeGreaterThan(
      GameEngine.advance(constrained).metrics.revenue,
    )
  })
})

describe('인력·사업부 및 생물 자산의 장기 상태', () => {
  it('개체의 부모와 생일·시설 기록을 유지하고 수용 가능 범위에서 새 세대를 등록한다', () => {
    const individuals = [
      {
        id: 'female-A',
        name: '우디',
        breed: '왕관앵무',
        sex: 'female',
        birthDate: '2021-06-01',
        health: 95,
        lineage: '기초 계통 A',
        facility: '사육 1동',
      },
      {
        id: 'male-B',
        name: '코코',
        breed: '왕관앵무',
        sex: 'male',
        birthDate: '2020-07-01',
        health: 90,
        lineage: '기초 계통 B',
        facility: '사육 1동',
      },
    ]
    const s = ScenarioSchema.parse({
      companyName: '앵무새 브리딩센터',
      industry: '농업 및 축산업',
      initialAnimals: individuals,
      cash: 900000000,
      industrySettings: { '사육시설 수용 개체 수': 4, '성숙 기준 (개월)': 18 },
    })
    let g = GameEngine.create(s, 64)
    expect(g.facilities[0].capacity).toBe(4)
    Array.from({ length: 60 }).forEach(() => {
      g = GameEngine.advance(g)
    })
    expect(g.animals.length).toBeGreaterThan(2)
    expect(g.animals.length).toBeLessThanOrEqual(4)
    const chick = g.animals.find((a) => a.damId === 'female-A')!
    expect(chick.sireId).toBe('male-B')
    expect(chick.status).toBe('adult')
    expect(g.animals[0].birthDate).toBe('2021-06-01')
    expect(g.animals[0].notes.length).toBeGreaterThan(1)
    expect(g.ledger.some((line) => line.reference === 'husbandry')).toBe(true)
    expect(GameStateSchema.safeParse(g).success).toBe(true)
    expect(() =>
      GameEngine.create({ ...s, initialAnimals: [s.initialAnimals[0], s.initialAnimals[0]] }),
    ).toThrow('중복')
    expect(() =>
      GameEngine.create({ ...s, industrySettings: { '사육시설 수용 개체 수': 1 } }),
    ).toThrow('수용')
  })

  it('연간 상사·동료 평가와 결재 가능한 경영 안건을 남기며 과거 평가를 보존한다', () => {
    let g = GameEngine.create(
      ScenarioSchema.parse({
        companyName: '조직',
        industry: '소프트웨어',
        startDate: '2025-12-01',
        employees: 10,
      }),
      645,
    )
    g = GameEngine.decide(g, {
      id: 'appoint',
      kind: 'delegate',
      targetId: g.employees[0].id,
      title: '팀장 임명',
    })
    g = GameEngine.advance(g)
    expect(g.feedback.some((f) => f.kind === 'manager' && f.authorId === g.employees[0].id)).toBe(
      true,
    )
    expect(g.feedback.some((f) => f.kind === 'peer')).toBe(true)
    const first = structuredClone(g.feedback[0])
    g = GameEngine.advance(g)
    expect(g.feedback[0]).toEqual(first)
    const unreviewed = GameEngine.create({ ...g.scenario, performanceReviews: false })
    expect(GameEngine.advance(unreviewed).feedback).toHaveLength(0)
  })

  it('사업 확장 후 새 사업부의 인력과 산업별 운영 지표를 별도로 결산한다', () => {
    let g = GameEngine.create(
      ScenarioSchema.parse({
        companyName: '멀티 사업',
        industry: '소프트웨어 및 SaaS',
        cash: 800000000,
      }),
      66,
    )
    g = GameEngine.decide(g, {
      id: 'division-exp',
      kind: 'expansion',
      title: '생산사업부',
      targetId: '제조업',
      industrySettings: { '불량률 (%)': 4.6, '품질 측정 기준': '입고 검사' },
      amount: 23000000,
      duration: 2,
    })
    Array.from({ length: 8 }).forEach(() => {
      const pending = g.events.find((e) => !e.resolved && e.title === '프로젝트 예산 초과')
      if (pending) g = GameEngine.resolve(g, pending.id, pending.options[0])
      g = GameEngine.advance(g)
    })
    expect(g.divisions).toHaveLength(2)
    expect(g.divisions[0].metrics).toHaveProperty('MRR')
    expect(g.divisions[1].metrics).toHaveProperty('불량률 (%)')
    expect(g.divisions[1].headcount).toBeGreaterThan(0)
    expect(g.divisions[1].industrySettings).toMatchObject({ '불량률 (%)': 4.6 })
    expect(g.divisions[1].metrics['불량률 (%)']).toBeGreaterThanOrEqual(4.6)
    expect(g.divisions[1].revenue).toBeGreaterThan(0)
    expect(g.divisions.reduce((sum, d) => sum + d.profit, 0)).toBe(g.metrics.operatingProfit)
  })
})

describe('AI 제안과 위임 권한', () => {
  it('기존 이해관계자의 제한된 행동만 허용하며 잘못된 actor 또는 행동 종류를 거부한다', () => {
    const initial = GameEngine.create({ companyName: '경쟁 시장', industry: '제조업' }, 61)
    const baseline = GameEngine.advance(initial)
    const wrong = GameEngine.advance(initial, {
      actorAction: { actorId: 'person-1', kind: 'priceCompetition', reason: '경쟁 전략 제안' },
    })
    expect(wrong).toEqual(baseline)
    expect(
      GameEngine.advance(initial, {
        actorAction: { actorId: 'unknown', kind: 'researchInvestment', reason: '예산 집행' },
      }),
    ).toEqual(baseline)
    let g = initial
    Array.from({ length: 32 }).forEach((_, i) => {
      const rival = g.competitors.find((c) => c.status === 'active')!
      const person = g.employees.find((p) => p.status === 'active')!
      g = GameEngine.advance(g, {
        actorAction:
          i % 2
            ? {
                actorId: rival.id,
                kind: 'researchInvestment',
                reason: '기술력 향상을 위한 공동 검증 ' + i,
              }
            : {
                actorId: person.id,
                kind: 'payNegotiation',
                reason: '누적 성과와 업무 책임에 대한 조정 ' + i,
              },
      })
    })
    expect(g.events.some((e) => e.origin === 'ai' && e.actorId.startsWith('rival-'))).toBe(true)
    expect(
      g.events.some(
        (e) =>
          e.origin === 'ai' &&
          e.actorId.startsWith('person-') &&
          e.options.some((o) => o.kind === 'delegate'),
      ),
    ).toBe(true)
    expect(new GeneralLedger(g, g.turn, g.date).audit()).toEqual(g.metrics)
  })

  it('시장 지위와 채용 여건을 반영하고 위임된 범위의 경미한 안건만 관리자가 처리한다', () => {
    const scenario = ScenarioSchema.parse({
      companyName: '자율 운영',
      industry: '제조업',
      marketPosition: '선도 기업',
      hiringMarket: '전문 인력 부족',
      authority: '팀장 위임',
      intervention: '전략 중심',
      eventFrequency: 100,
    })
    let g = GameEngine.create(scenario, 6)
    expect(g.brand).toBeGreaterThan(
      GameEngine.create({ ...scenario, marketPosition: '신규 진입' }, 6).brand,
    )
    g = GameEngine.decide(g, { id: 'new', kind: 'hire', title: '인력 채용', duration: 2 })
    expect(g.projects[0].duration).toBe(3)
    Array.from({ length: 18 }).forEach((_, i) => {
      g = GameEngine.advance(g, {
        event: {
          title: '조달 실무 검토 ' + i,
          description: '공급업체의 포장 기준 변경',
          category: 'supply',
          severity: 'info',
          duration: 2,
        },
      })
    })
    expect(g.decisions.some((d) => d.id.startsWith('delegated-'))).toBe(true)
    expect(g.events.filter((e) => e.severity === 'critical').every((e) => !e.resolved)).toBe(true)
    const outcomes = Array.from({ length: 12 }, (_, i) => {
      const candidate = GameEngine.create(
        { ...scenario, realism: '엄격', marketPosition: '신규 진입' },
        i + 12,
      )
      return GameEngine.decide(candidate, {
        id: 'bid',
        kind: 'contract',
        title: '대형 수주 협상',
        amount: Math.floor(candidate.capacity * 1.35),
        duration: 1,
      })
    })
    const rejected = outcomes.find((s) => s.decisions[0].outcome.startsWith('거절'))
    expect(rejected).toBeDefined()
    expect(rejected?.accounts.deferredRevenue).toBe(0)
    expect(outcomes.some((s) => s.contracts.length > 0)).toBe(true)
  })

  it('360개월 동안 월간 보고서와 거래 원장을 보존하고 중도 재개 후 같은 결산을 재현한다', () => {
    const initial = GameEngine.create(
      ScenarioSchema.parse({
        companyName: '30년 계속기업',
        industry: '서비스업',
        cash: 3000000000,
        employees: 7,
        startDate: '2000-01-31',
      }),
      101,
    )
    let state = initial
    Array.from({ length: 240 }).forEach(() => {
      state = GameEngine.advance(state)
    })
    let loaded = GameStateSchema.parse(JSON.parse(JSON.stringify(state)))
    Array.from({ length: 120 }).forEach(() => {
      state = GameEngine.advance(state)
      loaded = GameEngine.advance(loaded)
    })
    expect(state.date).toBe('2030-01-31')
    expect(loaded).toEqual(state)
    expect(state.reports).toHaveLength(361)
    expect(state.requests).toHaveLength(360)
    expect(GameStateSchema.safeParse(state).success).toBe(true)
    expect(new GeneralLedger(state, state.turn, state.date).audit()).toEqual(state.metrics)
  })
})

describe('회생 심사 및 사건 근거', () => {
  it('정상 기업의 신청과 같은 시점의 반복 신청에 이익·만기 연장·주식 발행이 발생하지 않는다', () => {
    const healthy = GameEngine.create(
      ScenarioSchema.parse({ companyName: '정상', industry: '서비스업', debt: 1000000 }),
      24,
    )
    const denied = GameEngine.decide(healthy, {
      id: 'attempt',
      kind: 'restructure',
      title: '임의 채무 감면',
    })
    expect(denied.decisions.at(-1)?.outcome).toContain('거절')
    expect(denied.contracts).toEqual(healthy.contracts)
    expect(denied.accounts).toEqual(healthy.accounts)
    let crisis = GameEngine.create(
      ScenarioSchema.parse({
        companyName: '회생',
        industry: '제조업',
        cash: 10000,
        equipment: 0,
        monthlyRevenue: 10000,
        fixedCosts: 10000000,
        debt: 10000000,
        repaymentMonths: 1,
      }),
      9,
    )
    Array.from({ length: 3 }).forEach(() => {
      crisis = GameEngine.advance(crisis)
    })
    const authorized = GameEngine.decide(crisis, {
      id: 'approved',
      kind: 'restructure',
      title: '채권단 합의',
    })
    expect(authorized.status).toBe('restructuring')
    expect(authorized.accounts.otherIncome).toBe(crisis.accounts.otherIncome)
    expect(authorized.accounts.payables).toBeGreaterThan(crisis.accounts.payables)
    expect(authorized.founderShare).toBeLessThan(crisis.founderShare)
    const duplicate = GameEngine.decide(authorized, {
      id: 'new-request-id',
      kind: 'restructure',
      title: '동일 시점 재신청',
    })
    expect(duplicate.decisions.at(-1)?.outcome).toContain('보류')
    expect(duplicate.ledger).toEqual(authorized.ledger)
    expect(duplicate.contracts).toEqual(authorized.contracts)
    expect(duplicate.shareholders).toEqual(authorized.shareholders)
    expect(duplicate.lastRestructuredOn).toBe(authorized.date)
  })

  it('AI 사건의 모델 채택 확률과 노출 정보만 보관하고 확률이 없는 개시 안내는 구분한다', () => {
    let g = GameEngine.create(
      ScenarioSchema.parse({ companyName: '노출 기록', industry: '제조업', eventFrequency: 100 }),
      8,
    )
    expect(g.events[0].probability).toBeUndefined()
    Array.from({ length: 5 }, (_, i) => {
      g = GameEngine.advance(g, {
        event: {
          title: '공급 단가 재검토 ' + i,
          description: '업체 제안이 도착했습니다.',
          category: 'supply',
          severity: 'info',
          duration: 2,
        },
      })
    })
    const event = g.events.find((e) => e.origin === 'ai')!
    expect(event.probability).toBeCloseTo(0.98)
    expect(event.probabilityBasis).toContain('채택')
    expect(event.exposure).toContain('100/100')
    expect(event.scope).toContain('조달')
    expect(GameStateSchema.safeParse(g).success).toBe(true)
  })
})

describe('프로젝트 경로와 인수', () => {
  it('담당자 변경과 선행 프로젝트의 검수가 끝난 뒤에만 후속 사업이 예산을 집행한다', () => {
    let g = GameEngine.create({ companyName: '단계 투자', industry: '제조업' }, 11)
    g = GameEngine.decide(g, {
      id: 'phase-1',
      kind: 'asset',
      title: '공장 개조',
      ownerId: 'person-1',
      amount: 5000000,
      duration: 2,
      completionCriteria: '설비의 검수 기록 및 인수 확인',
    })
    g = GameEngine.decide(g, {
      id: 'phase-2',
      kind: 'project',
      title: '신규 생산 라인 가동',
      prerequisiteId: 'phase-1',
      ownerId: 'person-2',
      amount: 3000000,
      duration: 2,
    })
    expect(() =>
      GameEngine.decide(g, {
        id: 'cyclic',
        kind: 'project',
        title: '순환 조건',
        targetId: 'phase-1',
        prerequisiteId: 'phase-2',
      }),
    ).toThrow('순환')
    expect(() =>
      GameEngine.decide(g, {
        id: 'no-owner',
        kind: 'project',
        title: '재배정',
        targetId: 'phase-2',
        ownerId: 'unknown',
      }),
    ).toThrow('재직')
    expect(() =>
      GameEngine.decide(g, {
        id: 'no-prereq',
        kind: 'project',
        title: '선행 변경',
        targetId: 'phase-2',
        prerequisiteId: 'unknown',
      }),
    ).toThrow('유효한 선행')
    expect(() =>
      GameEngine.decide(g, {
        id: 'premature',
        kind: 'project',
        title: '인수 요청',
        targetId: 'phase-1',
        value: 1,
      }),
    ).toThrow('검수 대기')
    g = GameEngine.decide(g, {
      id: 'assign',
      kind: 'project',
      title: '담당 변경',
      targetId: 'phase-2',
      ownerId: 'person-3',
    })
    Array.from({ length: 6 }).forEach(() => {
      g = GameEngine.advance(g)
    })
    expect(g.projects[0]).toMatchObject({
      progress: 100,
      reviewStatus: 'pending',
      completion: '설비의 검수 기록 및 인수 확인',
    })
    expect(g.projects[1]).toMatchObject({
      ownerId: 'person-3',
      budget: 3000000,
      progress: 0,
      spent: 0,
      status: 'delayed',
    })
    const event = g.events.find((e) => e.title === '프로젝트 검수 요청')!
    g = GameEngine.resolve(g, event.id, event.options[0])
    g = GameEngine.advance(g)
    expect(g.projects[0].status).toBe('completed')
    expect(g.projects[1].spent).toBe(0)
    g = GameEngine.advance(g)
    expect(g.projects[1].spent).toBeGreaterThan(0)
    expect(GameStateSchema.safeParse(g).success).toBe(true)
  })

  it('실패한 선행 과제는 후속 과제의 자원을 보전하고 명시적 재계획으로 해제한다', () => {
    let g = GameEngine.create({ companyName: '재검토', industry: '연구개발' }, 315)
    g = GameEngine.decide(g, {
      id: 'pilot',
      kind: 'research',
      title: '실증 연구',
      amount: 1000000,
      duration: 1,
    })
    g = GameEngine.decide(g, {
      id: 'follow',
      kind: 'project',
      title: '상용 검증',
      prerequisiteId: 'pilot',
      amount: 1200000,
      duration: 2,
    })
    const archived = structuredClone(g)
    archived.projects[0].status = 'failed'
    const blocked = GameEngine.advance(GameStateSchema.parse(archived))
    expect(blocked.projects[1].spent).toBe(0)
    const event = blocked.events.find((e) => e.title === '선행 프로젝트 실패')!
    g = GameEngine.resolve(blocked, event.id, event.options[0])
    expect(g.projects[1].prerequisiteId).toBeNull()
    expect(GameEngine.advance(g).projects[1].progress).toBeGreaterThan(0)
  })
})
