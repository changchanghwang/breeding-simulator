import { expect, it } from 'vitest'
import { GameEngine, GameStateSchema, GeneralLedger, ScenarioSchema } from '../src/domain'

it('고객 계약 금액만 조정하면 만기를 보존하고 초과 선수금을 반환하며 같은 결정 재실행은 무시한다', () => {
  let state = GameEngine.create({ companyName: '구독 계약', industry: '소프트웨어' }, 44)
  state = GameEngine.decide(state, {
    id: 'sub',
    kind: 'contract',
    title: '기업 고객 장기 구독',
    amount: 144000000,
    duration: 24,
  })
  const before = state
  const change = {
    id: 'new-price',
    kind: 'contractChange' as const,
    title: '총액 변경',
    targetId: 'sub',
    amount: 20000000,
  }
  expect(GameEngine.prepareIntent(state, change).duration).toBeUndefined()
  state = GameEngine.decide(state, change)
  expect(state.contracts[0]).toMatchObject({
    amount: 20000000,
    remaining: 20000000,
    end: before.contracts[0].end,
  })
  expect(state.accounts.deferredRevenue).toBe(-14400000)
  expect(state.accounts.cash).toBe(before.accounts.cash)
  expect(GameEngine.decide(state, change)).toBe(state)
  state = GameEngine.decide(state, { ...change, id: 'refund', amount: 10000000 })
  expect(state.accounts.cash).toBe(before.accounts.cash - 4400000)
  expect(state.accounts.deferredRevenue).toBe(-10000000)
  const restored = GameStateSchema.parse(JSON.parse(JSON.stringify(state)))
  expect(GameEngine.advance(restored)).toEqual(GameEngine.advance(state))
  expect(new GeneralLedger(state, state.turn, state.date).audit()).toEqual(state.metrics)
})

it('이미 발생한 매출과 비용을 보존하고 남은 공급 의무만 변경한다', () => {
  let state = GameEngine.create({ companyName: '이행액 검증', industry: '제조업' }, 8)
  state = GameEngine.decide(state, {
    id: 'supply',
    kind: 'contract',
    title: '공급 용역',
    targetId: 'supplier',
    amount: 120000,
    duration: 4,
  })
  state = GameEngine.advance(state)
  expect(state.contracts[0].remaining).toBe(90000)
  const base = {
    id: 'amend',
    kind: 'contractChange' as const,
    title: '공급 조건 합의',
    targetId: 'supply',
  }
  expect(() => GameEngine.decide(state, base)).toThrow('금액')
  expect(() => GameEngine.decide(state, { ...base, amount: 29999 })).toThrow('이행')
  const changed = GameEngine.decide(state, { ...base, amount: 100000, duration: 2 })
  expect(changed.contracts[0]).toMatchObject({
    amount: 100000,
    remaining: 70000,
    end: '2026-07-01',
  })
  expect(changed.ledger).toEqual(state.ledger)
  expect(changed.reports).toEqual(state.reports)
  const final = Array.from({ length: 5 }).reduce<typeof changed>(
    (state) => GameEngine.advance(state),
    changed,
  )
  expect(final.contracts[0]).toMatchObject({ remaining: 0, status: 'completed' })
  expect(
    final.ledger
      .filter((l) => l.reference === 'supply' && l.debit === 'costOfSales')
      .reduce((sum, l) => sum + l.amount, 0),
  ).toBe(100000)
})

it('리스 총액 증감은 사용권과 부채를 동시에 조정하고 확인할 수 없는 자산 감액 및 대출 변경을 거절한다', () => {
  let state = GameEngine.create(
    ScenarioSchema.parse({ companyName: '리스 장부', industry: '서비스업', debt: 10000 }),
    66,
  )
  state = GameEngine.decide(state, {
    id: 'lease',
    kind: 'contract',
    title: '시설 리스',
    targetId: 'lease',
    amount: 600000,
    duration: 12,
  })
  const original = state
  const change = {
    id: 'higher',
    kind: 'contractChange' as const,
    title: '리스 변경',
    targetId: 'lease',
    amount: 720000,
  }
  state = GameEngine.decide(state, change)
  expect(state.accounts.leases).toBe(original.accounts.leases - 120000)
  expect(state.accounts.equipment).toBe(original.accounts.equipment + 120000)
  state = GameEngine.decide(state, { ...change, id: 'lower', amount: 640000 })
  expect(state.accounts.leases).toBe(original.accounts.leases - 40000)
  expect(state.accounts.equipment).toBe(original.accounts.equipment + 40000)
  expect(state.accounts.cash).toBe(original.accounts.cash)
  expect(() =>
    GameEngine.decide(state, { ...change, id: 'no-loan', targetId: state.contracts[0].id }),
  ).toThrow('구조조정')
  const uncertain = GameEngine.create(
    ScenarioSchema.parse({
      companyName: '기초 리스',
      industry: '서비스업',
      openingContracts: [
        {
          name: '리스',
          kind: 'lease',
          counterparty: '임대인',
          start: '2024-01-01',
          end: '2026-12-01',
          amount: 100000,
          remaining: 60000,
          leaseAsset: 1000,
        },
      ],
    }),
    66,
  )
  expect(() =>
    GameEngine.decide(uncertain, {
      ...change,
      id: 'unknown',
      targetId: uncertain.contracts[0].id,
      amount: 90000,
    }),
  ).toThrow('사용권')
  const increased = GameEngine.advance(state)
  expect(increased.metrics.assets).toBe(increased.metrics.liabilities + increased.metrics.equity)
})

it('무리한 증액과 자금이 없는 선수금 반환을 거절하고 계약과 현금을 유지한다', () => {
  let state = GameEngine.create(
    ScenarioSchema.parse({
      companyName: '상대 심사',
      industry: '유통업',
      cash: 0,
      monthlyRevenue: 10000,
    }),
    9,
  )
  state = GameEngine.decide(state, {
    id: 'low',
    kind: 'contract',
    title: '납품',
    amount: 10000,
    duration: 6,
  })
  expect(() =>
    GameEngine.decide(state, {
      id: 'huge',
      kind: 'contractChange',
      title: '대형 확대',
      targetId: 'low',
      amount: 999999999,
    }),
  ).toThrow('계약 규모')
  state = GameEngine.decide(state, { id: 'spent', kind: 'investment', title: '예금', amount: 1000 })
  expect(() =>
    GameEngine.decide(state, {
      id: 'refund',
      kind: 'contractChange',
      title: '조건 축소',
      targetId: 'low',
      amount: 200,
    }),
  ).toThrow('환불')
  expect(state.contracts[0].amount).toBe(10000)
})

it('시작 전 이행액과 기초 선수금을 보존하고 감액 뒤의 마지막 잔액만 매출로 인식한다', () => {
  const state = GameEngine.create(
    ScenarioSchema.parse({
      companyName: '기초 조정',
      industry: '서비스업',
      cash: 10000000,
      openingContracts: [
        {
          name: '공급',
          kind: 'customer',
          counterparty: '구매사',
          start: '2025-01-01',
          end: '2026-02-01',
          amount: 12000000,
          remaining: 7000000,
          advance: 1000000,
        },
      ],
    }),
    8,
  )
  const changed = GameEngine.decide(state, {
    id: 'lower',
    kind: 'contractChange',
    title: '이행액 제외 총액 변경',
    targetId: state.contracts[0].id,
    amount: 5250000,
  })
  expect(changed.contracts[0]).toMatchObject({
    amount: 5250000,
    remaining: 250000,
    end: '2026-02-01',
  })
  expect(changed.accounts.deferredRevenue).toBe(-250000)
  expect(changed.accounts.cash).toBe(state.accounts.cash - 750000)
  const closed = GameEngine.advance(GameStateSchema.parse(JSON.parse(JSON.stringify(changed))))
  expect(closed.contracts[0]).toMatchObject({ remaining: 0, status: 'completed' })
  expect(
    closed.ledger
      .filter((l) => l.reference === state.contracts[0].id && l.credit === 'sales')
      .reduce((sum, l) => sum + l.amount, 0),
  ).toBe(250000)
  expect(closed.accounts.deferredRevenue).toBe(0)
  expect(new GeneralLedger(closed, closed.turn, closed.date).audit()).toEqual(closed.metrics)
})

it('대규모 계약 증액에 대해 거래 상대방이 거절하면 기존 약정과 장부가 그대로 유지된다', () => {
  const results = Array.from({ length: 20 }, (_, i) => {
    let g = GameEngine.create(
      ScenarioSchema.parse({ companyName: '거래 심사', industry: '제조업', realism: '엄격' }),
      i + 5,
    )
    g = GameEngine.decide(g, {
      id: 'orig',
      kind: 'contract',
      title: '소규모 수주',
      amount: 10000,
      duration: 1,
    })
    const proposal = GameEngine.decide(g, {
      id: 'renegotiate',
      kind: 'contractChange',
      title: '대형 수주 변경',
      targetId: 'orig',
      amount: Math.round(g.capacity * 1.35),
    })
    if (proposal.decisions.at(-1)?.outcome.startsWith('거절')) {
      expect(proposal.contracts).toEqual(g.contracts)
      expect(proposal.ledger).toEqual(g.ledger)
      return 'declined'
    }
    return 'accepted'
  })
  expect(new Set(results)).toEqual(new Set(['declined', 'accepted']))
})
