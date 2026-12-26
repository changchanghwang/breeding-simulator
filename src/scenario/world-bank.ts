import { z } from 'zod'
import { ScenarioSchema, SourceSchema } from '../domain/schema'
import snapshot from './world-bank-snapshot.json'

const supported = [
  ['KOR', 'KR', '대한민국', '한국', 'South Korea', 'Korea'],
  ['USA', 'US', '미국', 'United States', 'America'],
  ['JPN', 'JP', '일본', 'Japan'],
  ['CHN', 'CN', '중국', 'China'],
  ['GBR', 'GB', '영국', 'United Kingdom', 'UK'],
  ['DEU', 'DE', '독일', 'Germany'],
  ['FRA', 'FR', '프랑스', 'France'],
  ['CAN', 'CA', '캐나다', 'Canada'],
  ['AUS', 'AU', '호주', '오스트레일리아', 'Australia'],
  ['IND', 'IN', '인도', 'India'],
  ['BRA', 'BR', '브라질', 'Brazil'],
  ['SGP', 'SG', '싱가포르', 'Singapore'],
  ['VNM', 'VN', '베트남', 'Vietnam'],
]
const indicators = [
  { id: 'NY.GDP.MKTP.KD.ZG', field: 'growthRate', label: '실질 GDP 성장률' },
  { id: 'FP.CPI.TOTL.ZG', field: 'inflation', label: '소비자물가 상승률' },
] as const
const responseSchema = z.tuple([
  z.object({ sourceid: z.literal('2'), lastupdated: z.iso.date(), pages: z.number().int().positive() }),
  z.array(
    z.object({
      indicator: z.object({ id: z.string() }),
      countryiso3code: z.string(),
      date: z.string().regex(/^\d{4}$/),
      value: z.number().nullable(),
      obs_status: z.string().optional(),
    }),
  ),
])
export type EconomicObservation = {
  field: 'growthRate' | 'inflation'
  label: string
  value: number
  year: number
  country: string
  channel: 'live' | 'snapshot'
  updated: string
  source: z.infer<typeof SourceSchema>
  availableAtStart: boolean
  supported: boolean
}
export class WorldBankSeries {
  static countryCode(name: string) {
    const key = name.trim().toUpperCase()
    return (
      supported.find((row) => row.some((n) => n.toUpperCase() === key))?.[0] ??
      (/^[A-Z]{3}$/.test(key) ? key : undefined)
    )
  }
  static async read(
    country: string,
    startDate: string,
    signal?: AbortSignal,
    preferred: EconomicObservation['channel'] = 'snapshot',
  ): Promise<EconomicObservation[]> {
    const code = this.countryCode(country)
    if (!code) throw new Error('국가 입력란에 국가명 또는 ISO 3자리 코드(예: NLD)를 입력해 주세요.')
    if (!ScenarioSchema.shape.startDate.safeParse(startDate).success)
      throw new Error('유효한 시작일을 입력해 주세요.')
    const year = Number(startDate.slice(0, 4)) - 1
    if (year < 1960) throw new Error('세계은행의 연간 시계열은 1960년 이후부터 조회할 수 있습니다.')
    const stop = new AbortController()
    const onAbort = () => stop.abort()
    if (signal?.aborted) stop.abort()
    signal?.addEventListener('abort', onAbort, { once: true })
    const timer = setTimeout(() => stop.abort(), 6500)
    try {
      return (
        await Promise.all(
          indicators.map(async (indicator) => {
            const base =
              'https://api.worldbank.org/v2/country/' +
              code +
              '/indicator/' +
              indicator.id +
              '?format=json&date=' +
              String(year - 4) +
              ':' +
              String(year) +
              '&per_page=100'
            let value: number | undefined,
              observationYear = 0,
              updated = '',
              retrievedAt = '',
              estimated = false
            let channel: EconomicObservation['channel'] = 'live',
              source = base
            if (preferred === 'live')
              try {
                let page = 1
                do {
                  const response = await fetch(page === 1 ? base : base + '&page=' + page, {
                    credentials: 'omit',
                    referrerPolicy: 'no-referrer',
                    signal: stop.signal,
                  })
                  if (!response.ok) throw new Error()
                  const [metadata, rows] = responseSchema.parse(await response.json())
                  const records = rows.filter(
                    (row) =>
                      row.countryiso3code === code &&
                      row.indicator.id === indicator.id &&
                      row.value !== null &&
                      !['F', 'FORECAST'].includes((row.obs_status ?? '').toUpperCase()),
                  )
                  const row = records
                    .filter((row) => Number(row.date) <= year && Number(row.date) >= year - 4)
                    .sort((a, b) => Number(b.date) - Number(a.date))[0]
                  if (row && row.value !== null) {
                    value = row.value
                    observationYear = Number(row.date)
                    updated = metadata.lastupdated
                    retrievedAt = new Date().toISOString().slice(0, 10)
                    estimated = (row.obs_status ?? '').toUpperCase() === 'E'
                    break
                  }
                  if (page >= metadata.pages || page >= 3 || rows.some((row) => Number(row.date) < year))
                    break
                  page++
                } while (!stop.signal.aborted)
              } catch {
                /* The bundled copy retains WDI publication and observation dates for offline access. */
              }
            if (signal?.aborted) throw new DOMException('취소됨', 'AbortError')
            if (value === undefined) {
              const archive = snapshot[indicator.id]
              const series = (archive.values as Record<string, Record<string, number>>)[code] ?? {}
              const match = Object.entries(series)
                .filter(([date]) => Number(date) <= year && Number(date) >= year - 4)
                .sort(([a], [b]) => Number(b) - Number(a))[0]
              if (!match) return []
              observationYear = Number(match[0])
              value = match[1]
              updated = archive.updated
              retrievedAt = archive.retrieved
              source = archive.source
              channel = 'snapshot'
            }
            return [
              {
                field: indicator.field,
                label: indicator.label,
                value,
                year: observationYear,
                country: code,
                channel,
                updated,
                availableAtStart: updated <= startDate,
                supported: ScenarioSchema.shape[indicator.field].safeParse(value).success,
                source: SourceSchema.parse({
                  title: code + ' ' + indicator.label + ' (' + observationYear + '년, ' + value + '%)',
                  source,
                  date: observationYear + '-12-31',
                  period: observationYear + '년 연간',
                  comparison: '전년 대비 (%)',
                  publishedAt: updated,
                  status: estimated ? '공표 추정치' : '공표 개정본',
                  confidence: 100,
                  estimated,
                  field: indicator.field,
                  value,
                  dataset: 'World Bank · World Development Indicators · ' + indicator.id,
                  countryCode: code,
                  retrievedAt,
                }),
              },
            ] satisfies EconomicObservation[]
          }),
        )
      ).flat()
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    }
  }
}
