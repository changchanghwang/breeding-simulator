import { afterEach, expect, it, vi } from 'vitest'
import { ScenarioSchema, SourceSchema } from '../src/domain/schema'
import { EconomicBaseline } from '../src/scenario/economic-baseline'
import { WorldBankSeries } from '../src/scenario/world-bank'

afterEach(() => vi.unstubAllGlobals())

it('한국의 최신 공표값에 관측 기간, 비교 기준, 발표일과 원자료를 보존한다', () => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  const baseline = EconomicBaseline.at('대한민국', '2026-12-13', 'KRW')
  expect(baseline).toMatchObject({ growthRate: 3.5, inflation: 2.7, baseInterestRate: 3.25 })
  expect(baseline.exchangeRate).toBeCloseTo(1434.19 / 1.082, 9)
  expect(baseline.sources).toHaveLength(4)
  expect(baseline.sources).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        field: 'growthRate',
        date: '2026-09-30',
        period: '2026년 3분기',
        comparison: '전년 동기 대비 (%)',
        publishedAt: '2026-12-09',
        status: '잠정',
        source: expect.stringContaining('11067596'),
      }),
      expect.objectContaining({
        field: 'inflation',
        date: '2026-11-30',
        period: '2026년 11월',
        comparison: '전년 동월 대비 (%)',
        publishedAt: '2026-12-02',
        source: expect.stringContaining('448189'),
      }),
      expect.objectContaining({
        field: 'baseInterestRate',
        publishedAt: '2026-11-26',
        source: expect.stringContaining('11067084'),
      }),
      expect.objectContaining({
        field: 'exchangeRate',
        currencyPair: 'USD/KRW',
        comparison: '1 USD당 KRW',
        publishedAt: '2026-12-11',
        source: expect.stringContaining('20261211.pdf'),
      }),
    ]),
  )
  baseline.sources.forEach((source) => {
    expect(EconomicBaseline.owns(source)).toBe(true)
    expect(source.estimated).toBe(false)
    expect(SourceSchema.parse(source)).toEqual(source)
  })
  expect(request).not.toHaveBeenCalled()
})

it('지표별 실제 발표일에 맞추어 속보·잠정치와 기준금리를 전환한다', () => {
  expect(EconomicBaseline.at('KOR', '2026-12-08', 'KRW').growthRate).toBe(3.4)
  expect(EconomicBaseline.at('KR', '2026-12-09', 'KRW').growthRate).toBe(3.5)
  expect(EconomicBaseline.at('한국', '2026-12-01', 'KRW').inflation).toBe(2.8)
  expect(EconomicBaseline.at('대한민국', '2026-12-02', 'KRW').inflation).toBe(2.7)
  expect(EconomicBaseline.at('한국', '2026-11-25', 'KRW').baseInterestRate).toBe(3)
  expect(EconomicBaseline.at('한국', '2026-11-26', 'KRW').baseInterestRate).toBe(3.25)
  expect(EconomicBaseline.at('한국', '2026-02-03', 'KRW').sources).toContainEqual(
    expect.objectContaining({ field: 'inflation', date: '2026-01-31', value: 2, publishedAt: '2026-02-03' }),
  )
  expect(EconomicBaseline.at('한국', '2026-03-06', 'KRW').sources).toContainEqual(
    expect.objectContaining({ field: 'inflation', date: '2026-02-28', value: 2 }),
  )
  expect(EconomicBaseline.at('한국', '2025-04-24', 'KRW').growthRate).toBe(-0.1)
  expect(EconomicBaseline.at('한국', '2025-06-05', 'KRW').growthRate).toBe(0)
  expect(EconomicBaseline.at('한국', '2025-07-24', 'KRW').growthRate).toBe(0.5)
})

it('한국은행 공식 기준금리 계열을 쓰고 과거에 공표되지 않은 통계는 채우지 않는다', () => {
  const old = EconomicBaseline.at('한국', '2018-04-20', 'KRW')
  expect(old.baseInterestRate).toBe(1.5)
  expect(old.sources).toContainEqual(
    expect.objectContaining({
      field: 'baseInterestRate',
      date: '2017-11-30',
      source: expect.stringContaining('dataSeCd=01'),
    }),
  )
  expect(EconomicBaseline.at('한국', '2018-11-30', 'KRW').baseInterestRate).toBe(1.75)
  expect(old.growthRate).toBeUndefined()
  expect(old.inflation).toBeUndefined()
  expect(old.sources.every((source) => source.publishedAt! <= '2018-04-20')).toBe(true)
  expect(EconomicBaseline.at('한국', '2025-01-01', 'KRW')).toMatchObject({ growthRate: 1.5, inflation: 1.9 })
  expect(EconomicBaseline.at('한국', '1901-01-01', 'KRW')).toEqual({ sources: [] })
  expect(EconomicBaseline.at('한국', '2026-02-30', 'KRW')).toEqual({ sources: [] })
  expect(EconomicBaseline.at('한국', '2099-01-01', 'KRW')).toEqual(
    EconomicBaseline.at('한국', '2026-12-13', 'KRW'),
  )
})

it('선택한 통화의 공표 기준환율을 환산하고 같은 통화와 자료 누락을 구분한다', () => {
  expect(EconomicBaseline.at('대한민국', '2026-12-13', 'JPY').exchangeRate).toBeCloseTo(174.42 / 1.082, 9)
  expect(EconomicBaseline.at('대한민국', '2026-12-13', 'EUR').exchangeRate).toBeCloseTo(1 / 1.082, 9)
  expect(EconomicBaseline.at('가상의 국가', '2026-12-13', 'VND')).toEqual({ sources: [] })
  expect(EconomicBaseline.at('가상의 국가', '2026-12-13', 'USD')).toEqual({ sources: [], exchangeRate: 1 })
  expect(EconomicBaseline.at('가상의 국가', '1900-01-01', 'USD')).toEqual({ sources: [], exchangeRate: 1 })
  const prior = EconomicBaseline.at('대한민국', '2026-12-11', 'KRW').sources.find(
    (s) => s.field === 'exchangeRate',
  )
  expect(prior?.date).toBe('2026-12-10')
})

it('세계은행 연간 자료는 개정본 발행 전에는 열람만 가능하고 다른 나라의 기준금리를 재사용하지 않는다', async () => {
  const us = EconomicBaseline.at('미국', '2026-11-11', 'USD')
  expect(us.growthRate).toBeCloseTo(2.16138195623856, 10)
  expect(us.inflation).toBeCloseTo(2.94952520485207, 10)
  expect(us.sources).toContainEqual(
    expect.objectContaining({
      field: 'growthRate',
      countryCode: 'USA',
      period: '2025년 연간',
      publishedAt: '2026-11-11',
    }),
  )
  expect(us.baseInterestRate).toBeUndefined()
  expect(EconomicBaseline.at('미국', '2026-11-10', 'USD')).toEqual({ sources: [], exchangeRate: 1 })
  const old = await WorldBankSeries.read('대한민국', '2025-01-01')
  expect(old).toHaveLength(2)
  expect(
    old.every((row) => row.supported && !row.availableAtStart && row.source.publishedAt === '2026-11-11'),
  ).toBe(true)
  const published = await WorldBankSeries.read('미국', '2026-11-11')
  expect(published.every((row) => row.availableAtStart)).toBe(true)
  expect(published.map((row) => row.value)).toEqual([us.growthRate, us.inflation])
})

it('출처 확장 전 저장 형식은 기본값 주입 없이 다시 읽을 수 있다', () => {
  const old = {
    title: '직접 조사',
    source: '2024년 사업 계획',
    date: '2024-01-01',
    estimated: true,
    confidence: 60,
  }
  const parsed = SourceSchema.parse(old)
  expect(parsed).toEqual(old)
  expect(EconomicBaseline.owns(parsed)).toBe(false)
  const scenario = ScenarioSchema.parse({ companyName: '자료 테스트', industry: '제조업', sources: [old] })
  expect(scenario.sources).toEqual([old])
})
