import { afterEach, describe, expect, it, vi } from 'vitest'
import { WorldBankSeries } from '../src/scenario/world-bank'
import { DesktopAI } from '../src/storage/desktop'
import { GameMaster, RemoteAIProvider } from '../src/ai'
import { ScenarioCatalog, industries } from '../src/scenario/catalog'
import { GameEngine } from '../src/domain/engine'

afterEach(() => vi.unstubAllGlobals())
describe('현실 자료와 경영 지시', () => {
  it('오프라인에서도 실제 세계은행 원자료의 값, 연도 및 원출처를 보존한다', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    const items = await WorldBankSeries.read('대한민국', '2025-01-01', undefined, 'live')
    expect(items).toHaveLength(2)
    const gdp = items.find((item) => item.field === 'growthRate')!
    expect(gdp).toMatchObject({ year: 2024, channel: 'snapshot', country: 'KOR', supported: true })
    expect(gdp.value).toBeCloseTo(2.00361101838986, 11)
    expect(gdp.source).toMatchObject({
      countryCode: 'KOR',
      date: '2024-12-31',
      estimated: false,
      value: gdp.value,
    })
    expect(gdp.source.source).toContain('api.worldbank.org')
    expect(await WorldBankSeries.read('NLD', '2025-01-01')).toEqual([])
    expect(await WorldBankSeries.read('대한민국', '2200-01-01')).toEqual([])
  })
  it('발표되지 않은 연도·다른 국가·전망치와 누락값을 배제하고 값 0을 반영한다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const indicator = url.includes('NY.GDP') ? 'NY.GDP.MKTP.KD.ZG' : 'FP.CPI.TOTL.ZG'
        const obs = {
          indicator: { id: indicator },
          countryiso3code: 'NLD',
          date: '2023',
          value: 0,
          obs_status: '',
        }
        return new Response(
          JSON.stringify([
            { sourceid: '2', lastupdated: '2024-11-02', pages: 1 },
            [
              { ...obs, date: '2025', value: 100 },
              { ...obs, countryiso3code: 'USA', value: 5 },
              { ...obs, date: '2024', value: null },
              { ...obs, date: '2024', value: 90, obs_status: 'F' },
              obs,
            ],
          ]),
        )
      }),
    )
    const items = await WorldBankSeries.read('NLD', '2025-07-01', undefined, 'live')
    expect(items.map((item) => [item.value, item.year, item.channel])).toEqual([
      [0, 2023, 'live'],
      [0, 2023, 'live'],
    ])
  })
  it('이름이 지정된 직원·공급 계약·지분·투자 자산에 지시를 연결한다', async () => {
    const gm = new GameMaster(),
      game = GameEngine.create(ScenarioCatalog.suggest(industries[0]), 18)
    const person = game.employees[0]
    expect((await gm.interpret(person.name + ' 연봉 5% 인상', game)).intent).toMatchObject({
      kind: 'delegate',
      targetId: person.id,
      amount: Math.round(person.annualSalary * 1.05),
    })
    expect((await gm.interpret(person.name + ' 스톡옵션 2% 부여', game)).intent).toMatchObject({
      kind: 'delegate',
      targetId: person.id,
      value: 2,
    })
    expect((await gm.interpret('설비 리스 계약 500만원', game)).intent).toMatchObject({
      kind: 'contract',
      targetId: 'lease',
      amount: 5000000,
    })
    expect((await gm.interpret('금융자산 2천만원 매도', game)).intent).toMatchObject({
      kind: 'investment',
      value: -1,
      amount: 20000000,
    })
    expect((await gm.interpret('“한빛투자”에 지분 3%를 1천만원에 양도', game)).intent).toMatchObject({
      kind: 'equity',
      targetId: '한빛투자',
      value: 3,
      amount: 10000000,
    })
    expect((await gm.interpret(game.competitors[0].name + ' 인수', game)).intent.targetId).toBe(
      game.competitors[0].id,
    )
  })
})

it('기기에 포함된 통계를 선택하면 외부 요청 없이 공표값을 읽는다', async () => {
  const network = vi.fn().mockRejectedValue(new Error('offline'))
  vi.stubGlobal('fetch', network)
  expect((await WorldBankSeries.read('KOR', '2025-07-01')).map((e) => e.channel)).toEqual([
    'snapshot',
    'snapshot',
  ])
  expect(network).not.toHaveBeenCalled()
})

it('자본금, 현금, 부채의 복합 금액을 독립적으로 해석하고 작성한 통화를 보존한다', async () => {
  const gm = new GameMaster(),
    draft = ScenarioCatalog.suggest(industries[1])
  const won = await gm.scenario(draft, '부산 제조업, 자본금 1억 5천만원, 현금 2천 5백만원, 부채 1천만원')
  expect(won.value).toMatchObject({
    capital: 150000000,
    cash: 25000000,
    debt: 10000000,
    currency: 'KRW',
  })
  draft.role = '투자자'
  draft.startDate = '2038-02-01'
  draft.employees = 7
  const euro = await gm.scenario(
    { ...draft, country: '프랑스', region: '파리', currency: 'EUR' },
    '프랑스 파리에서 자본금 5만 유로, 가용현금 3만 유로로 시작합니다.',
  )
  expect(euro.value).toMatchObject({
    capital: 50000,
    cash: 30000,
    role: '투자자',
    startDate: '2038-02-01',
    employees: 7,
    country: '프랑스',
    region: '파리',
    currency: 'EUR',
  })
  expect(
    (
      await gm.scenario(
        { ...draft, country: '캐나다', currency: 'CAD' },
        '캐나다에서 현금 35만 캐나다 달러로 시작합니다.',
      )
    ).value,
  ).toMatchObject({
    country: '캐나다',
    currency: 'CAD',
    cash: 350000,
  })
  const game = GameEngine.create(won.value, 22)
  await expect(gm.interpret('배당 -500만원', game)).rejects.toThrow('양수')
  expect((await gm.interpret('설비에 1억 2천5백만원 투자', game)).intent).toMatchObject({
    kind: 'asset',
    amount: 125000000,
  })
  expect((await gm.interpret('판매 가격 -7.5% 조정', game)).intent).toMatchObject({
    kind: 'price',
    value: -7.5,
  })
  await expect(gm.interpret('500달러 배당', game)).rejects.toThrow('시나리오 통화')
})

it('선택한 산업의 실제 조건과 관련 안건 A~F 선택지를 해석한다', async () => {
  const gm = new GameMaster(),
    draft = ScenarioCatalog.suggest(industries[1])
  const q = await gm.questions(draft, '구독 플랫폼 고객에게 납품합니다.')
  expect(q.value.some((v) => v.label === '월 구독 가격')).toBe(false)
  const state = GameEngine.create(draft, 22),
    event = state.events[0]
  const answer = await gm.interpret('이 안건의 A안을 선택해 주세요', state, event.id)
  expect(answer.intent).toEqual(event.options[0])
  const index = event.options.findIndex((option) => option.kind === 'information')
  const alreadyAsked = GameEngine.resolve(state, event.id, event.options[index])
  const repeated = await gm.interpret(String.fromCharCode(65 + index) + '안', alreadyAsked, event.id)
  expect(GameEngine.resolve(alreadyAsked, event.id, repeated.intent)).toBe(alreadyAsked)
  await expect(gm.interpret('A안', state, 'absent')).rejects.toThrow('결재 대기')
  await expect(gm.interpret('F안', state, event.id)).rejects.toThrow('선택지')
  await expect(gm.interpret('이 안건 B안에 10% 추가', state, event.id)).rejects.toThrow('조건을 변경')
})

it('지정한 안건의 원문과 통화를 외부 모델 입력에 제공하고 명시된 선택은 원안대로 처리한다', async () => {
  const gm = new GameMaster(new RemoteAIProvider({ provider: 'openai', model: 'offline-test' }))
  const state = GameEngine.create(ScenarioCatalog.suggest(industries[0], 'USD'), 18)
  const event = state.events[0]
  const complete = vi
    .spyOn(DesktopAI, 'complete')
    .mockResolvedValue(JSON.stringify({ kind: 'information', title: '관련 공급 조건 확인' }))
  try {
    const a = await gm.interpret('A안', state, event.id)
    expect(a.intent).toEqual(event.options[0])
    expect(complete).not.toHaveBeenCalled()
    await gm.interpret('이 안건의 공급 조건을 설명해 주세요', state, event.id)
    expect(JSON.parse(complete.mock.calls[0][3])).toMatchObject({
      currency: 'USD',
      selectedEvent: { id: event.id, options: event.options },
    })
  } finally {
    complete.mockRestore()
  }
})

it('해외 SaaS의 기본 단가·고객 획득비를 재계산하고 맞춤 제조·브리딩 업종의 지표를 제안한다', async () => {
  const gm = new GameMaster()
  const old = { ...ScenarioCatalog.suggest(industries[0], 'USD'), country: '미국', region: '뉴욕' }
  const result = await gm.scenario(old, '미국 뉴욕에서 SaaS 회사를 설립합니다.')
  await expect(gm.scenario(old, '초기 자본금은 1만 유로입니다.', ['currency'])).rejects.toThrow('통화')
  const factory = ScenarioCatalog.suggest(industries[1])
  expect(
    (await gm.scenario(factory, '구독 소프트웨어 고객에게 부품을 공급합니다.', ['industry'])).value
      .industrySettings,
  ).toHaveProperty('월 생산능력')
  expect(result.value.industrySettings).toMatchObject({ '월 구독 가격': 38, '고객 획득 비용': 113 })
  old.industrySettings['월 구독 가격'] = 27
  expect((await gm.scenario(old, '미국에서 설립')).value.industrySettings).toMatchObject({
    '월 구독 가격': 27,
    '고객 획득 비용': 113,
  })
  expect(ScenarioCatalog.suggest('브리딩센터').industrySettings).toHaveProperty('사육시설 수용 개체 수')
  expect(ScenarioCatalog.suggest('정밀 제조').industrySettings).toHaveProperty('월 생산능력')
})

it('모델 응답이 일부 필드만 채우면 기존 계약과 자본금을 보존하며 근거 없는 출처를 추가하지 않는다', async () => {
  const draft = ScenarioCatalog.suggest(industries[0], 'USD')
  draft.capital = 334477
  draft.openingContracts = [
    {
      kind: 'customer',
      name: '기존 계약',
      counterparty: '한빛 상사',
      start: '2025-06-01',
      end: '2026-12-01',
      amount: 7500,
      remaining: 4000,
      advance: 500,
      leaseAsset: 0,
    },
  ]
  const gm = new GameMaster({
    async generate() {
      return {
        companyName: '한빛',
        industry: draft.industry,
        sources: [
          {
            title: '허위 출처',
            source: '미확인',
            confidence: 100,
            estimated: false,
            date: draft.startDate,
          },
        ],
      }
    },
  })
  expect((await gm.scenario(draft, '회사명을 한빛으로')).value).toMatchObject({
    companyName: '한빛',
    currency: 'USD',
    capital: 334477,
    openingContracts: draft.openingContracts,
    sources: [],
  })
})

it('한 번의 장기 대출과 채용을 일반 운영 정책으로 바꾸지 않고 모호한 복수 금액을 거절한다', async () => {
  const gm = new GameMaster()
  const state = GameEngine.create(ScenarioCatalog.suggest(industries[0]), 5)
  expect((await gm.interpret('장기 대출 5천만원을 36개월 동안 받습니다', state)).intent).toMatchObject({
    kind: 'loan',
    amount: 50000000,
    duration: 36,
  })
  expect((await gm.interpret('개발자 2명 채용, 연봉 5천만원', state)).intent).toMatchObject({
    kind: 'hire',
    value: 2,
    amount: 50000000,
  })
  await expect(gm.interpret('대출 5천만원과 배당 1천만원', state)).rejects.toThrow('한 번에')
  await expect(gm.interpret('배당 100 CHF', state)).rejects.toThrow('시나리오 통화')
})

it('다른 나라를 서술해도 선택한 국가와 연결된 공표값을 보존한다', async () => {
  const draft = ScenarioCatalog.suggest(industries[0])
  const items = await WorldBankSeries.read('대한민국', draft.startDate, undefined, 'snapshot')
  items.forEach((item) => {
    draft[item.field] = item.value
    draft.sources.push(item.source)
  })
  const result = await new GameMaster().scenario(draft, '일본 도쿄에서 시작합니다')
  expect(result.value.country).toBe(draft.country)
  expect(result.value.sources).toEqual(draft.sources)
})

it('계약의 새 총액·증감액·만기 연장을 구분하고 대상을 특정할 수 없으면 재확인한다', async () => {
  let game = GameEngine.create(ScenarioCatalog.suggest(industries[1]), 19)
  game = GameEngine.decide(game, {
    id: 'order-nn',
    kind: 'contract',
    title: '한빛 납품 계약',
    amount: 60000000,
    duration: 12,
  })
  const contract = game.contracts.find((c) => c.id === 'order-nn')!
  const gm = new GameMaster()
  const set = await gm.interpret('한빛 납품 계약 금액을 2천만원으로 변경해 주세요', game)
  expect(set.intent).toMatchObject({ kind: 'contractChange', amount: 20000000, targetId: contract.id })
  expect(set.intent.duration).toBeUndefined()
  expect((await gm.interpret('한빛 납품 계약 금액을 2천만원 증액', game)).intent.amount).toBe(80000000)
  expect((await gm.interpret('한빛 납품 계약 금액을 2천만원으로 감액', game)).intent.amount).toBe(
    20000000,
  )
  expect((await gm.interpret('한빛 납품 계약 금액을 2천만원 감액', game)).intent.amount).toBe(40000000)
  expect(
    (await gm.interpret('한빛 납품 계약 금액 10% 감액, 만기 6개월 연장', game)).intent,
  ).toMatchObject({ amount: 54000000, duration: 6 })
  const extension = await gm.interpret('한빛 납품 계약을 2개월 연장', game)
  expect(extension.intent.duration).toBe(2)
  expect(extension.intent.amount).toBeUndefined()
  await expect(gm.interpret('계약을 2개월 연장', game)).rejects.toThrow('고유한 이름')
  await expect(gm.interpret('한빛 납품 계약 재협상', game)).rejects.toThrow('연장 개월 수')
  const remote = new GameMaster({
    async generate() {
      return {
        kind: 'contractChange',
        title: '계약 협의',
        amount: 9123456,
        duration: 4,
        targetId: 'wrong',
      }
    },
  })
  const guarded = (await remote.interpret('한빛 납품 계약 금액 300만원 추가 증액', game)).intent
  expect(guarded).toMatchObject({ amount: 63000000, targetId: contract.id })
  expect(guarded.duration).toBeUndefined()
  await expect(remote.interpret('그 계약 6개월 연장', game)).rejects.toThrow('고유한 이름')
  game = GameEngine.decide(game, {
    id: 'order-tt',
    kind: 'contract',
    title: '다른 납품 계약',
    amount: 3000000,
    duration: 6,
  })
  await expect(gm.interpret('고객사의 계약 3개월 연장', game)).rejects.toThrow('고유한 이름')
})

it('월 마케팅 예산만 금액으로 전달하고 한시적·연간·다른 정책 지출을 월 고정액으로 바꾸지 않는다', async () => {
  const gm = new GameMaster()
  const game = GameEngine.create(ScenarioCatalog.suggest(industries[0]), 22)
  expect(
    (await gm.interpret('매월 마케팅에 1천만원 투자하는 정책을 강도 30%로 시행', game)).intent,
  ).toMatchObject({ kind: 'policy', policy: 'marketing', amount: 10000000, value: 30 })
  expect((await gm.interpret('광고 월 예산 0원으로 조정', game)).intent.amount).toBe(0)
  await expect(gm.interpret('연간 마케팅 예산 1억원 투자', game)).rejects.toThrow('월별 금액')
  await expect(gm.interpret('한 번만 마케팅에 1천만원 지출', game)).rejects.toThrow('월별 금액')
  await expect(gm.interpret('3개월 동안 매월 마케팅 예산 1천만원', game)).rejects.toThrow('기간')
  await expect(gm.interpret('매월 복지 정책에 100만원 지출', game)).rejects.toThrow('월별 금액')
  expect((await gm.interpret('복지 정책 강도 30%로 설정', game)).intent).toMatchObject({
    kind: 'policy',
    policy: 'welfare',
    value: 30,
  })
  const remote = new GameMaster({
    async generate() {
      return { kind: 'policy', title: '마케팅', policy: 'marketing', amount: 30, duration: 6 }
    },
  })
  expect((await remote.interpret('마케팅 정책을 시행합니다', game)).intent).toMatchObject({
    kind: 'policy',
    policy: 'marketing',
  })
  expect((await remote.interpret('마케팅 정책을 시행합니다', game)).intent.amount).toBeUndefined()
})
