import { expect, it } from 'vitest'
import { GameMaster } from '../src/ai'
import { KoreanAmount } from '../src/ai/KoreanAmount'
import { GameEngine, GameStateSchema, GeneralLedger, ScenarioSchema } from '../src/domain'
import { WorldClock } from '../src/domain/world'
import { ScenarioCatalog } from '../src/scenario/catalog'

const story =
  '두 개의 개인사업자가 독립 경영합니다. 대표자는 이솔봄 박가람입니다. 1억 3천만원의 자본금 중 7천만원을 썼습니다.\n현재 10억정도의 부채가 있습니다. 10억 대출은 농신보 대출로 5년거치 20년 균등상환, 1.5% 고정 금리입니다.\n내년 2월부터 육성지원자금으로 3년동안 첫 1년은 110씩, 2년차엔 105, 3년차엔 85씩 지급합니다. 솔빛시에서 3년이 지나면 2년동안 매월 100씩 추가로 지원합니다. 박가람 이솔봄 둘다 각각 받습니다.'

it('부채 잔액과 같은 대출 설명을 한 번만 인식하며 미정인 균등 방식과 지출 후 자본을 보존한다', async () => {
  const gm = new GameMaster()
  const draft = ScenarioCatalog.suggest('농업 및 축산업')
  const { financialFacts, value } = await gm.scenario(draft, story)
  expect(financialFacts).toMatchObject({
    debt: 1000000000,
    capital: 130000000,
    spent: 70000000,
    remainingCapital: 60000000,
    loan: {
      name: '농신보 대출',
      rateType: 'fixed',
      interestRate: 1.5,
      graceMonths: 60,
      repaymentMonths: 240,
      repaymentMethod: 'undecided',
    },
  })
  expect(financialFacts.cash).toBeUndefined()
  expect(value).toMatchObject({
    debt: 1000000000,
    loanName: '농신보 대출',
    loanRateType: 'fixed',
    loanTermBasis: 'afterGrace',
    interestRate: 1.5,
    graceMonths: 60,
    repaymentMonths: 240,
    repaymentMethod: 'undecided',
  })
  expect(() => GameEngine.create({ ...value, founder: '이솔봄' }, 3)).toThrow('상환 방식')
  expect(
    (
      await gm.scenario({ ...draft, interestRate: 2, repaymentMethod: 'annuity' }, story, [
        'interestRate',
        'repaymentMethod',
      ])
    ).value,
  ).toMatchObject({ interestRate: 2, repaymentMethod: 'annuity' })
  expect(
    KoreanAmount.opening(
      '차입금 10억원. 거치기간 60개월, 상환기간 240개월, 원리금균등상환. 연이율 1.5% 변동금리.',
      'KRW',
    ).loan,
  ).toMatchObject({
    graceMonths: 60,
    repaymentMonths: 240,
    repaymentMethod: 'annuity',
    interestRate: 1.5,
    rateType: 'variable',
  })
  const reverse = await gm.scenario(
    draft,
    '두 개의 개인사업자가 독립 경영합니다. 10억 대출은 농신보 대출입니다. 거치 5년 상환 20년, 원금균등 또는 원리금균등 중 확인 예정입니다. 현재 10억 정도의 부채가 있습니다.',
  )
  expect(reverse.financialFacts).toMatchObject({
    debt: 1000000000,
    loan: { name: '농신보 대출', graceMonths: 60, repaymentMonths: 240, repaymentMethod: 'undecided' },
  })
})

it.each(['equalPrincipal', 'annuity'] as const)(
  '%s 대출은 60개월간 고정이자만 부과하고 이후 240회 원금을 원장에 반영해 정확한 만기일에 종료한다',
  (method) => {
    let state = GameEngine.create(
      ScenarioSchema.parse({
        companyName: '고정금리 검증',
        industry: '서비스업',
        startDate: '2026-01-31',
        cash: 3000000000,
        debt: 1000000000,
        loanName: '농신보 대출',
        loanRateType: 'fixed',
        interestRate: 1.5,
        baseInterestRate: 11,
        loanTermBasis: 'afterGrace',
        graceMonths: 60,
        repaymentMonths: 240,
        repaymentMethod: method,
        employees: 0,
        monthlyRevenue: 0,
        rent: 0,
        fixedCosts: 0,
        equipment: 0,
      }),
      17,
    )
    expect(state.contracts[0]).toMatchObject({
      name: '농신보 대출',
      start: '2026-01-31',
      end: '2051-01-31',
      months: 300,
      grace: 60,
      rate: 1.5,
      rateType: 'fixed',
      method,
    })
    Array.from({ length: 301 }, (_, i) => i + 1).forEach((month) => {
      // Move the benchmark sharply in both directions: the signed fixed rate must continue to govern interest.
      state.economy.interest = month % 2 ? 0.1 : 30
      state = GameEngine.advance(state)
      if (month === 132) state = GameStateSchema.parse(JSON.parse(JSON.stringify(state)))
      if (month <= 60) expect(state.contracts[0].remaining).toBe(1000000000)
      if (month === 299) expect(state.contracts[0].remaining).toBeGreaterThan(0)
      if (month === 300)
        expect(state.contracts[0]).toMatchObject({ status: 'completed', remaining: 0, elapsed: 300 })
    })
    const principal = state.ledger.filter((t) => t.reference === 'opening-loan' && t.debit === 'debt')
    const accruals = state.ledger.filter((t) => t.reference === 'opening-loan' && t.debit === 'interest')
    expect(principal).toHaveLength(240)
    expect(principal[0].date).toBe(WorldClock.afterMonths('2026-01-31', 61))
    expect(principal.at(-1)?.date).toBe('2051-01-31')
    expect(principal.reduce((sum, t) => sum + t.amount, 0)).toBe(1e9)
    expect(accruals).toHaveLength(300)
    expect(accruals.slice(0, 61).every((t) => t.amount === 1250000)).toBe(true)
    const paidAt = new Map(principal.map((t) => [t.date, t.amount]))
    let openingBalance = 1e9,
      expectedInterest = 0
    accruals.forEach((t) => {
      expectedInterest += (openingBalance * 0.015) / 12
      openingBalance -= paidAt.get(t.date) ?? 0
    })
    expect(accruals.reduce((sum, t) => sum + t.amount, 0)).toBe(Math.round(expectedInterest))
    expect(state.accounts.debt).toBe(0)
    expect(new GeneralLedger(state, state.turn, state.date).audit()).toEqual(state.metrics)
  },
)

it('기존 저장의 거치 포함 만기와 기준금리에 연동되는 이자를 유지한다', () => {
  let game = GameEngine.create(
    ScenarioSchema.parse({
      companyName: '이전 계약',
      industry: '서비스업',
      cash: 10000000,
      debt: 1200000,
      baseInterestRate: 3,
      interestRate: 4,
      graceMonths: 6,
      repaymentMonths: 12,
    }),
    5,
  )
  delete game.contracts[0].rateType
  game = GameStateSchema.parse(JSON.parse(JSON.stringify(game)))
  expect(game.contracts[0]).toMatchObject({ months: 12, grace: 6, end: '2027-01-01' })
  game.economy.interest = 10
  const next = GameEngine.advance(game)
  expect(next.ledger.find((t) => t.debit === 'interest' && t.reference === 'opening-loan')?.amount).toBe(
    Math.round((1200000 * (4 + next.economy.interest - 3)) / 1200),
  )
})

it('두 사업자의 합계로 명시된 잔액을 개별 차입이나 다른 합산 항목과 구별한다', async () => {
  const people = ['김가람', '이하늘']
  const total = { debt: 1000000000, debtScope: 'combined' }
  ;[
    '농신보 대출 잔액은 두 사업자 합계 10억 원입니다.',
    '두 사업자의 대출 잔액 합계는 10억원입니다.',
    '두 사업자 합산 대출 잔액 10억원.',
    '대출 10억 원은 두 사업자의 합산 금액입니다.',
    '두 사업자 합계 10억원의 대출입니다.',
    '부채는 두 사업자가 합쳐 총 10억원입니다.',
  ].forEach((text) => expect(KoreanAmount.opening(text, 'KRW', people)).toMatchObject(total))
  ;[
    '두 사업자의 대출은 각각 10억원입니다.',
    '두 사업자 합산 자본금은 8억원, 농신보 대출은 10억원입니다.',
    '대출 10억원은 두 사업자 합계가 아니라 김가람 사업자 개인 대출입니다.',
    '두 사업자 합산 대출 10억원을 신청할 예정입니다.',
  ].forEach((text) => expect(KoreanAmount.opening(text, 'KRW', people).debtScope).toBeUndefined())
  const { value } = await new GameMaster().scenario(
    ScenarioCatalog.suggest('농업 및 축산업'),
    '대표자는 김가람 이하늘. 두 개의 개인사업자가 서로 독립 경영합니다. 현재 10억 정도 부채를 가지고 있는데 10억 대출은 농신보 대출이라 5년거치 20년 균등상환에 1.5% 고정 금리입니다. 농신보 대출 잔액은 두 사업자 합계 10억 원입니다.',
  )
  expect(value.openingAmounts).toMatchObject(total)
  expect(value).toMatchObject({ loanRateType: 'fixed', interestRate: 1.5, graceMonths: 60, repaymentMonths: 240 })
})

it('명시한 합산 대출을 원 단위로 배분하고 선택한 대표의 잔액만 원장과 계약에 기록한다', () => {
  const owners = ['김가람', '이하늘']
  const scenario = ScenarioSchema.parse({
    companyName: '들판', industry: '농업 및 축산업', legalForm: '개인사업자',
    businessOperators: owners, founder: owners[0], debt: 300000001,
    openingAmounts: { debtScope: 'combined', debt: 1000000000 },
    operatorBalances: { 김가람: { debt: 300000001 }, 이하늘: { debt: 699999999 } },
  })
  const books = owners.map((founder) => GameEngine.create({
    ...scenario, founder, debt: scenario.operatorBalances![founder].debt!,
  }, 3))
  expect(books.map((book) => book.contracts.find((c) => c.id === 'opening-loan')!.remaining)).toEqual([300000001, 699999999])
  expect(books.reduce((total, book) => total - book.accounts.debt, 0)).toBe(1000000000)
  expect(() => GameEngine.create({ ...scenario, operatorBalances: { 김가람: { debt: 300000001 } } })).toThrow('각 사업자')
  expect(() => GameEngine.create({ ...scenario, debt: 699999999 })).toThrow('장부 금액')
  expect(() => GameEngine.create({
    ...scenario, debt: 1000000000, operatorBalances: { 김가람: { debt: 1000000000 }, 이하늘: { debt: 1000000000 } },
  })).toThrow('합계')
  expect(() => GameEngine.create({ ...scenario, openingAmounts: { debt: 1000000000 }, operatorBalances: undefined })).not.toThrow()
})
