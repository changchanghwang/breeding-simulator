import { describe, expect, it } from 'vitest'
import { GameEngine } from '../src/domain/engine'
import { OpeningContractSchema } from '../src/domain/opening-contracts'
import { GameStateSchema, ScenarioSchema } from '../src/domain/schema'

const customer = {
  name: '보관 용역',
  kind: 'customer' as const,
  counterparty: '한강물류',
  start: '2024-05-04',
  end: '2026-03-15',
  amount: 150000,
  remaining: 5900,
  advance: 2000,
  leaseAsset: 0,
}
const base = {
  companyName: '참나무',
  industry: '서비스업',
  startDate: '2026-01-15',
  cash: 1000000,
  capital: 1000000,
  employees: 0,
  monthlyRevenue: 0,
  annualSalary: 0,
  fixedCosts: 0,
  rent: 0,
  equipment: 0,
  grant: 0,
}

describe('시작 전부터 유효한 계약', () => {
  it('개시일 이전 매출·비용·현금 유입 없이 미이행 선수금과 리스 순자산·원금만 반영한다', () => {
    const s = GameEngine.create(
      ScenarioSchema.parse({
        ...base,
        openingContracts: [
          customer,
          { ...customer, kind: 'supplier', name: '배송 용역', advance: 0 },
          {
            ...customer,
            kind: 'lease',
            name: '차량 사용권',
            remaining: 8500,
            advance: 0,
            leaseAsset: 6700,
          },
        ],
      }),
      8,
    )
    expect(
      s.contracts.map((c) => [c.name, c.counterparty, c.start, c.end, c.amount, c.remaining]),
    ).toEqual([
      ['보관 용역', '한강물류', '2024-05-04', '2026-03-15', 150000, 5900],
      ['배송 용역', '한강물류', '2024-05-04', '2026-03-15', 150000, 5900],
      ['차량 사용권', '한강물류', '2024-05-04', '2026-03-15', 150000, 8500],
    ])
    expect(s.metrics).toMatchObject({
      cash: 1000000,
      revenue: 0,
      cashFlow: 0,
      restrictedCash: 0,
      liabilities: 10500,
      assets: 1006700,
    })
    expect(s.accounts).toMatchObject({ deferredRevenue: -2000, leases: -8500, equipment: 6700 })
    expect(s.metrics.assets).toBe(s.metrics.liabilities + s.metrics.equity)
    const turn = GameEngine.advance(s)
    expect(turn.contracts.map((c) => c.remaining)).toEqual([
      2800,
      2800,
      8500 - Math.round((8500 * 31) / 59),
    ])
    expect(
      turn.ledger
        .filter((l) => l.reference === 'opening-term-1' && l.credit === 'sales')
        .reduce((sum, line) => sum + line.amount, 0),
    ).toBe(3100)
    expect(
      turn.ledger
        .filter((l) => l.reference === 'opening-term-2' && l.debit === 'costOfSales')
        .reduce((sum, line) => sum + line.amount, 0),
    ).toBe(3100)
    expect(turn.accounts.deferredRevenue).toBe(0)
    const end = GameEngine.advance(GameStateSchema.parse(JSON.parse(JSON.stringify(turn))), {
      requestId: 'close-approved',
    })
    expect(end.date).toBe('2026-03-15')
    expect(end.contracts.every((c) => c.status === 'completed' && c.remaining === 0)).toBe(true)
    expect(
      end.ledger
        .filter((l) => l.reference === 'opening-term-1' && l.credit === 'sales')
        .reduce((sum, line) => sum + line.amount, 0),
    ).toBe(5900)
    expect(
      end.ledger
        .filter((l) => l.reference === 'opening-term-1' && l.debit === 'receivables')
        .reduce((sum, line) => sum + line.amount, 0),
    ).toBe(3900)
    expect(GameEngine.advance(end, { requestId: 'close-approved' })).toBe(end)
  })
  it('계약 연장 전 확정된 분개를 보존하고 잔액만 새 날짜 구간에 배분한다', () => {
    const first = GameEngine.advance(
      GameEngine.create(ScenarioSchema.parse({ ...base, openingContracts: [customer] }), 4),
    )
    const next = GameEngine.decide(first, {
      id: 'renegotiation',
      kind: 'contractChange',
      title: '보관 용역 연장',
      duration: 2,
      targetId: 'opening-term-1',
    })
    expect(next.contracts[0]).toMatchObject({
      end: '2026-05-15',
      remaining: 2800,
      schedule: { date: '2026-02-15', amount: 2800 },
    })
    const march = GameEngine.advance(next)
    expect(march.contracts[0].remaining).toBe(2800 - Math.round((2800 * 28) / 89))
    expect(march.ledger.slice(0, first.ledger.length)).toEqual(first.ledger)
    expect(GameEngine.advance(GameEngine.advance(march)).contracts[0]).toMatchObject({
      remaining: 0,
      status: 'completed',
    })
  })
  it('날짜 자체와 잔액 한도·계약 유형을 검사하고 기존 이름형 세이브도 읽는다', () => {
    expect(OpeningContractSchema.safeParse({ ...customer, end: '2025-02-30' }).success).toBe(false)
    expect(OpeningContractSchema.safeParse({ ...customer, advance: 8000 }).success).toBe(false)
    expect(OpeningContractSchema.safeParse({ ...customer, remaining: 160000 }).success).toBe(false)
    expect(OpeningContractSchema.safeParse({ ...customer, kind: 'supplier' }).success).toBe(false)
    expect(() =>
      GameEngine.create(
        ScenarioSchema.parse({ ...base, openingContracts: [{ ...customer, start: '2026-01-16' }] }),
        5,
      ),
    ).toThrow('계약 기간')
    expect(() =>
      GameEngine.create(
        ScenarioSchema.parse({ ...base, openingContracts: [{ ...customer, end: '2026-01-15' }] }),
        5,
      ),
    ).toThrow('계약 기간')
    const legacy = GameEngine.create(
      ScenarioSchema.parse({ ...base, initialContracts: ['이전 계약'] }),
      110,
    )
    const persisted = JSON.parse(JSON.stringify(legacy))
    delete persisted.scenario.openingContracts
    expect(GameStateSchema.parse(persisted).contracts).toEqual(legacy.contracts)
    expect(GameStateSchema.parse(persisted).scenario.openingContracts).toEqual([])
  })
})
