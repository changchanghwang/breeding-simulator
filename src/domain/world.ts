import type { GameState, Scenario } from './schema'

export class WorldClock {
  static afterMonths(date: string, months: number, anchor = Number(date.slice(-2))) {
    const next = new Date(date + 'T00:00:00Z')
    next.setUTCDate(1)
    next.setUTCMonth(next.getUTCMonth() + months + 1, 0)
    next.setUTCDate(Math.min(anchor, next.getUTCDate()))
    return next.toISOString().slice(0, 10)
  }

  static elapsedMonths(start: string, end: string) {
    if (end <= start) return 0
    let months =
      (Number(end.slice(0, 4)) - Number(start.slice(0, 4))) * 12 +
      Number(end.slice(5, 7)) -
      Number(start.slice(5, 7))
    if (WorldClock.afterMonths(start, months) > end) months--
    const anniversary = Date.parse(WorldClock.afterMonths(start, months))
    const following = Date.parse(WorldClock.afterMonths(start, months + 1))
    return months + (Date.parse(end) - anniversary) / (following - anniversary)
  }

  static next(state: GameState) {
    const calendar = new Date(state.date + 'T00:00:00Z')
    const { timeUnit, startDate } = state.scenario
    if (timeUnit === 'month' || timeUnit === 'quarter') {
      const months = timeUnit === 'month' ? 1 : 3
      return {
        date: WorldClock.afterMonths(state.date, months, Number(startDate.slice(-2))),
        months,
      }
    }
    const days = timeUnit === 'week' ? 7 : 1
    calendar.setUTCDate(calendar.getUTCDate() + days)
    const date = calendar.toISOString().slice(0, 10)
    return {
      date,
      months:
        WorldClock.elapsedMonths(startDate, date) - WorldClock.elapsedMonths(startDate, state.date),
    }
  }
}

export class WorldRandom {
  constructor(private state: Pick<GameState, 'randomState'>) {}
  sample() {
    this.state.randomState = (Math.imul(this.state.randomState, 1664525) + 1013904223) >>> 0
    return this.state.randomState / 4294967296
  }
  between(min: number, max: number) {
    return min + (max - min) * this.sample()
  }
  occurs(monthlyProbability: number, months: number) {
    return this.sample() < WorldRandom.probability(monthlyProbability, months)
  }
  static probability(monthlyProbability: number, months: number) {
    return 1 - Math.pow(1 - Math.min(1, Math.max(0, monthlyProbability)), months)
  }
}

export class Industry {
  readonly segment:
    'software' | 'factory' | 'farm' | 'research' | 'finance' | 'commerce' | 'service'
  readonly numericSettings: Record<string, number>
  constructor(
    readonly name: string,
    settings: Scenario['industrySettings'],
  ) {
    this.segment = /소프트|SaaS|saas|구독|software|플랫폼/i.test(name)
      ? 'software'
      : /제조|공장|manufact/i.test(name)
        ? 'factory'
        : /농업|축산|브리딩|농축산|farm|앵무|농장/i.test(name)
          ? 'farm'
          : /연구|research/i.test(name)
            ? 'research'
            : /금융|투자|financ/i.test(name)
              ? 'finance'
              : /유통|커머스|retail/i.test(name)
                ? 'commerce'
                : 'service'
    this.numericSettings = Object.fromEntries(
      Object.entries(settings).flatMap(([key, raw]) => {
        const numeric = typeof raw === 'number' ? raw : Number(raw.replace(/[,\s%]/g, ''))
        return Number.isFinite(numeric) ? [[key, numeric]] : []
      }),
    )
  }
  operatingValue(pattern: RegExp, fallback: number) {
    const item = Object.entries(this.numericSettings).find(([key]) => pattern.test(key))
    return item ? Math.max(0, item[1]) : fallback
  }
  get tangible() {
    return ['factory', 'farm', 'commerce'].includes(this.segment)
  }
  get elasticity() {
    return {
      software: 1.05,
      factory: 0.82,
      farm: 0.68,
      research: 0.45,
      finance: 0.72,
      commerce: 1.48,
      service: 0.93,
    }[this.segment]
  }
  get seasonality() {
    return {
      software: 0.025,
      factory: 0.065,
      farm: 0.18,
      research: 0.025,
      finance: 0.045,
      commerce: 0.16,
      service: 0.065,
    }[this.segment]
  }
  get collection() {
    return {
      software: 0.84,
      factory: 0.55,
      farm: 0.72,
      research: 0.44,
      finance: 0.66,
      commerce: 0.93,
      service: 0.68,
    }[this.segment]
  }
  indicators(
    revenue: number,
    clients: number,
    use: number,
    cost: number,
    employees: number,
    months: number,
  ): Record<string, number> {
    const monthly = revenue / Math.max(0.001, months)
    switch (this.segment) {
      case 'software':
        return {
          구독자: Math.round(clients),
          MRR: Math.round(monthly),
          ARR: Math.round(monthly * 12),
          '월 이탈률 (%)': this.operatingValue(/이탈|churn/i, 2.4),
          CAC: Math.round(
            this.operatingValue(/고객 획득 비용|cac/i, (cost * 0.12) / Math.max(1, clients * 0.06)),
          ),
          LTV: Math.round(
            (monthly - cost / months) /
              Math.max(1, clients) /
              Math.max(0.001, this.operatingValue(/이탈률|churn/i, 2.4) / 100),
          ),
          '인프라 비용': Math.round(cost * 0.32),
        }
      case 'farm':
        return {
          '사육·재배 단위': Math.round(clients),
          '시설 수용률 (%)': Math.round(use * 100),
          '건강 지수': Math.max(30, Math.round(98 - Math.max(0, use - 0.75) * 25)),
          '성장주기 (월)': this.operatingValue(
            /성장.*개월|번식.*월|cycle/i,
            this.operatingValue(/성장.*일/, 180) / 30,
          ),
          '사육·재배비': cost,
        }
      case 'factory':
        return {
          '가동률 (%)': Math.round(use * 100),
          '불량률 (%)':
            Math.round((this.operatingValue(/불량률/, 2) + Math.max(0, use - 0.8) * 12) * 10) / 10,
          '납기 (일)': Math.round(this.operatingValue(/조달 기간/, 12) + use * 7),
          원재료비: cost,
        }
      case 'commerce':
        return {
          '주문 건수': Math.round(clients),
          객단가: Math.round(revenue / Math.max(1, clients)),
          물류비: Math.round(cost * 0.14),
        }
      case 'research':
        return {
          '연구 인력': employees,
          '연구비 집행액': cost,
          '연구과제 활용률 (%)': Math.round(use * 100),
        }
      case 'finance':
        return {
          '운용 고객': Math.round(clients),
          '기간 수수료 수입': revenue,
          '운영 위험 지수': Math.round(30 + use * 15),
        }
      default:
        return {
          '가동률 (%)': Math.round(use * 100),
          '고객 수': Math.round(clients),
          '인당 매출': Math.round(revenue / Math.max(1, employees)),
        }
    }
  }
}

export class Market {
  constructor(
    readonly state: GameState,
    readonly random: WorldRandom,
  ) {}
  evolve(months: number, date: string) {
    const { scenario: s, economy: e, competitors } = this.state
    const benchmark = s.baseInterestRate ?? s.interestRate
    const volatility = (0.08 + s.uncertainty / 100) * Math.sqrt(months)
    const shock = this.random.between(-1, 1) * volatility
    const convergence = 1 - Math.exp(-months / 12)
    e.growth = Math.max(
      -18,
      Math.min(
        20,
        e.growth +
          (s.growthRate - e.growth) * convergence +
          shock -
          (e.interest - benchmark) * 0.04 * months,
      ),
    )
    e.inflation = Math.max(
      -6,
      Math.min(
        24,
        e.inflation +
          (s.inflation - e.inflation) * convergence +
          (e.materials - 100) * 0.003 * months +
          shock * 0.5,
      ),
    )
    e.interest = Math.max(
      0.05,
      Math.min(
        35,
        e.interest + (benchmark + (e.inflation - s.inflation) * 0.45 - e.interest) * convergence,
      ),
    )
    e.unemployment = Math.max(
      1,
      Math.min(
        35,
        e.unemployment + (4 - (e.growth - s.growthRate) * 0.42 - e.unemployment) * convergence,
      ),
    )
    e.confidence = Math.min(
      100,
      Math.max(
        5,
        55 + e.growth * 2 - e.unemployment * 0.6 - (e.interest - benchmark) * 1.5 + shock * 3,
      ),
    )
    e.wageGrowth = e.inflation + 0.6 + Math.max(0, 5 - e.unemployment) * 0.35
    e.materials = Math.min(
      250,
      Math.max(42, e.materials + (100 - e.materials) * convergence + shock * 4),
    )
    e.energy = Math.min(
      280,
      Math.max(
        40,
        e.energy + (100 - e.energy) * convergence + this.random.between(-3, 3) * volatility,
      ),
    )
    e.exchangeRate = s.currency === 'USD'
      ? 1
      : Math.max(
          0.000001,
          e.exchangeRate * (1 + (e.interest - benchmark) * 0.00025 * months + shock * 0.003),
        )
    e.marketGrowth = s.industryGrowth * 0.67 + e.growth * 0.33 - (e.interest - benchmark) * 0.18
    e.marketSize = Math.min(
      2e15,
      Math.max(
        100,
        e.marketSize * Math.pow(1 + Math.max(-0.45, e.marketGrowth / 100), months / 12),
      ),
    )
    const industry = new Industry(s.industry, s.industrySettings)
    e.seasonality =
      1 + Math.sin(((Number(date.slice(5, 7)) - 1) * Math.PI) / 6) * industry.seasonality
    e.demand =
      Math.min(
        2.25,
        Math.max(
          0.38,
          0.78 + e.confidence * 0.004 + (e.growth - s.growthRate) * 0.015 + shock * 0.04,
        ),
      ) * e.seasonality
    e.supply = Math.min(1.2, Math.max(0.5, 1 + (100 - e.materials) * 0.002 + shock * 0.035))
    competitors
      .filter((company) => company.status === 'active')
      .forEach((company) => {
        const position = company.cash / Math.max(1, e.marketSize)
        const playerPresence = this.state.divisions.reduce((sum, d) => sum + d.share, 0)
        const reactiveDiscount =
          playerPresence > 10 &&
          this.state.priceIndex < company.priceIndex * 0.95 &&
          this.random.occurs(0.08, months)
        const action = reactiveDiscount ? 0.37 : this.random.sample()
        if (reactiveDiscount || this.random.occurs(0.22, months)) {
          if (position < 0.014 || action < 0.22) {
            company.strategy = '원가 절감'
            company.priceIndex = Math.min(1.65, company.priceIndex * 1.015)
            company.financing = Math.max(1, company.financing - 1)
          } else if (action < 0.55) {
            company.strategy = '가격 경쟁'
            company.priceIndex = Math.max(0.6, company.priceIndex * 0.977)
          } else if (action < 0.8) {
            company.strategy = '기술 투자'
            company.technology = Math.min(99, company.technology + 1.3)
          } else {
            company.strategy = '시장 확대'
            company.brand = Math.min(99, company.brand + 1.4)
          }
        }
        const rivalSales = ((e.marketSize * company.share) / 100) * e.demand * months
        const margin =
          0.055 +
          (company.priceIndex - 1) * 0.32 +
          company.technology * 0.00045 -
          (company.strategy === '기술 투자' ? 0.08 : 0) +
          this.random.between(-0.11, 0.07)
        company.cash = Math.min(1e15, Math.max(0, Math.round(company.cash + rivalSales * margin)))
        if (company.cash === 0) {
          company.status = 'failed'
          company.share = 0
        } else
          company.share = Math.max(
            0.1,
            Math.min(
              34,
              company.share +
                ((1 - company.priceIndex) * 0.28 +
                  (company.brand - 50) * 0.001 +
                  this.random.between(-0.12, 0.12)) *
                  months,
            ),
          )
      })
    const active = competitors.filter((c) => c.status === 'active')
    if (active.length < 8 && this.random.occurs((100 - e.entryBarrier) / 4000, months)) {
      const ordinal = competitors.length + 1
      competitors.push({
        id: `rival-${ordinal}`,
        name: `신흥 ${s.industry} ${ordinal}사`,
        cash: Math.round(e.marketSize * 0.038),
        share: 1,
        brand: 18,
        technology: 45,
        priceIndex: 0.92,
        strategy: '시장 진입',
        personality: '도전형',
        financing: 35,
        status: 'active',
        business: s.industry,
      })
    }
    if (active.length >= 3 && this.random.occurs(0.009, months)) {
      const sorted = [...active].sort((a, b) => b.cash - a.cash)
      const buyer = sorted[0],
        seller = sorted[sorted.length - 1]
      if (buyer.cash > seller.cash * 3 && seller.share < 8) {
        buyer.cash -= Math.round(seller.cash * 1.5)
        buyer.share = Math.min(60, buyer.share + seller.share)
        buyer.strategy = '경쟁사 인수'
        seller.share = 0
        seller.status = 'acquired'
      }
    }
    const combined = competitors.reduce((sum, c) => sum + c.share, 0)
    if (combined > 94)
      competitors.forEach((c) => {
        c.share *= 94 / combined
      })
  }
}
