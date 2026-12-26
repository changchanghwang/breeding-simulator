import { ScenarioSchema, type Scenario } from '../domain/schema'
import korean from './korean-statistics.json'
import fx from './ecb-reference-rates.json'
import wdi from './world-bank-snapshot.json'
import { WorldBankSeries } from './world-bank'

type Source = Scenario['sources'][number]
type Field = NonNullable<Source['field']>
type Baseline = Partial<Pick<Scenario, Field>> & { sources: Source[] }
const checked = '2026-12-13'
const fixings: Record<string, Record<string, number>> = fx
const fixingDates = Object.keys(fixings).sort()
const officialRates = 'https://www.bok.or.kr/portal/singl/baseRate/list.do?dataSeCd=01&menuNo=200643'

export class EconomicBaseline {
  static owns(source: Source) {
    return source.origin === 'official-baseline'
  }

  /** The start date is the latest date permitted for historical information. */
  static at(country: string, startDate: string, currency: string): Baseline {
    const result: Baseline = { sources: [] }
    if (!ScenarioSchema.shape.startDate.safeParse(startDate).success) return result
    const asOf = startDate < checked ? startDate : checked
    const code = WorldBankSeries.countryCode(country)
    const candidates: Source[] = []
    if (code === 'KOR') {
      const gdp = korean.gdp.findLast((row) => row.published <= asOf)
      if (gdp) {
        const quarter = Math.ceil(Number(gdp.date.slice(5, 7)) / 3)
        candidates.push({
          title: '한국 실질 GDP 성장률',
          dataset: '한국은행 · 국민소득',
          source:
            gdp.source ?? 'https://www.bok.or.kr/portal/bbs/B0000501/view.do?menuNo=201264&nttId=' + gdp.id,
          field: 'growthRate',
          value: gdp.value,
          countryCode: code,
          date: gdp.date,
          publishedAt: gdp.published,
          period: gdp.date.slice(0, 4) + '년 ' + quarter + '분기',
          comparison: '전년 동기 대비 (%)',
          status: gdp.status,
          estimated: false,
          confidence: 100,
          retrievedAt: checked,
        })
      }
      const cpi = korean.cpi.findLast((row) => row.published <= asOf)
      if (cpi)
        candidates.push({
          title: '한국 소비자물가 상승률',
          dataset: (cpi.published < '2025-10-01' ? '통계청' : '국가데이터처') + ' · 소비자물가동향',
          source:
            cpi.source ?? 'https://mods.go.kr/board.es?act=view&bid=213&mid=a10301040100&list_no=' + cpi.id,
          field: 'inflation',
          value: cpi.value,
          countryCode: code,
          date: cpi.date,
          publishedAt: cpi.published,
          period: cpi.date.slice(0, 4) + '년 ' + Number(cpi.date.slice(5, 7)) + '월',
          comparison: '전년 동월 대비 (%)',
          status: '공표',
          estimated: false,
          confidence: 100,
          retrievedAt: checked,
        })
      const rate = korean.rate.findLast((row) => row.date <= asOf)
      if (rate)
        candidates.push({
          title: '한국은행 기준금리',
          dataset: '한국은행 · 통화정책방향',
          source:
            rate.date === '2026-11-26'
              ? 'https://www.bok.or.kr/portal/bbs/P0000559/view.do?menuNo=200690&nttId=11067084'
              : officialRates,
          field: 'baseInterestRate',
          value: rate.value,
          countryCode: code,
          date: rate.date,
          publishedAt: rate.date,
          period: rate.date + ' 변경',
          comparison: '연율 (%)',
          status: '정책 결정',
          estimated: false,
          confidence: 100,
          retrievedAt: checked,
        })
    }
    // The WDI archive provides a revision date for the whole dataset. An older year's
    // observation in this archive cannot establish what was known before that revision.
    if (code) {
      const indicators = [
        ['growthRate', 'NY.GDP.MKTP.KD.ZG', '실질 GDP 성장률'],
        ['inflation', 'FP.CPI.TOTL.ZG', '소비자물가 상승률'],
      ] as const
      indicators.forEach(([field, id, label]) => {
        if (candidates.some((s) => s.field === field)) return
        const archive = wdi[id]
        if (archive.updated > asOf) return
        const series = (archive.values as Record<string, Record<string, number>>)[code]
        if (!series) return
        const year = Object.keys(series)
          .sort()
          .findLast((y) => y + '-12-31' <= asOf)
        if (!year || !ScenarioSchema.shape[field].safeParse(series[year]).success) return
        candidates.push({
          title: code + ' ' + label,
          dataset: 'World Bank · World Development Indicators · ' + id,
          source:
            'https://api.worldbank.org/v2/country/' + code + '/indicator/' + id + '?format=json&date=' + year,
          field,
          value: series[year],
          countryCode: code,
          date: year + '-12-31',
          publishedAt: archive.updated,
          period: year + '년 연간',
          comparison: '전년 대비 (%)',
          status: '공표 개정본',
          estimated: false,
          confidence: 100,
          retrievedAt: archive.retrieved,
        })
      })
    }

    // Use a prior publication day across time zones. An ECB afternoon fixing can become
    // public after midnight in Korea. Daily recent and historical month-end fixings carry
    // their actual dates rather than being presented as rates on the simulation date.
    const fixingDate = fixingDates.findLast((d) => d < startDate && d <= asOf)
    const fixing = fixingDate ? fixings[fixingDate] : undefined
    const quote = currency.trim().toUpperCase()
    if (quote === 'USD') {
      result.exchangeRate = 1
    } else if (fixing && fixingDate && (quote === 'EUR' || Object.hasOwn(fixing, quote))) {
      const value = (quote === 'EUR' ? 1 : fixing[quote]) / fixing.USD
      candidates.push({
        title: '달러당 ' + quote + ' 참고환율',
        dataset: '유럽중앙은행 · 유로 기준 참고환율',
        source:
          fixingDate < '2026-01-01'
            ? 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist.xml'
            : 'https://www.ecb.europa.eu/stats/exchange/eurofxref/shared/pdf/' +
              fixingDate.slice(0, 4) +
              '/' +
              fixingDate.slice(5, 7) +
              '/' +
              fixingDate.replaceAll('-', '') +
              '.pdf',
        field: 'exchangeRate',
        currencyPair: 'USD/' + quote,
        value,
        date: fixingDate,
        publishedAt: fixingDate,
        period: fixingDate + ' 고시',
        comparison: '1 USD당 ' + quote,
        status: '공표 환율로 계산',
        estimated: false,
        confidence: 100,
        retrievedAt: checked,
      })
    }
    candidates.forEach((source) => {
      if (source.field && source.value !== undefined) result[source.field] = source.value
      result.sources.push({ ...source, origin: 'official-baseline' })
    })
    return result
  }
}
