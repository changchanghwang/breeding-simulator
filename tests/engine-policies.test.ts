import { expect, it } from 'vitest'
import { GameEngine, GameStateSchema, GeneralLedger, ScenarioSchema } from '../src/domain'

it.each([
  ['day', 28, 101],
  ['week', 4, 101],
  ['month', 1, 101],
  ['quarter', 1, 303],
] as const)(
  '%s 결산에서 월 마케팅 예산을 실제 일수와 가용현금으로 집행한다',
  (timeUnit, turns, expected) => {
    let g = GameEngine.create(
      ScenarioSchema.parse({
        companyName: '정책 집행',
        industry: '소프트웨어',
        startDate: '2026-02-01',
        timeUnit,
        cash: 10000,
        monthlyRevenue: 0,
        employees: 0,
        fixedCosts: 0,
        rent: 0,
        equipment: 0,
      }),
      11,
    )
    g = GameEngine.decide(g, {
      id: 'monthly',
      kind: 'policy',
      policy: 'marketing',
      title: '월 예산',
      amount: 101,
      value: 80,
    })
    expect(g.policies[0]).toMatchObject({ monthlyBudget: 101, intensity: 80 })
    expect(g.accounts.advertising).toBe(0)
    Array.from({ length: turns }).forEach((_, i) => {
      if (i === Math.floor(turns / 2)) g = GameStateSchema.parse(JSON.parse(JSON.stringify(g)))
      g = GameEngine.advance(g)
    })
    expect(g.accounts.advertising).toBe(expected)
    expect(
      g.ledger
        .filter(
          (l) =>
            l.reference === 'monthly' &&
            l.debit === 'advertising' &&
            l.credit === 'cash' &&
            l.flow === 'operating',
        )
        .reduce((s, l) => s + l.amount, 0),
    ).toBe(expected)
    const changed = GameEngine.decide(g, {
      id: 'new-level',
      kind: 'policy',
      policy: 'marketing',
      title: '강도 조절',
      value: 20,
    })
    expect(changed.policies[0]).toMatchObject({ monthlyBudget: 101, intensity: 20 })
    expect(new GeneralLedger(g, g.turn, g.date).audit()).toEqual(g.metrics)
  },
)

it('부족한 예산은 현금만큼 집행하고 다음 달에 미집행액을 중복 청구하지 않는다', () => {
  let g = GameEngine.create(
    ScenarioSchema.parse({
      companyName: '예산 상한',
      industry: '서비스업',
      cash: 27,
      monthlyRevenue: 0,
      employees: 0,
      fixedCosts: 0,
      rent: 0,
    }),
    5,
  )
  g = GameEngine.decide(g, {
    id: 'campaign',
    kind: 'policy',
    policy: 'marketing',
    title: '매월 캠페인',
    amount: 100,
  })
  g = GameEngine.advance(g)
  expect(g.accounts.cash).toBe(0)
  expect(g.accounts.advertising).toBe(27)
  expect(g.accounts.payables).toBe(0)
  g = GameEngine.decide(g, {
    id: 'fund',
    kind: 'loan',
    title: '자금 보강',
    amount: 1500,
    duration: 24,
  })
  g = GameEngine.advance(g)
  expect(g.accounts.advertising).toBe(127)
})

it('처리할 수 없는 정책 기간·금액 및 다른 지시의 무관한 수치를 승인 전에 거절한다', () => {
  const g = GameEngine.create({ companyName: '지시 검사', industry: '제조업' }, 11)
  expect(() =>
    GameEngine.prepareIntent(g, {
      id: 'unfunded',
      kind: 'policy',
      policy: 'quality',
      title: '정액 품질',
      amount: 1000,
    }),
  ).toThrow('마케팅')
  expect(() =>
    GameEngine.prepareIntent(g, {
      id: 'limited',
      kind: 'policy',
      policy: 'marketing',
      title: '기한 한정',
      amount: 1000,
      duration: 4,
    }),
  ).toThrow('기간')
  expect(() =>
    GameEngine.prepareIntent(g, { id: 'p', kind: 'price', title: '절대가격', amount: 1000 }),
  ).toThrow('금액')
  expect(() =>
    GameEngine.prepareIntent(g, { id: 'i', kind: 'information', title: '정보 요청', duration: 2 }),
  ).toThrow('기간')
  const old = GameEngine.decide(g, {
    id: 'intensity',
    kind: 'policy',
    policy: 'marketing',
    title: '기존 강도',
    value: 50,
  })
  expect(old.policies[0].monthlyBudget).toBeUndefined()
  const next = GameEngine.advance(old)
  expect(next.ledger.find((l) => l.debit === 'advertising')).toMatchObject({
    credit: 'payables',
    reference: 'sales',
  })
})
