import {
  EventProposalSchema,
  ActorActionSchema,
  GameStateSchema,
  IntentSchema,
  ScenarioSchema,
  type GameState,
  type Intent,
  type Scenario,
  type TurnInput,
} from './schema'
import { GeneralLedger } from './ledger'
import { OpeningContracts } from './opening-contracts'
import { SupportPayments } from './support-payments'
import { Husbandry } from './husbandry'
import { IncidentDesk, OperatingCycle, Workforce } from './operations'
import { Industry, Market, WorldClock, WorldRandom } from './world'

export class GameEngine {
  static create(
    input: Scenario | Pick<Scenario, 'companyName' | 'industry'>,
    seed = crypto.getRandomValues(new Uint32Array(1))[0],
  ): GameState {
    const s = ScenarioSchema.parse(input)
    if (
      s.businessOperators &&
      (!s.businessOperators.includes(s.founder) || s.legalForm !== '개인사업자' || s.cofounders.trim())
    )
      throw new Error('독립 사업자를 운영할 때는 해당 개인사업자의 대표자를 지정해 주세요.')
    if (s.openingAmounts?.debtScope === 'combined') {
      const operators = s.businessOperators ?? []
      const allocations = operators.map((name) => s.operatorBalances?.[name]?.debt)
      if (operators.length < 2 || new Set(operators).size !== operators.length || allocations.some((balance) => balance === undefined))
        throw new Error('합산 대출을 부담하는 각 사업자와 장부별 잔액을 지정해 주세요.')
      if (allocations.reduce<number>((sum, balance) => sum + (balance ?? 0), 0) !== s.openingAmounts.debt ||
          s.operatorBalances?.[s.founder]?.debt !== s.debt)
        throw new Error('사업자별 대출 잔액의 합계와 현재 사업자의 장부 금액을 확인해 주세요.')
    }
    if (s.businessOperators) {
      if (s.operatingPlans) s.operatingPlans = s.operatingPlans.filter((plan) => plan.owner === s.founder)
      if (s.operatorProfiles)
        s.operatorProfiles = Object.fromEntries(Object.entries(s.operatorProfiles).filter(([person]) => person === s.founder))
    }
    if (s.foundedDate && s.foundedDate > s.startDate)
      throw new Error('기업 설립일이 시작일보다 늦습니다.')
    if (!Number.isSafeInteger(seed)) throw new Error('시드가 올바르지 않습니다.')
    const industry = new Industry(s.industry, s.industrySettings)
    const climateBias = /침체|위기|불황/.test(s.economicClimate)
      ? -2.5
      : /성장|호황/.test(s.economicClimate)
        ? 1.5
        : /회복/.test(s.economicClimate)
          ? 0.7
          : 0
    const base = s.monthlyRevenue
    // Translate non-monetary throughput into sales capacity at the opening product mix.
    const initialPopulation =
      s.initialAnimals.length || industry.operatingValue(/^개체 수$|^가축 수$/, 0)
    const capacityFactor =
      industry.segment === 'factory'
        ? industry.operatingValue(/월 생산능력/, Math.max(1, s.employees * 150)) /
          Math.max(1, s.employees * 150) /
          Math.max(0.1, industry.operatingValue(/설비 가동률/, 75) / 100)
        : industry.segment === 'farm'
          ? ((initialPopulation > 0
              ? industry.operatingValue(/사육시설 수용/, Math.max(1, initialPopulation)) /
                Math.max(1, initialPopulation)
              : industry.operatingValue(/시설 수용 규모/, 400) / 400) *
              3) /
            Math.max(
              0.5,
              industry.operatingValue(
                /성장 주기.*개월/,
                industry.operatingValue(/성장 주기.*일/, 90) / 30,
              ),
            )
          : industry.segment === 'service'
            ? industry.operatingValue(/월 서비스 용량/, 120) / 100
            : 1.3
    const physicalCapacity = industry.operatingValue(
      /매출 생산능력|월간 매출 한도/i,
      base * capacityFactor,
    )
    const initial: Omit<GameState, 'metrics'> = {
      version: 1,
      annualRevenueBasis: 'calendar-year',
      id: crypto.randomUUID(),
      scenario: s,
      turn: 0,
      date: s.startDate,
      seed: seed >>> 0,
      randomState: seed >>> 0,
      status: 'operating',
      distressMonths: 0,
      founderShare: 100,
      priceIndex: 1,
      brand: /선도|선두|대기업|지배적/.test(s.marketPosition)
        ? 78
        : /성장|중견|기존/.test(s.marketPosition)
          ? 59
          : 44,
      quality: 54,
      capacity: Math.max(1, physicalCapacity),
      monthlyBase: base,
      customerBase: s.customers,
      economy: {
        growth: s.growthRate,
        inflation: s.inflation,
        interest: s.baseInterestRate ?? s.interestRate,
        exchangeRate: s.currency === 'USD' ? 1 : s.exchangeRate,
        unemployment: Math.max(1, 4 - climateBias * 0.3),
        wageGrowth: s.inflation + 1,
        confidence: 55 + climateBias * 3,
        energy: s.priceLevel,
        materials: s.priceLevel,
        demand: 1,
        supply: 1,
        marketSize: Math.max(100, base * (11 + (100 - s.competition) * 0.11)),
        marketGrowth: s.industryGrowth,
        seasonality: 1,
        substitution: s.competition * 0.8,
        entryBarrier: s.marketMaturity * 0.7,
      },
      accounts: GeneralLedger.openingAccounts(),
      facilities: [],
      animals: [],
      feedback: [],
      shareholders: [],
      ledger: [],
      employees: [],
      competitors: [],
      divisions: [
        {
          id: 'division-1',
          name: s.industry,
          industry: s.industry,
          industrySettings: { ...s.industrySettings },
          revenue: 0,
          directCost: 0,
          payroll: 0,
          overhead: 0,
          profit: 0,
          capacity: Math.max(1, physicalCapacity),
          share: 0,
          risk: s.uncertainty,
          headcount: 0,
          metrics: {},
        },
      ],
      projects: [],
      contracts: [],
      policies: [],
      events: [],
      decisions: [],
      reports: [],
      requests: [],
    }
    const g = initial as GameState
    const r = new WorldRandom(g),
      journal = new GeneralLedger(g, 0, s.startDate)
    const employeePool = new Workforce(g, r)
    Array.from({ length: Math.max(s.staff.length, s.employees) }).forEach((_, i) =>
      employeePool.enroll(s.staff[i]),
    )
    const delegated = /위임|분권|팀장|자율/.test(s.authority)
    if (delegated && g.employees.length >= 2) {
      const manager = g.employees.find((p) => /팀장|임원|부장/.test(p.role)) ?? g.employees[0]
      if (!/팀장|임원|부장/.test(manager.role)) manager.role = '사업부 팀장'
      g.employees
        .filter((p) => p.id !== manager.id)
        .forEach((p) => {
          p.managerId = manager.id
        })
    }
    g.divisions[0].headcount = g.employees.length
    new Husbandry(g, r).establish(g.divisions[0], s.initialAnimals)
    const names = ['노스라인', '오름파트너스', '포레스트랩', '브릭스', '미드웨이']
    const strategies = ['운영 효율화', '기술 투자', '고객 유지', '가격 경쟁', '시장 확대']
    Array.from({ length: Math.min(5, Math.max(2, Math.round(2 + s.competition / 40))) }).forEach(
      (_, i) => {
        g.competitors.push({
          id: `rival-${i + 1}`,
          name: names[i],
          cash: Math.round(g.economy.marketSize * r.between(0.09, 0.35)),
          share: r.between(5, 13),
          brand: r.between(36, 76),
          technology: r.between(38, 77),
          priceIndex: r.between(0.92, 1.12),
          strategy: strategies[i],
          personality: ['신중형', '도전형', '분석형'][i % 3],
          financing: r.between(40, 75),
          status: 'active',
          business: s.industry,
        })
      },
    )
    const assets = [
      'cash',
      'financialAssets',
      'inventory',
      'land',
      'buildings',
      'equipment',
      'intangibles',
    ] as const
    assets.forEach((account) =>
      journal.post(
        '개시 자산 장부 인계',
        account,
        'openingEarnings',
        s[account],
        'opening',
        'opening',
      ),
    )
    // Working capital is the initial customer receivable tranche in addition to immediately available cash.
    journal.post(
      '인수한 운전자본 채권',
      'receivables',
      'openingEarnings',
      s.workingCapital,
      'opening',
      'opening',
    )
    journal.post('납입자본금 인계', 'openingEarnings', 'equity', s.capital, 'opening', 'opening')
    journal.post('기초 차입금 인계', 'openingEarnings', 'debt', s.debt, 'opening', 'opening')
    journal.post(
      '용도 제한 보조금 수령',
      'restrictedCash',
      'grantLiability',
      s.grant,
      'grant',
      'opening',
    )
    journal.post(
      '기초 외부 투자 유입',
      'cash',
      'equity',
      s.initialInvestment,
      'investors',
      'opening',
    )
    const declaredShare = s.ownership.match(/(?:창업자|대표|본인|founder)\s*(\d+(?:\.\d+)?)\s*%/i)
    g.founderShare =
      Math.max(0, Math.min(100, Number(declaredShare?.[1] ?? 100))) *
      (s.initialInvestment ? s.capital / Math.max(1, s.capital + s.initialInvestment) : 1)
    const priorFounderFraction = Math.max(0, Math.min(100, Number(declaredShare?.[1] ?? 100))) / 100
    const fundingTotal = s.capital + s.initialInvestment
    const initialInvestorStake = fundingTotal ? (s.initialInvestment / fundingTotal) * 100 : 0
    g.shareholders.push({
      id: 'shareholder-founder',
      name: s.founder || '창업자',
      share: g.founderShare,
      paidIn: Math.round(s.capital * priorFounderFraction),
      dividends: 0,
      privateProceeds: 0,
    })
    const otherFounders = Math.max(0, 100 - g.founderShare - initialInvestorStake)
    if (otherFounders > 1e-8)
      g.shareholders.push({
        id: 'shareholder-cofounders',
        name: s.cofounders || '기타 창업 주주',
        share: otherFounders,
        paidIn: s.capital - g.shareholders[0].paidIn,
        dividends: 0,
        privateProceeds: 0,
      })
    if (initialInvestorStake > 0)
      g.shareholders.push({
        id: 'shareholder-opening-investor',
        name: '초기 외부 투자자',
        share: initialInvestorStake,
        paidIn: s.initialInvestment,
        dividends: 0,
        privateProceeds: 0,
      })
    if (s.debt > 0) {
      if (s.repaymentMethod === 'undecided')
        throw new Error('대출의 원금균등 또는 원리금균등 상환 방식을 선택해 주세요.')
      const totalMonths = s.repaymentMonths + (s.loanTermBasis === 'afterGrace' ? s.graceMonths : 0)
      g.contracts.push({
        id: 'opening-loan',
        name: s.loanName ?? '초기 금융기관 대출',
        kind: 'loan',
        start: g.date,
        end: WorldClock.afterMonths(g.date, totalMonths),
        amount: s.debt,
        remaining: s.debt,
        rate: s.interestRate,
        rateType: s.loanRateType ?? 'variable',
        benchmarkAtSigning: g.economy.interest,
        grace: Math.min(s.graceMonths, totalMonths),
        months: totalMonths,
        elapsed: 0,
        lastPaid: 0,
        method: s.repaymentMethod,
        interval: s.repaymentInterval,
        status: 'active',
        counterparty: '주거래 은행',
      })
    }
    s.initialContracts.forEach((name, i) => {
      const amount = Math.round(s.monthlyRevenue * 0.12) * 6
      g.contracts.push({
        id: `opening-contract-${i + 1}`,
        name,
        kind: 'customer',
        start: g.date,
        end: WorldClock.afterMonths(g.date, 6),
        amount,
        remaining: amount,
        rate: 0,
        grace: 0,
        months: 6,
        elapsed: 0,
        lastPaid: 0,
        method: 'bullet',
        interval: 1,
        status: 'active',
        counterparty: '초기 계약 거래처',
      })
    })
    OpeningContracts.register(g)
    SupportPayments.settle(g, g.date)
    g.metrics = journal.statements()
    new IncidentDesk(g).publish(
      {
        title: '첫 운영 계획 검토',
        description: `${s.companyName}의 초기 자원과 ${s.industry} 시장 조건을 검토하고 우선순위를 정해 주세요.`,
        category: 'opportunity',
        severity: 'info',
        duration: 2,
      },
      'engine',
      '기업 운영 개시',
    )
    new IncidentDesk(g).reviewOperatingPlans()
    g.reports.push({
      id: 'report-0',
      turn: 0,
      date: g.date,
      startDate: g.date,
      headline: '기업 운영 개시',
      summary: `${s.companyName}의 경영을 시작합니다. · ${s.region}`.slice(0, 800),
      metrics: { ...g.metrics },
      drivers: s.goals.map((goal) => '주요 목표 · ' + goal),
      risks: ['초기 조건은 시나리오 설정에 따릅니다.'],
      events: g.events.map((e) => e.id),
    })
    return GameStateSchema.parse(g)
  }

  static statements(state: GameState) {
    return new GeneralLedger(state, state.turn, state.date).statements()
  }

  static advance(state: GameState, input: TurnInput = {}): GameState {
    if (input.requestId && state.requests.includes(input.requestId)) return state
    if (state.status === 'bankrupt')
      throw new Error('지급불능 상태입니다. 경영 지시에서 구조조정을 먼저 진행해 주세요.')
    const requestId = input.requestId ?? `close-${state.turn + 1}`
    if (requestId.length > 180 || !requestId.trim())
      throw new Error('턴 요청 식별자가 올바르지 않습니다.')
    const g = structuredClone(state),
      r = new WorldRandom(g),
      next = WorldClock.next(g)
    const previous = g.date
    g.annualRevenueBasis = 'calendar-year'
    g.turn += 1
    g.date = next.date
    // Market shocks use their own chronological stream; processing a staff proposal cannot
    // silently reroll the next period's world economy.
    const marketRandom = new WorldRandom({
      randomState: (g.seed ^ Math.imul(g.turn, 0x9e3779b9)) >>> 0,
    })
    new Market(g, marketRandom).evolve(next.months, g.date)
    SupportPayments.settle(g, previous)
    const cycle = new OperatingCycle(g, r, next.months)
    cycle.projects()
    new Husbandry(g, r).advance(next.months)
    const { utilization } = cycle.salesAndCosts()
    const desk = new IncidentDesk(g)
    const actorAction = ActorActionSchema.safeParse(input.actorAction)
    if (actorAction.success) desk.stakeholder(actorAction.data, r, next.months)
    const checked = EventProposalSchema.safeParse(input.event)
    const lastTitles = g.events.slice(-3).map((e) => e.title)
    // Event descriptions carry no ledger operations, and risk exposure controls whether a proposal materializes.
    const relevant =
      checked.success &&
      !lastTitles.includes(checked.data.title) &&
      (checked.data.category !== 'people' || g.employees.some((p) => p.status === 'active')) &&
      (checked.data.category !== 'research' ||
        g.projects.some((p) => p.kind === 'research') ||
        /연구|기술|소프트|SaaS/.test(g.scenario.industry))
    if (
      relevant &&
      checked.success &&
      r.occurs(0.18 + 0.008 * g.scenario.eventFrequency, next.months)
    ) {
      const severity =
        checked.data.severity === 'critical' && !r.occurs(0.17, next.months)
          ? 'warning'
          : checked.data.severity
      desk.publish(
        { ...checked.data, severity },
        'ai',
        '시장·조직 상태와 시나리오 조건에 따른 제안',
        'world',
        {
          probability: WorldRandom.probability(
            0.18 + 0.008 * g.scenario.eventFrequency,
            next.months,
          ),
          probabilityBasis:
            '적합성 검증을 통과한 AI 사건 제안의 기간 내 채택 확률 · 심각도는 별도 판정',
          exposure: `사건 빈도 ${g.scenario.eventFrequency}/100`,
        },
      )
    } else desk.generate(r, next.months)
    g.metrics = cycle.ledger.statements()
    cycle.assessSolvency()
    desk.delegateRoutineWork()
    desk.reviewOperatingPlans()
    const currentEvents = g.events.filter((event) => event.turn === g.turn)
    const salient = currentEvents.find((event) => event.severity === 'critical') ?? currentEvents[0]
    const drivers = [
      `판매 가격 지수 ${g.priceIndex.toFixed(2)} · 시장 수요 지수 ${g.economy.demand.toFixed(2)}`,
      `운영 역량 사용률 ${Math.round(utilization * 100)}%`,
      `유효 계약 ${g.contracts.filter((c) => c.status === 'active').length}건`,
    ]
    if (g.scenario.reportDetail === '상세')
      drivers.push(
        `경쟁사 ${g.competitors.filter((c) => c.status === 'active').length}개 · 시장 성장률 ${g.economy.marketGrowth.toFixed(1)}%`,
        `이자 비용 ${g.metrics.interest.toLocaleString('ko-KR')} ${g.scenario.currency}`,
      )
    if (g.scenario.reportDetail === '요약') drivers.splice(1)
    const risks = [
      ...(g.metrics.cashFlow < 0
        ? ['현금 순유출 · 매출채권 회수와 지출 일정을 확인해 주세요.']
        : []),
      ...(utilization > 0.96 ? ['생산·서비스 제공 역량이 수요의 상한으로 작용하고 있습니다.'] : []),
      ...currentEvents.filter((item) => item.severity !== 'info').map((item) => item.title),
    ]
    const summary =
      typeof input.report === 'string' && input.report.trim()
        ? input.report.trim().slice(0, 780)
        : `${g.scenario.companyName}의 이번 기간 영업손익은 ${Math.round(g.metrics.operatingProfit).toLocaleString('ko-KR')} ${g.scenario.currency}입니다. ${g.metrics.cashFlow < 0 ? '현금 순유출이 발생했습니다.' : '영업과 자본 거래를 반영한 현금 잔액을 확인했습니다.'}`
    g.reports.push({
      id: `report-${g.turn}`,
      turn: g.turn,
      startDate: previous,
      date: g.date,
      headline:
        salient?.title ?? (g.metrics.operatingProfit >= 0 ? '정기 운영 결산' : '운영 손익 점검'),
      summary,
      metrics: { ...g.metrics },
      events: currentEvents.map((item) => item.id),
      drivers,
      risks,
    })
    g.requests.push(requestId)
    return g
  }

  static prepareIntent(state: GameState, raw: Intent): Intent {
    const intent = IntentSchema.parse(raw)
    const amendment =
      intent.kind === 'project' && state.projects.some((project) => project.id === intent.targetId)
    const termKinds = ['project', 'asset', 'hire', 'research', 'expansion', 'contract', 'loan']
    if (
      intent.duration !== undefined &&
      !termKinds.includes(intent.kind) &&
      intent.kind !== 'contractChange'
    )
      throw new Error('이 지시에는 기간을 지정할 수 없습니다.')
    if (
      intent.amount !== undefined &&
      ['price', 'hold', 'information', 'restructure'].includes(intent.kind)
    )
      throw new Error('이 지시에는 금액을 지정할 수 없습니다.')
    if (intent.kind === 'policy' && intent.amount !== undefined && intent.policy !== 'marketing')
      throw new Error('월간 현금 예산은 마케팅 정책에 지정할 수 있습니다.')
    if (intent.policy !== undefined && intent.kind !== 'policy')
      throw new Error('정책 유형은 지속 정책에만 지정할 수 있습니다.')
    if (
      intent.value !== undefined &&
      !['price', 'policy', 'hire', 'delegate', 'equity', 'investment'].includes(intent.kind) &&
      !(amendment && intent.value === 1)
    )
      throw new Error('이 지시에는 별도 비율 또는 개수를 지정할 수 없습니다.')
    if (
      intent.kind === 'investment' &&
      intent.value !== undefined &&
      ![-1, 1].includes(intent.value)
    )
      throw new Error('금융자산 지시는 매수 또는 매도와 거래 금액을 지정해 주세요.')
    if (
      intent.targetId &&
      [
        'loan',
        'dividend',
        'investment',
        'price',
        'policy',
        'hold',
        'restructure',
        'information',
      ].includes(intent.kind)
    )
      throw new Error('이 지시는 회사 전체에 적용되며 별도 대상은 지정할 수 없습니다.')
    if (
      intent.kind === 'contract' &&
      intent.targetId &&
      !['customer', 'supplier', 'lease'].includes(intent.targetId)
    )
      throw new Error('고객·공급·리스 중 계약 유형을 선택해 주세요.')
    if (
      intent.targetId &&
      ['hire', 'asset', 'research', 'project'].includes(intent.kind) &&
      !amendment &&
      !state.divisions.some((d) => d.id === intent.targetId) &&
      !state.employees.some((p) => p.id === intent.targetId && p.status === 'active')
    )
      throw new Error('프로젝트 대상 사업부 또는 재직 담당자를 찾을 수 없습니다.')
    if (!amendment) {
      if (intent.kind === 'hire') {
        intent.amount ??= state.scenario.annualSalary
        intent.value ??= 1
      } else if (
        [
          'project',
          'asset',
          'research',
          'expansion',
          'contract',
          'loan',
          'equity',
          'dividend',
          'investment',
          'acquisition',
        ].includes(intent.kind)
      ) {
        intent.amount ??= Math.round(Math.max(1, state.monthlyBase * 0.2))
      }
      if (termKinds.includes(intent.kind)) intent.duration ??= 3
    }
    if (intent.kind === 'price') intent.value ??= -3
    if (intent.kind === 'policy') {
      intent.policy ??= 'efficiency'
      const active = state.policies.find((p) => p.kind === intent.policy)
      intent.value ??= active?.intensity ?? 55
      if (intent.amount === undefined && active?.monthlyBudget !== undefined)
        intent.amount = active.monthlyBudget
    }
    if (intent.kind === 'equity' && (!intent.targetId || intent.targetId === 'company'))
      intent.value ??= 100
    return intent
  }

  static decide(state: GameState, raw: Intent): GameState {
    if (state.decisions.some((entry) => entry.id === raw?.id)) return state
    const intent = this.prepareIntent(state, raw)
    if (intent.kind === 'planReview')
      throw new Error('운영 계획은 해당 확인 안건에서 처리해 주세요.')
    if (intent.reviewQuantity !== undefined || intent.reviewMonth || intent.reviewAction)
      throw new Error('운영 계획 확인에만 적용할 수 있는 값입니다.')
    if (
      (intent.ownerId !== undefined ||
        intent.prerequisiteId !== undefined ||
        intent.completionCriteria !== undefined) &&
      !['hire', 'project', 'research', 'expansion', 'asset'].includes(intent.kind)
    )
      throw new Error('프로젝트 지시에만 담당자·선행조건·완료 기준을 지정할 수 있습니다.')
    if (intent.industrySettings && intent.kind !== 'expansion')
      throw new Error('산업별 운영 가정은 사업 확장 시에만 적용할 수 있습니다.')
    if (
      state.status === 'bankrupt' &&
      !['restructure', 'information', 'hold'].includes(intent.kind)
    )
      throw new Error('구조조정안을 먼저 제출해 주세요.')
    const g = structuredClone(state),
      s = g.scenario,
      journal = new GeneralLedger(g, g.turn + 1, g.date)
    const amount = intent.amount ?? 0
    if (g.shareholders.length === 0) {
      g.shareholders.push({
        id: 'shareholder-founder',
        name: s.founder || '창업자',
        share: g.founderShare,
        paidIn: 0,
        dividends: 0,
        privateProceeds: 0,
      })
      if (g.founderShare < 100)
        g.shareholders.push({
          id: 'legacy-investors',
          name: '기존 투자자',
          share: 100 - g.founderShare,
          paidIn: 0,
          dividends: 0,
          privateProceeds: 0,
        })
    }
    const scarceHiring = intent.kind === 'hire' && /부족|과열|인력난|경색/.test(s.hiringMarket)
    const duration = (intent.duration ?? 0) + (scarceHiring ? 1 : 0)
    const positiveBudget = [
      'loan',
      'equity',
      'dividend',
      'investment',
      'contract',
      'asset',
      'acquisition',
      'hire',
    ].includes(intent.kind)
    if (positiveBudget && amount <= 0) throw new Error('0보다 큰 금액을 입력해 주세요.')
    let outcome = '현 상태를 유지합니다.'
    let actorId = intent.targetId ?? s.founder
    switch (intent.kind) {
      case 'price': {
        const change = intent.value ?? -3
        if (change < -40 || change > 60)
          throw new Error('한 번에 적용할 가격 조정 범위는 -40%부터 +60%입니다.')
        g.priceIndex = Math.max(0.25, Math.min(4, g.priceIndex * (1 + change / 100)))
        outcome = `가격 지수를 ${g.priceIndex.toFixed(2)}로 조정했습니다. 실제 판매량은 다음 영업 기간에 결정됩니다.`
        break
      }
      case 'hire':
      case 'asset':
      case 'research':
      case 'project':
      case 'expansion': {
        const assignee = intent.ownerId
          ? g.employees.find((person) => person.id === intent.ownerId && person.status === 'active')
          : undefined
        if (intent.ownerId && !assignee)
          throw new Error('지정한 프로젝트 담당자가 재직 중이지 않습니다.')
        const existing =
          intent.kind === 'project' && intent.targetId
            ? g.projects.find((p) => p.id === intent.targetId)
            : undefined
        if (existing && !['active', 'delayed'].includes(existing.status))
          throw new Error('종료한 프로젝트는 변경할 수 없습니다.')
        const affectedId = existing?.id ?? intent.id
        if (intent.prerequisiteId) {
          const chain = new Set([affectedId])
          let current: string | undefined = intent.prerequisiteId
          while (current) {
            if (chain.has(current)) throw new Error('프로젝트 선행조건이 순환합니다.')
            chain.add(current)
            const prerequisite = g.projects.find((p) => p.id === current)
            if (!prerequisite || prerequisite.status === 'failed')
              throw new Error('유효한 선행 프로젝트를 지정해 주세요.')
            current = prerequisite.prerequisiteId ?? undefined
          }
        }
        if (existing) {
          if (intent.amount !== undefined) {
            if (intent.amount <= 0 || intent.amount > g.accounts.cash)
              throw new Error('추가 예산에 필요한 현금이 부족합니다.')
            existing.budget += intent.amount
          }
          if (intent.duration)
            existing.targetDate = WorldClock.afterMonths(existing.targetDate, intent.duration)
          if (assignee) existing.ownerId = assignee.id
          if (intent.prerequisiteId !== undefined) existing.prerequisiteId = intent.prerequisiteId
          if (intent.completionCriteria) {
            existing.requiresApproval = true
            existing.completion = intent.completionCriteria
            existing.reviewStatus = undefined
          }
          if (intent.value === 1) {
            if (existing.reviewStatus !== 'pending' || existing.progress !== 100)
              throw new Error('검수 대기 중인 프로젝트만 인수할 수 있습니다.')
            existing.reviewStatus = 'accepted'
            g.events
              .filter(
                (e) => e.actorId === existing.id && !e.resolved && e.title === '프로젝트 검수 요청',
              )
              .forEach((e) => {
                e.resolved = true
                e.response = '완료 기준을 확인하고 인수를 승인했습니다.'
              })
          }
          actorId = assignee?.id ?? existing.ownerId
          existing.status = 'active'
          outcome =
            intent.value === 1
              ? '완료 기준을 검토하고 결과물 인수를 승인했습니다.'
              : '프로젝트의 승인된 변경 사항을 계획에 반영했습니다.'
          break
        }
        if (
          intent.kind === 'project' &&
          intent.targetId &&
          !g.employees.some((p) => p.id === intent.targetId) &&
          !g.divisions.some((d) => d.id === intent.targetId)
        )
          throw new Error('변경할 프로젝트를 찾을 수 없습니다.')
        const plannedHires = intent.kind === 'hire' ? (intent.value ?? 1) : undefined
        if (plannedHires !== undefined) {
          const pendingHires = g.projects
            .filter((p) => p.kind === 'hire' && (p.status === 'active' || p.status === 'delayed'))
            .reduce((sum, p) => sum + (p.plannedHires ?? 1), 0)
          if (
            !Number.isInteger(plannedHires) ||
            plannedHires < 1 ||
            g.metrics.employees + pendingHires + plannedHires > 3000
          )
            throw new Error(
              '채용 인원은 양의 정수이며, 재직·채용 예정 인원 합계는 3,000명 이내여야 합니다.',
            )
        }
        if (intent.kind === 'expansion') {
          const plan = new Husbandry(g, new WorldRandom(g)).facilityPlan({
            id: 'expansion',
            industry: intent.targetId ?? s.industry,
            industrySettings: intent.industrySettings ?? {},
          })
          if (plan && plan.initialCount > plan.capacity)
            throw new Error('초기 개체 수가 사육시설 수용 범위를 초과합니다.')
        }
        const budget =
          plannedHires === undefined ? amount : Math.round(amount * 0.075 * plannedHires)
        if (budget > g.accounts.cash + Math.max(0, g.metrics.operatingCashFlow) * duration)
          throw new Error('예상 운영 자금 범위를 초과한 프로젝트입니다.')
        if (g.projects.filter((p) => p.status === 'active' || p.status === 'delayed').length >= 32)
          throw new Error('진행 중인 프로젝트의 일부를 완료해 주세요.')
        const owner =
          assignee ??
          g.employees.find((e) => e.status === 'active' && e.id === intent.targetId) ??
          g.employees.find((e) => e.status === 'active')
        const division = g.divisions.find((d) => d.id === intent.targetId) ?? g.divisions[0]
        actorId = owner?.id ?? 'founder'
        g.projects.push({
          id: intent.id,
          name: intent.title,
          kind: intent.kind,
          ownerId: actorId || 'founder',
          prerequisiteId: intent.prerequisiteId,
          ...(plannedHires === undefined ? {} : { plannedHires }),
          requiresApproval: Boolean(intent.completionCriteria),
          budget,
          spent: 0,
          progress: 0,
          start: g.date,
          targetDate: WorldClock.afterMonths(g.date, duration),
          duration,
          forecast: budget,
          risk: Math.min(90, 20 + s.uncertainty * 0.45),
          requirement: intent.kind === 'hire' ? '채용 담당 · 채용 예산' : '담당 인력 · 운영 자금',
          completion:
            intent.completionCriteria ??
            (intent.kind === 'hire' ? '고용계약 체결' : '검수 및 현업 인계'),
          status: 'active',
          divisionId: division.id,
        })
        outcome = `프로젝트를 시작했습니다. 예정 기간 ${duration}개월, 승인 예산 ${budget.toLocaleString('ko-KR')} ${s.currency}입니다.`
        break
      }
      case 'contract':
      case 'contractChange': {
        const previous =
          intent.kind === 'contractChange'
            ? g.contracts.find((c) => c.id === intent.targetId && c.status === 'active')
            : undefined
        if (intent.kind === 'contractChange' && !previous)
          throw new Error('변경할 유효 계약을 선택해 주세요.')
        if (previous?.kind === 'loan')
          throw new Error('대출 상환 조건은 구조조정으로 협의해 주세요.')
        if (
          previous &&
          !duration &&
          (intent.amount === undefined || intent.amount === previous.amount)
        )
          throw new Error('변경할 총계약 금액 또는 만기 연장 기간을 지정해 주세요.')
        const kind =
          previous?.kind ??
          (intent.targetId === 'supplier'
            ? 'supplier'
            : intent.targetId === 'lease'
              ? 'lease'
              : 'customer')
        const total = intent.amount ?? previous?.amount ?? 0
        const performed = previous ? previous.amount - previous.remaining : 0
        const remaining = total - performed
        if (remaining < 0)
          throw new Error('이미 이행하거나 상환한 금액보다 계약 총액을 낮출 수 없습니다.')
        const end = WorldClock.afterMonths(previous?.end ?? g.date, duration)
        if (remaining > 0 && end <= g.date)
          throw new Error('잔액을 이행할 수 있도록 결산일 이후의 만기를 지정해 주세요.')
        const delta = previous ? total - previous.amount : total
        let refund = 0
        if (previous && delta < 0) {
          const entries = g.ledger.filter((l) => l.reference === previous.id)
          if (kind === 'customer') {
            const advance = entries.reduce(
              (sum, l) =>
                sum +
                (Number(l.credit === 'deferredRevenue') - Number(l.debit === 'deferredRevenue')) *
                  l.amount,
              0,
            )
            refund = Math.max(0, advance - remaining)
            if (refund > g.accounts.cash)
              throw new Error('미이행 선수금 환불에 필요한 가용현금이 부족합니다.')
          } else if (kind === 'lease') {
            const gross = entries.reduce(
              (sum, l) =>
                sum +
                (Number(l.debit === 'equipment') - Number(l.credit === 'equipment')) * l.amount,
              0,
            )
            // Historical depreciation is pooled. Reduce only asset value provably still
            // available for this lease after allowing for all accumulated depreciation.
            const confirmedValue = Math.max(
              0,
              Math.min(g.accounts.equipment, gross) + g.accounts.depreciation,
            )
            if (-delta > confirmedValue)
              throw new Error(
                '이 리스의 원장에서 확인 가능한 잔존 사용권자산 범위를 초과하는 감액입니다.',
              )
          }
        }
        const monthly = remaining / Math.max(1, WorldClock.elapsedMonths(g.date, end))
        const priorMonthly = previous
          ? previous.remaining / Math.max(1, WorldClock.elapsedMonths(g.date, previous.end))
          : 0
        const increasesExposure = !previous || monthly > priorMonthly
        const committed =
          kind === 'customer'
            ? g.contracts
                .filter((c) => c !== previous && c.kind === 'customer' && c.status === 'active')
                .reduce(
                  (sum, c) =>
                    sum + c.remaining / Math.max(1, WorldClock.elapsedMonths(g.date, c.end)),
                  0,
                )
            : 0
        const exposure = (monthly + committed) / Math.max(1, g.capacity)
        if (increasesExposure && exposure > 2)
          throw new Error('기존 약정을 포함해 기간 내 제공 가능한 계약 규모를 초과합니다.')
        const concession =
          previous && kind !== 'customer' && delta < 0
            ? -delta / Math.max(1, previous.remaining)
            : 0
        const pressure = Math.max(increasesExposure ? exposure : 0, concession)
        const strict = s.realism === '엄격' ? 0.55 : s.realism === '높음' ? 0.7 : 0.85
        if (
          pressure > strict &&
          new WorldRandom(g).sample() <
            Math.min(0.93, (pressure - strict) * 0.8 + (100 - g.brand) * 0.002)
        ) {
          outcome =
            '거절 · 거래 상대방이 납품 여력과 재무 위험을 검토한 뒤 제시 조건을 수락하지 않았습니다.'
          break
        }
        if (previous) {
          if (refund)
            journal.post(
              '변경 계약의 초과 선수금 환불',
              'deferredRevenue',
              'cash',
              refund,
              previous.id,
              'operating',
            )
          if (kind === 'lease' && delta > 0)
            journal.post('리스 증액 사용권 및 부채 인식', 'equipment', 'leases', delta, previous.id)
          if (kind === 'lease' && delta < 0)
            journal.post(
              '리스 감액 사용권 및 부채 조정',
              'leases',
              'equipment',
              -delta,
              previous.id,
            )
          previous.amount = total
          previous.remaining = remaining
          previous.schedule = { date: g.date, amount: remaining }
          previous.months += duration
          previous.end = end
          if (!remaining) previous.status = 'completed'
          outcome =
            `거래 상대방과 변경에 합의했습니다. 총계약액 ${total.toLocaleString('ko-KR')} ${s.currency}, 이행 잔액 ${remaining.toLocaleString('ko-KR')} ${s.currency}, 만기 ${end}.` +
            (refund
              ? ` 선수금 ${refund.toLocaleString('ko-KR')} ${s.currency}를 반환했습니다.`
              : '')
          break
        }
        g.contracts.push({
          id: intent.id,
          name: intent.title,
          kind,
          start: g.date,
          end,
          amount: total,
          remaining,
          rate: 0,
          grace: 0,
          months: duration,
          elapsed: 0,
          lastPaid: 0,
          method: 'bullet',
          interval: 1,
          status: 'active',
          counterparty: kind === 'supplier' ? '공급업체' : kind === 'lease' ? '임대인' : '고객사',
        })
        if (kind === 'customer')
          journal.post(
            '고객 계약금 수령',
            'cash',
            'deferredRevenue',
            Math.round(total * 0.1),
            intent.id,
            'operating',
          )
        if (kind === 'lease')
          journal.post('리스 설비 및 사용권 인식', 'equipment', 'leases', total, intent.id)
        outcome = `${duration}개월 계약을 체결했습니다. 계약 기간에 따라 매출 또는 비용을 인식합니다.`
        break
      }
      case 'policy': {
        const kind = intent.policy ?? 'efficiency',
          level = intent.value ?? 55
        if (level < 0 || level > 100) throw new Error('정책 강도는 0~100 범위입니다.')
        g.policies = g.policies.filter((p) => p.kind !== kind)
        g.policies.push({
          id: intent.id,
          title: intent.title,
          kind,
          intensity: level,
          ...(intent.amount === undefined ? {} : { monthlyBudget: intent.amount }),
          turn: g.turn,
        })
        outcome =
          intent.amount === undefined
            ? '예산과 운영에 이 정책을 지속 적용합니다.'
            : `매월 ${intent.amount.toLocaleString('ko-KR')} ${s.currency} 한도에서 가용현금으로 마케팅 비용을 집행합니다.`
        break
      }
      case 'loan': {
        const collateral =
          g.accounts.land * 0.65 +
          g.accounts.buildings * 0.5 +
          g.accounts.equipment * 0.32 +
          g.accounts.financialAssets * 0.55
        const ceiling = Math.max(
          0,
          g.monthlyBase * 1.5 +
            Math.max(g.metrics.operatingProfit, 0) * 3 +
            collateral +
            Math.max(0, g.metrics.equity) * 0.22 +
            g.accounts.cash * 0.12 +
            g.accounts.debt,
        )
        if (amount > ceiling || g.status === 'distressed') {
          outcome = '거절 · 신용 한도 또는 상환 여력이 대출 심사 기준에 미달했습니다.'
          break
        }
        const rate = Math.min(
          35,
          g.economy.interest +
            1.2 +
            Math.min(9, (g.metrics.liabilities / Math.max(1, g.metrics.assets)) * 9),
        )
        journal.post('금융기관 차입', 'cash', 'debt', amount, intent.id, 'financing')
        g.contracts.push({
          id: intent.id,
          name: intent.title,
          kind: 'loan',
          start: g.date,
          end: WorldClock.afterMonths(g.date, duration),
          amount,
          remaining: amount,
          rate,
          benchmarkAtSigning: g.economy.interest,
          grace: 0,
          months: duration,
          elapsed: 0,
          lastPaid: 0,
          method: 'equalPrincipal',
          interval: 1,
          status: 'active',
          counterparty: '기업금융 담당 은행',
        })
        outcome = `심사 승인 · 금리 ${rate.toFixed(2)}%, 만기 ${duration}개월입니다.`
        break
      }
      case 'equity': {
        if (intent.targetId && intent.targetId !== 'company') {
          const stake = intent.value ?? 0
          if (stake <= 0 || stake > g.founderShare)
            throw new Error('양도할 지분 비율이 보유 지분을 초과합니다.')
          if (amount > ((Math.max(1, g.metrics.valuation, g.monthlyBase) * stake) / 100) * 2.4) {
            outcome = '거절 · 상대방이 지분 양수 조건을 확정하지 않았습니다.'
            break
          }
          const founder = g.shareholders.find((owner) => owner.id === 'shareholder-founder')!
          const buyer = g.shareholders.find((owner) => owner.name === intent.targetId)
          if (buyer?.id === founder.id) throw new Error('양도인과 양수인이 동일합니다.')
          g.founderShare -= stake
          founder.share = g.founderShare
          founder.privateProceeds += amount
          if (buyer) buyer.share += stake
          else
            g.shareholders.push({
              id: 'shareholder-' + (g.shareholders.length + 1),
              name: intent.targetId,
              share: stake,
              paidIn: 0,
              dividends: 0,
              privateProceeds: 0,
            })
          outcome = `기존 주식 ${stake.toFixed(2)}%를 ${intent.targetId}에게 양도했습니다. 양도 대금은 주주 개인 간 거래입니다.`
          break
        }
        const valuation =
          Math.max(1, g.metrics.valuation, g.monthlyBase * 2) *
          Math.max(0.4, g.economy.confidence / 65)
        const share = (amount / (valuation + amount)) * 100
        if (amount > valuation * 0.9 || (g.status === 'distressed' && g.metrics.equity < 0)) {
          outcome = '거절 · 투자자가 요구 수익성과 위험을 검토한 뒤 참여를 보류했습니다.'
          break
        }
        const maxDilution = intent.value ?? 100
        if (share > maxDilution) {
          outcome = `협상 보류 · 투자자가 지분 ${share.toFixed(1)}%를 요구했습니다.`
          break
        }
        g.shareholders.forEach((holder) => {
          holder.share *= 1 - share / 100
        })
        g.shareholders.push({
          id: 'shareholder-' + (g.shareholders.length + 1),
          name: intent.title,
          share,
          paidIn: amount,
          dividends: 0,
          privateProceeds: 0,
        })
        g.founderShare = g.shareholders.find((holder) => holder.id === 'shareholder-founder')!.share
        journal.post('신주 발행 납입', 'cash', 'equity', amount, intent.id, 'financing')
        outcome = `투자 유치 완료 · 투자자 지분 ${share.toFixed(1)}%입니다.`
        break
      }
      case 'dividend': {
        if (amount > Math.min(g.accounts.cash, Math.max(0, g.metrics.retainedEarnings)))
          throw new Error('배당가능이익 또는 가용현금이 부족합니다.')
        journal.post('주주 배당금 지급', 'dividends', 'cash', amount, intent.id, 'financing')
        let distributed = 0
        g.shareholders.forEach((holder, i) => {
          const payout =
            i === g.shareholders.length - 1
              ? amount - distributed
              : Math.floor((amount * holder.share) / 100)
          holder.dividends += payout
          distributed += payout
        })
        outcome = '법인 현금에서 주주별 지분 비율에 따라 배당금을 지급했습니다.'
        break
      }
      case 'investment': {
        if (intent.value !== undefined && intent.value < 0) {
          if (amount > g.accounts.financialAssets) throw new Error('매각할 금융자산이 부족합니다.')
          journal.post('금융자산 처분', 'cash', 'financialAssets', amount, intent.id, 'investing')
          outcome = '금융자산을 장부가로 매각해 현금을 확보했습니다.'
        } else {
          if (amount > g.accounts.cash) throw new Error('투자할 가용현금이 부족합니다.')
          journal.post('금융자산 취득', 'financialAssets', 'cash', amount, intent.id, 'investing')
          outcome = '금융자산을 취득했습니다. 평가손익은 향후 시장 상황을 반영합니다.'
        }
        break
      }
      case 'acquisition': {
        const target = g.competitors.find((c) => c.id === intent.targetId && c.status === 'active')
        if (!target) throw new Error('인수할 경쟁사를 선택해 주세요.')
        if (amount > g.accounts.cash) throw new Error('인수 자금이 부족합니다.')
        if (amount < target.cash * 0.85 + g.economy.marketSize * target.share * 0.002) {
          outcome = '거절 · 대상 기업이 제시 가격을 거절했습니다.'
          break
        }
        journal.post('사업 인수 대가', 'intangibles', 'cash', amount, intent.id, 'investing')
        g.capacity += g.economy.marketSize * target.share * 0.005
        g.monthlyBase += g.economy.marketSize * target.share * 0.0025
        target.status = 'acquired'
        target.share = 0
        outcome = '사업 인수를 완료하고 영업 역량을 통합했습니다.'
        break
      }
      case 'delegate': {
        const person = g.employees.find((p) => p.id === intent.targetId && p.status === 'active')
        if (!person) throw new Error('권한을 위임할 재직자를 선택해 주세요.')
        if (intent.amount !== undefined || intent.value !== undefined) {
          if (intent.amount !== undefined) {
            if (
              intent.amount <= 0 ||
              intent.amount > Math.max(1, g.accounts.cash + g.monthlyBase * 12) * 0.8
            )
              throw new Error('보상 제안이 연간 자금 여력을 초과합니다.')
            if (intent.amount < person.annualSalary * 0.9 && person.trust < 70) {
              outcome = '당사자가 감액 조건에 동의하지 않았습니다.'
              break
            }
            person.annualSalary = intent.amount
          }
          if (intent.value !== undefined) {
            const reserved = g.employees.reduce(
              (sum, p) => sum + (p.id === person.id ? 0 : p.stockOptions),
              0,
            )
            if (intent.value < 0 || reserved + intent.value > Math.min(20, g.founderShare))
              throw new Error('약정 가능한 스톡옵션 한도를 초과합니다.')
            person.stockOptions = intent.value
          }
          outcome = '당사자와 합의한 보상 조건을 인사 기록에 반영했습니다.'
          break
        }
        person.role = '사업부 팀장'
        g.employees
          .filter(
            (p) =>
              p.id !== person.id && p.divisionId === person.divisionId && p.status === 'active',
          )
          .forEach((p) => {
            p.managerId = person.id
          })
        outcome = `${person.name} 님에게 업무 배분과 인력 평가를 위임했습니다.`
        break
      }
      case 'restructure': {
        const pastDue =
          -(g.accounts.wagesPayable + g.accounts.interestPayable) +
          Math.max(0, -g.accounts.payables - g.monthlyBase * 0.65)
        const matureDebt = g.contracts.some(
          (c) =>
            ['loan', 'lease'].includes(c.kind) &&
            c.status === 'active' &&
            c.end <= g.date &&
            c.remaining > g.accounts.cash,
        )
        const distress =
          g.status === 'bankrupt' ||
          g.status === 'distressed' ||
          matureDebt ||
          pastDue > g.accounts.cash + Math.max(1, g.monthlyBase * 0.15)
        const reviewDate =
          g.lastRestructuredOn ??
          g.decisions.findLast(
            (d) => d.kind === 'restructure' && d.outcome.startsWith('채권단과 조건을'),
          )?.date
        const newDefault =
          reviewDate &&
          g.status === 'bankrupt' &&
          g.events.some(
            (e) => e.category === 'finance' && e.severity === 'critical' && e.date > reviewDate,
          )
        const reviewOpen =
          !reviewDate ||
          g.date >= WorldClock.afterMonths(reviewDate, 6) ||
          (newDefault && (Date.parse(g.date) - Date.parse(reviewDate)) / 86400000 >= 75)
        if (!reviewOpen) {
          outcome =
            '보류 · 기존 회생 약정의 이행을 검토 중입니다. 반기 재심사 또는 새로운 지급불능 심사가 필요합니다.'
          break
        }
        if (!distress) {
          outcome =
            '거절 · 채권자가 현금과 만기 채무를 검토한 결과 별도의 회생 조정 사유가 없습니다.'
          break
        }
        const viable =
          g.monthlyBase > 0 &&
          (g.metrics.grossProfit > 0 ||
            g.accounts.receivables > 0 ||
            g.accounts.financialAssets > 0)
        g.contracts
          .filter((c) => c.kind === 'loan' && c.status === 'active')
          .forEach((c) => {
            const months = Math.max(12, Math.ceil(c.months - c.elapsed) + 12)
            c.rate = Math.min(
              35,
              Math.max(
                0,
                c.rate +
                  (c.rateType === 'fixed'
                    ? 0
                    : g.economy.interest - (c.benchmarkAtSigning ?? s.baseInterestRate ?? s.interestRate)) +
                  0.65,
              ),
            )
            c.benchmarkAtSigning = g.economy.interest
            c.amount = c.remaining
            c.months = months
            c.start = g.date
            c.end = WorldClock.afterMonths(g.date, months)
            c.elapsed = 0
            c.lastPaid = 0
            c.grace = 3
          })
        const assetSale = Math.round(g.accounts.financialAssets * 0.65)
        journal.post(
          '회생 금융자산 현금화',
          'cash',
          'financialAssets',
          assetSale,
          intent.id,
          'investing',
        )
        const converted = viable ? Math.round(Math.max(0, -g.accounts.payables) * 0.18) : 0
        if (converted > 0) {
          const ownership =
            (converted / (Math.max(1, g.metrics.valuation, g.monthlyBase) + converted)) * 100
          g.shareholders.forEach((holder) => {
            holder.share *= 1 - ownership / 100
          })
          g.shareholders.push({
            id: 'shareholder-' + (g.shareholders.length + 1),
            name: '회생 참여 채권단',
            share: ownership,
            paidIn: converted,
            dividends: 0,
            privateProceeds: 0,
          })
          g.founderShare = g.shareholders.find(
            (holder) => holder.id === 'shareholder-founder',
          )!.share
          journal.post('거래처 채권 출자전환', 'payables', 'equity', converted, intent.id)
        }
        g.lastRestructuredOn = g.date
        g.distressMonths = 0.25
        g.status = 'restructuring'
        g.policies = g.policies.filter((p) => p.kind !== 'efficiency')
        g.policies.push({
          id: intent.id,
          title: '회생 비용 통제',
          kind: 'efficiency',
          intensity: 90,
          turn: g.turn,
        })
        outcome = viable
          ? '회생 승인 · 채권단이 계속기업의 상환 전망에 따라 기한 조정과 조건부 출자전환에 합의했습니다.'
          : '조건부 회생 · 상환 능력 개선을 위한 일시 유예를 승인했습니다. 채무 원금은 유지됩니다.'
        break
      }
      case 'information':
        outcome = `가용현금 ${g.metrics.cash.toLocaleString('ko-KR')} ${s.currency}, 매출채권 ${g.metrics.receivables.toLocaleString('ko-KR')} ${s.currency}, 유효 프로젝트 ${g.projects.filter((p) => p.status === 'active').length}건입니다.`
        break
      case 'hold':
        break
    }
    g.decisions.push({
      ...intent,
      turn: g.turn,
      date: g.date,
      background: `${s.industry} · ${g.status === 'distressed' ? '유동성 검토' : '경영 검토'}`,
      outcome,
      actorId,
    })
    g.metrics = GameEngine.statements(g)
    return g
  }

  static resolve(state: GameState, eventId: string, intent: Intent): GameState {
    const event = state.events.find((item) => item.id === eventId)
    if (!event) throw new Error('안건을 찾을 수 없습니다.')
    if (event.resolved) return state
    const prior = state.decisions.find((d) => d.id === intent.id)
    if (prior?.eventId === eventId) return state
    if (prior) throw new Error('이미 다른 안건에서 실행한 결정입니다.')
    if (event.operatingPlanId && !(intent.kind === 'information' || (intent.kind === 'planReview' && intent.targetId === event.operatingPlanId)))
      throw new Error('이 안건에서 해당 계획의 실적을 확인하거나 재검토 시기를 정해 주세요.')
    if (intent.kind === 'planReview') {
      if (!event.operatingPlanId || event.operatingPlanId !== intent.targetId)
        throw new Error('확인할 운영 계획의 안건을 선택해 주세요.')
      intent = GameEngine.prepareIntent(state, intent)
      if (intent.amount !== undefined || intent.duration !== undefined || intent.value !== undefined || intent.policy || intent.industrySettings)
        throw new Error('운영 계획의 확인 수량 또는 재검토 월을 입력해 주세요.')
      const g = structuredClone(state), s = g.scenario
      let outcome: string
      const plan = s.operatingPlans?.find((entry) => entry.id === intent.targetId)
      if (!plan || !intent.reviewAction) throw new Error('확인할 운영 계획과 처리 방식을 선택해 주세요.')
      g.operatingReviews ??= {}
      if (intent.reviewAction === 'defer') {
        if (intent.reviewQuantity !== undefined || !intent.reviewMonth || intent.reviewMonth <= g.date.slice(0, 7))
          throw new Error('재검토할 달은 현재 게임 월보다 뒤여야 합니다.')
        g.operatingReviews[plan.id] = { status: 'deferred', date: g.date, nextMonth: intent.reviewMonth }
        outcome = plan.title + ' · ' + intent.reviewMonth + '에 다시 확인합니다.'
      } else {
        if (intent.reviewMonth || (plan.quantity === undefined && intent.reviewQuantity !== undefined))
          throw new Error('등록된 계획의 확인 항목을 확인해 주세요.')
        const quantity = intent.reviewQuantity
        if (plan.quantity !== undefined && quantity === undefined) throw new Error('확인 수량을 입력해 주세요.')
        g.operatingReviews[plan.id] = { status: 'confirmed', date: g.date, ...(quantity === undefined ? {} : { quantity }) }
        if (plan.kind === 'completion') g.divisions[0].industrySettings['사육시설 상태'] = '완공 확인'
        if (plan.kind === 'facility' && plan.unit === '동') {
          g.divisions[0].metrics['확인된 시설 동수'] = (s.operatingPlans ?? []).reduce((total, entry) => {
            const review = g.operatingReviews?.[entry.id]
            return total + (entry.kind === 'facility' && entry.unit === '동' && review?.status === 'confirmed' ? review.quantity ?? 0 : 0)
          }, 0)
        }
        if (plan.kind === 'intake') {
          const intake = s.operatingPlans?.reduce((sum, entry) => {
            const review = g.operatingReviews?.[entry.id]
            return sum + (entry.kind === 'intake' && review?.status === 'confirmed' ? review.quantity ?? 0 : 0)
          }, 0) ?? 0
          g.divisions[0].metrics['입식 확인 개체 수'] = intake
          g.divisions[0].metrics['사육 개체 수'] = g.animals.filter((a) => a.divisionId === g.divisions[0].id).length + intake
        }
        outcome = plan.title + ' · 실제 확인' + (quantity === undefined ? '' : ' ' + quantity + (plan.unit ?? '')) +
          (plan.parcel ? ' · ' + plan.parcel : '')
      }
      const chosen = g.events.find((item) => item.id === eventId)!
      chosen.resolved = true
      chosen.response = outcome
      g.decisions.push({ ...intent, turn: g.turn, date: g.date, actorId: event.actorId, eventId,
        background: event.description, outcome })
      return g
    }
    const g = GameEngine.decide(state, intent)
    const chosen = g.events.find((item) => item.id === eventId)!
    const decision = g.decisions.at(-1)!
    decision.eventId = eventId
    decision.background = `${event.title} · ${event.cause}`.slice(0, 800)
    decision.actorId = event.actorId
    if (intent.kind === 'information') {
      const person = g.employees.find((p) => p.id === event.actorId)
      const rival = g.competitors.find((c) => c.id === event.actorId)
      const project = g.projects.find((p) => p.id === event.actorId)
      const facts: Record<typeof event.category, string> = {
        people: person
          ? `${person.name} · ${person.role}, 만족도 ${Math.round(person.satisfaction)}/100, 목표 ‘${person.goal}’.`
          : `재직자 ${g.metrics.employees}명 · 진행 중인 채용 ${g.projects.filter((p) => p.kind === 'hire' && p.status === 'active').length}건.`,
        market: rival
          ? `${rival.name} 점유율 ${rival.share.toFixed(1)}% · 가격 지수 ${rival.priceIndex.toFixed(2)} · 전략 ‘${rival.strategy}’.`
          : `시장 성장률 ${g.economy.marketGrowth.toFixed(1)}%, 소비심리 ${g.economy.confidence.toFixed(1)}/100.`,
        supply: `원재료 지수 ${g.economy.materials.toFixed(1)} · 에너지 지수 ${g.economy.energy.toFixed(1)} · 재고 장부가 ${g.metrics.inventory.toLocaleString('ko-KR')} ${g.scenario.currency}.`,
        regulation: `설정된 규제 환경 ‘${g.scenario.regulation}’ · 내부 통제 정책 강도 ${g.policies.find((p) => p.kind === 'risk')?.intensity ?? 0}/100.`,
        finance: `가용현금 ${g.metrics.cash.toLocaleString('ko-KR')} ${g.scenario.currency} · 대출 원금 ${g.metrics.debt.toLocaleString('ko-KR')} ${g.scenario.currency}.`,
        research: `연구 과제 ${g.projects.filter((p) => p.kind === 'research').length}건 · 기술·품질 지수 ${g.quality.toFixed(1)}/100.`,
        opportunity: `시장 규모 ${Math.round(g.economy.marketSize).toLocaleString('ko-KR')} ${g.scenario.currency} · 현 생산·서비스 제공 역량 ${Math.round(g.capacity).toLocaleString('ko-KR')} ${g.scenario.currency}/월.`,
      }
      chosen.response = (
        `${event.cause} · ${facts[event.category]}` +
        (project
          ? ` ${project.name}: 승인 예산 ${project.budget.toLocaleString('ko-KR')}, 예상 원가 ${(project.forecast ?? project.budget).toLocaleString('ko-KR')}.`
          : '')
      ).slice(0, 800)
      if (event.operatingPlanId) chosen.response = event.description
      decision.outcome = chosen.response
    } else {
      chosen.resolved = true
      chosen.response = intent.title
    }
    return g
  }
}
