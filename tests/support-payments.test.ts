import { describe, expect, it } from 'vitest'
import { GameEngine, GeneralLedger, GameStateSchema, ScenarioSchema } from '../src/domain'
import { SupportPayments, SupportSchedulesSchema } from '../src/domain/support-payments'
import { WorldClock } from '../src/domain/world'

const names = ['이솔봄', '박가람']
const story = [
  '내년 2월부터 육성지원자금으로 3년동안 첫 1년은 110씩, 2년차엔 105, 3년차엔 85씩 지급합니다.',
  '솔빛시에서 3년이 지나면 2년동안 매월 100씩 추가로 지원합니다. 이솔봄 박가람 둘다 각각 받습니다.',
].join('\n')
const base = ScenarioSchema.parse({
  companyName: '솔바람',
  industry: '서비스업',
  startDate: '2026-12-14',
  currency: 'KRW',
  founder: names[0],
  businessOperators: names,
  legalForm: '개인사업자',
  cash: 1000000000,
  capital: 1000000000,
  monthlyRevenue: 0,
  fixedCosts: 0,
  rent: 0,
  employees: 0,
  equipment: 0,
})
const supportSchedules = SupportPayments.fromStory(story, base)

describe('정기 지원금', () => {
  it('두 대표의 육성·지자체 지급 조건을 4개 구간으로 분해하고 예정액을 개시 계정에서 제외한다', () => {
    expect(
      supportSchedules.map((s) => [
        s.program,
        s.firstPayment,
        s.months,
        s.monthlyAmount,
        s.recipients,
        s.account,
      ]),
    ).toEqual([
      ['육성지원자금', '2027-02-01', 12, 1100000, names, 'personal'],
      ['육성지원자금', '2028-02-01', 12, 1050000, names, 'personal'],
      ['육성지원자금', '2029-02-01', 12, 850000, names, 'personal'],
      ['솔빛시 지원금', '2030-02-01', 24, 1000000, names, 'personal'],
    ])
    expect(supportSchedules.reduce((sum, row) => sum + row.months * row.monthlyAmount, 0)).toBe(
      60000000,
    )
    const game = GameEngine.create({ ...base, supportSchedules }, 1)
    expect(game.supportReceipts ?? []).toEqual([])
    expect(game.accounts.restrictedCash).toBe(0)
    expect(game.accounts.grantLiability).toBe(0)
  })

  it('독립 사업자의 5년 지급분은 해당 대표 개인계정에만 기록되고 동일한 회사 재무를 유지한다', () => {
    names.forEach((founder) => {
      const scenario = { ...base, founder, timeUnit: 'quarter' as const }
      let g = GameEngine.create({ ...scenario, supportSchedules }, 17),
        without = GameEngine.create(scenario, 17)
      Array.from({ length: 22 }).forEach((_, i) => {
        const input = { requestId: '분기-' + i }
        g = GameEngine.advance(g, input)
        without = GameEngine.advance(without, input)
        expect(g.accounts).toEqual(without.accounts)
        expect(GameEngine.advance(g, input)).toBe(g)
      })
      expect(g.supportReceipts).toHaveLength(60)
      expect(
        g.supportReceipts!.every((row) => row.recipient === founder && row.account === 'personal'),
      ).toBe(true)
      expect(g.supportReceipts!.reduce((sum, row) => sum + row.amount, 0)).toBe(60000000)
      expect(g.supportReceipts!.at(-1)?.date).toBe('2032-01-01')
      expect(g.ledger.filter((line) => line.reference.startsWith('support-payment:'))).toEqual([])
      expect(GameStateSchema.parse(JSON.parse(JSON.stringify(g))).supportReceipts).toEqual(
        g.supportReceipts,
      )
      new GeneralLedger(g, g.turn, g.date).audit()
    })
  })

  it('확인한 수령 계좌를 모든 구간에 적용해 독립 사업자별로 60회씩 기장한다', () => {
    const confirmed =
      story +
      '\n농장 시설은 2개입니다. 두 대표가 독립적으로 운영합니다.\n육성지원자금과 솔빛시 지원금은 두 사람이 각각 매월 각 사업자 계좌로 받습니다.'
    const schedules = SupportPayments.fromStory(confirmed, base)
    expect(schedules).toEqual(
      supportSchedules.map((row) => ({ ...row, account: 'business', sourceAccount: 'business' })),
    )
    names.forEach((founder) => {
      let game = GameEngine.create(
        { ...base, founder, timeUnit: 'quarter', supportSchedules: schedules },
        17,
      )
      Array.from({ length: 22 }).forEach(() => {
        game = GameEngine.advance(game)
      })
      const receipts = game.supportReceipts ?? []
      const entries = game.ledger.filter((line) => line.reference.startsWith('support-payment:'))
      expect(receipts).toHaveLength(60)
      expect(
        receipts.every(
          (receipt) => receipt.recipient === founder && receipt.account === 'business',
        ),
      ).toBe(true)
      expect(entries).toHaveLength(60)
      expect(entries.reduce((sum, entry) => sum + entry.amount, 0)).toBe(60000000)
      expect(
        entries.every(
          (entry) => entry.debit === 'restrictedCash' && entry.credit === 'grantLiability',
        ),
      ).toBe(true)
      expect(game.accounts.restrictedCash).toBe(60000000)
      expect(game.accounts.grantLiability).toBe(-60000000)
      new GeneralLedger(game, game.turn, game.date).audit()
    })
  })

  it('다른 거래의 계좌와 수령인이 전이되지 않고, 약정에 특정된 수령인·구간만 적용한다', () => {
    expect(SupportPayments.fromStory(story + ' 대출은 사업자 계좌로 받습니다.', base)).toEqual(
      supportSchedules,
    )
    const city = SupportPayments.fromStory(
      story + ' 솔빛시 지원금은 개인사업자 명의 계좌로 받습니다.',
      base,
    )
    expect(city.map((row) => row.account)).toEqual(['personal', 'personal', 'personal', 'business'])
    const tier = SupportPayments.fromStory(
      story + ' 육성지원자금 2년차는 사업용 계좌로 받고, 3년차는 개인 통장으로 받습니다.',
      base,
    )
    expect(tier.map((row) => row.account)).toEqual(['personal', 'business', 'personal', 'personal'])
    const separated = SupportPayments.fromStory(
      story + ' 지원금은 이솔봄은 사업자 계좌로, 박가람은 개인 계좌로 받습니다.',
      base,
    )
    expect(
      separated.filter((row) => row.recipients.includes(names[0])).map((row) => row.account),
    ).toEqual(Array(4).fill('business'))
    expect(
      separated.filter((row) => row.recipients.includes(names[1])).map((row) => row.account),
    ).toEqual(Array(4).fill('personal'))
    expect(new Set(separated.map((row) => row.id)).size).toBe(8)
    const oneAccount = SupportPayments.fromStory(
      story.replace('이솔봄 박가람 둘다', '두 대표가') +
        ' 솔빛시 지원금은 이솔봄만 개인사업자의 계좌로 받습니다.',
      base,
    )
    expect(oneAccount.filter((row) => row.program === '솔빛시 지원금')).toMatchObject([
      { account: 'business', recipients: [names[0]] },
      { account: 'personal', recipients: [names[1]] },
    ])
  })

  it('원문에 쓴 계좌와 검토 중 선택한 계좌를 분리하고 구버전에는 출처 표시를 추가하지 않는다', () => {
    expect(
      SupportSchedulesSchema.parse(supportSchedules).every(
        (row) => !Object.hasOwn(row, 'sourceAccount'),
      ),
    ).toBe(true)
    const explicit = SupportPayments.fromStory(
      story + ' 솔빛시 지원금은 이솔봄만 개인 계좌로 받습니다.',
      base,
    ).filter((row) => row.program === '솔빛시 지원금')
    expect(explicit.map((row) => [row.recipients, row.account, row.sourceAccount])).toEqual([
      [[names[0]], 'personal', 'personal'],
      [[names[1]], 'personal', undefined],
    ])
    expect(explicit[0].id).not.toBe(explicit[1].id)
    expect(
      SupportSchedulesSchema.parse([{ ...explicit[0], account: 'business' }])[0],
    ).toMatchObject({
      account: 'business',
      sourceAccount: 'personal',
    })
  })

  it.each(['day', 'week', 'month', 'quarter'] as const)(
    '%s 턴에서도 실제 월말에 지급하며 29일 뒤에 31일 기준을 회복한다',
    (timeUnit) => {
      const schedule = {
        ...supportSchedules[0],
        firstPayment: '2028-01-31',
        months: 3,
        monthlyAmount: 95000,
        account: 'business' as const,
      }
      let game = GameEngine.create(
        { ...base, startDate: '2028-01-30', timeUnit, supportSchedules: [schedule] },
        4,
      )
      while (game.date < '2028-04-01') game = GameEngine.advance(game)
      const dates = ['2028-01-31', '2028-02-29', '2028-03-31']
      expect(game.supportReceipts!.map((row) => row.date)).toEqual(dates)
      const entries = game.ledger.filter((row) => row.reference.startsWith('support-payment:'))
      expect(entries.map((row) => row.date)).toEqual(dates)
      expect(entries.map((row) => row.amount)).toEqual([95000, 95000, 95000])
      expect(game.accounts.restrictedCash).toBe(285000)
      expect(game.accounts.grantLiability).toBe(-285000)
      expect(game.accounts.cash).toBe(base.cash)
      new GeneralLedger(game, game.turn, game.date).audit()
    },
  )

  it('개시일 당일 회차만 처리하며 기존 기초 보조금·대표별 신분과 중복되지 않는다', () => {
    const schedule = {
      ...supportSchedules[0],
      firstPayment: '2026-10-14',
      months: 5,
      account: 'business' as const,
    }
    let g = GameEngine.create(
      { ...base, businessOperators: undefined, grant: 25000, supportSchedules: [schedule] },
      4,
    )
    expect(g.supportReceipts!.map((r) => [r.recipient, r.date])).toEqual([
      [names[0], base.startDate],
      [names[1], base.startDate],
    ])
    expect(g.accounts.restrictedCash).toBe(2225000)
    const first = JSON.parse(JSON.stringify(g))
    SupportPayments.settle(g, g.date)
    expect(g).toEqual(first)
    g = GameEngine.advance(g)
    expect(g.supportReceipts!.map((r) => r.date)).toEqual([
      base.startDate,
      base.startDate,
      '2027-01-14',
      '2027-01-14',
    ])
    new GeneralLedger(g, g.turn, g.date).audit()
    const archived = GameStateSchema.parse(JSON.parse(JSON.stringify(g)))
    archived.supportReceipts!.pop()
    expect(() => new GeneralLedger(archived, archived.turn, archived.date).audit()).toThrow('누락')
    const repeated = structuredClone(g)
    repeated.supportReceipts!.push({ ...repeated.supportReceipts![0] })
    expect(() => new GeneralLedger(repeated, repeated.turn, repeated.date).audit()).toThrow(
      '일치하지',
    )
  })

  it('명시된 화폐 단위·공표 이후 날짜를 보존하고 잘못된 날짜·중복 수혜자·불명확한 조건을 걸러낸다', () => {
    const single = { ...base, businessOperators: undefined }
    const plain = '육성지원금은 2028년 2월 29일부터 2개월 동안 매월 110원 지급합니다.'
    expect(SupportPayments.fromStory(plain, single)).toMatchObject([
      { firstPayment: '2028-02-29', monthlyAmount: 110, months: 2, recipients: [base.founder] },
    ])
    expect(
      SupportPayments.fromStory(plain.replace('110원', '110천 원'), single)[0].monthlyAmount,
    ).toBe(110000)
    expect(SupportPayments.fromStory(plain.replace('2028', '2027'), single)).toEqual([])
    expect(SupportPayments.fromStory(plain, { ...single, currency: 'USD' })).toEqual([])
    expect(SupportPayments.fromStory(plain.replace('110원', '110달러'), single)).toEqual([])
    expect(SupportPayments.fromStory(plain, base)).toEqual([])
    expect(SupportPayments.fromStory(story.replace('3년차엔 85씩', '지급 중단'), base)).toEqual([])
    expect(
      SupportSchedulesSchema.safeParse([
        { ...supportSchedules[0], recipients: [names[0], names[0]] },
      ]).success,
    ).toBe(false)
    expect(
      SupportSchedulesSchema.safeParse([supportSchedules[0], supportSchedules[0]]).success,
    ).toBe(false)
    expect(WorldClock.afterMonths(supportSchedules[3].firstPayment, 23)).toBe('2032-01-01')
  })
})
