import { expect, it } from 'vitest'
import { GameEngine, ScenarioSchema } from '../src/domain'
import { CorporateTax } from '../src/domain/taxes'

it('국가와 법인 형태에 맞는 시행일을 선택하고 기간 중의 세율 변경을 원장에 안분한다', () => {
  const rule = {
    id: 'rate-feb',
    name: '가상 세율',
    country: '가상국',
    legalForm: '주식회사',
    effectiveFrom: '2026-02-01',
    rate: 30,
    source: '',
    estimated: true,
  }
  const scenario = ScenarioSchema.parse({
    companyName: '세율 검증',
    industry: '소프트웨어',
    country: rule.country,
    startDate: '2026-01-16',
    taxRate: 10,
    taxRules: [rule, { ...rule, id: 'unrelated', country: '다른 국가', rate: 99 }],
  })
  const split = CorporateTax.accrue(scenario, 3100, '2026-01-16', '2026-02-16')
  expect(split.map((s) => s.amount)).toEqual([160, 450])
  expect(CorporateTax.accrue(scenario, 1000, '2026-01-01', '2026-02-01')[0].amount).toBe(100)
  const game = GameEngine.advance(GameEngine.create(scenario, 13))
  expect(game.metrics.tax).toBeGreaterThan(0)
  expect(game.metrics.tax).toBe(
    game.ledger.filter((t) => t.debit === 'tax').reduce((total, t) => total + t.amount, 0),
  )
  expect(game.ledger.some((t) => t.debit === 'tax' && t.reference === rule.id)).toBe(true)
  expect(game.ledger.some((t) => t.reference === 'unrelated')).toBe(false)
  const turnover = ScenarioSchema.parse({
    ...scenario,
    taxRules: [rule, { ...rule, id: 'turnover', basis: 'turnover', rate: 2 }],
  })
  const taxed = GameEngine.advance(GameEngine.create(turnover, 13))
  expect(
    taxed.ledger.find((t) => t.reference === 'turnover' && t.debit === 'overhead')?.amount,
  ).toBeGreaterThan(0)
  expect(taxed.metrics.operatingProfit).toBeLessThan(game.metrics.operatingProfit)
})
