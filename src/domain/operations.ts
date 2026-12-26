import { OpeningContracts } from './opening-contracts'
import type { ActorAction, EventProposal, GameEvent, GameState, Intent, Scenario } from './schema'
import { GeneralLedger } from './ledger'
import { CorporateTax } from './taxes'
import { Husbandry } from './husbandry'
import { Industry, WorldClock, WorldRandom } from './world'

export class Workforce {
  constructor(
    readonly game: GameState,
    readonly random: WorldRandom,
  ) {}
  enroll(
    template?: Scenario['staff'][number],
    divisionId = 'division-1',
    annualSalary = this.game.scenario.annualSalary,
  ) {
    const n = this.game.employees.length
    const surnames = [
      '김',
      '이',
      '박',
      '최',
      '정',
      '서',
      '문',
      '한',
      '오',
      '유',
      '진',
      '윤',
      '백',
      '조',
      '송',
    ]
    const names = [
      '지민',
      '서윤',
      '도현',
      '유진',
      '시우',
      '하늘',
      '예린',
      '민재',
      '수빈',
      '다은',
      '은호',
      '지원',
    ]
    const primary = this.game.scenario
    const divisionIndustry =
      this.game.divisions.find((d) => d.id === divisionId)?.industry ?? primary.industry
    const positions = /소프트|saas/i.test(divisionIndustry)
      ? ['개발자', '고객 성공 매니저', '프로덕트 매니저', '영업 담당']
      : ['운영 담당', '영업 담당', '기술 담당', '품질 담당']
    const age = template?.age ?? Math.floor(this.random.between(23, 54))
    this.game.employees.push({
      id: `person-${n + 1}`,
      name:
        template?.name ??
        surnames[(n + Math.floor(n / names.length)) % surnames.length] + names[n % names.length],
      role: template?.role ?? positions[n % positions.length],
      annualSalary: template?.annualSalary ?? annualSalary,
      hired: this.game.date,
      divisionId,
      managerId: null,
      age,
      birthDate: WorldClock.afterMonths(this.game.date, -12 * age),
      education: template?.education ?? '직무 관련 교육 이수',
      experience: template?.experience ?? `실무 ${Math.floor(this.random.between(1, 10))}년`,
      expertise: template?.expertise ?? positions[n % positions.length],
      goal:
        template?.goal ??
        ['자율적인 업무', '안정적인 보상', '기술 전문성', '팀 리더로 성장'][n % 4],
      personality: template?.personality ?? ['분석형', '협력형', '도전형'][n % 3],
      skill: Math.round(this.random.between(45, 75)),
      satisfaction: Math.round(this.random.between(58, 85)),
      trust: Math.round(this.random.between(56, 81)),
      performance: 65,
      stockOptions: 0,
      relationships: n ? [`person-${n}`] : [],
      status: 'active',
    })
  }
  develop(months: number, utilization: number, welfare: number) {
    const { game, random } = this
    game.employees
      .filter((person) => person.status !== 'departed' && person.hired < game.date)
      .forEach((person) => {
        if (person.birthDate) {
          person.age =
            Number(game.date.slice(0, 4)) -
            Number(person.birthDate.slice(0, 4)) -
            Number(game.date.slice(5) < person.birthDate.slice(5))
        }
        if (
          person.age >= 67 &&
          (person.age >= 90 || random.occurs((person.age - 64) * 0.004, months))
        ) {
          person.status = 'departed'
          new IncidentDesk(game).publish(
            {
              title: person.name + ' · 은퇴 의사 표명',
              description: '개인 계획에 따라 조직을 떠나기로 결정했습니다.',
              category: 'people',
              severity: 'info',
              duration: 2,
            },
            'engine',
            '개인 경력과 장기 목표',
            person.id,
          )
          return
        }
        if (person.status === 'leave') {
          if (random.occurs(0.28, months)) person.status = 'active'
          return
        }
        const compensation = Math.min(
          1.5,
          person.annualSalary / Math.max(1, game.scenario.annualSalary),
        )
        const mentoring = person.managerId ? 2 : 0
        const sharedCulture = /협력|자율|성장/.test(game.scenario.culture) ? 2 : 0
        const target =
          63 +
          (compensation - 1) * 15 +
          welfare * 9 -
          Math.max(0, utilization - 0.78) * 65 +
          mentoring +
          sharedCulture +
          (game.status === 'operating' ? 3 : -13) -
          (game.accounts.wagesPayable < 0 ? 16 : 0)
        const reversion = 1 - Math.exp(-months / 5)
        person.satisfaction = Math.min(
          100,
          Math.max(
            1,
            person.satisfaction +
              (target - person.satisfaction) * reversion +
              random.between(-1.2, 1.2) * Math.sqrt(months),
          ),
        )
        person.skill = Math.min(
          99,
          person.skill + (100 - person.skill) * 0.007 * months * (1 + welfare * 0.3),
        )
        person.trust = Math.min(
          100,
          Math.max(0, person.trust + (person.satisfaction - person.trust) * reversion * 0.35),
        )
        person.performance = Math.max(
          1,
          Math.min(100, person.skill * 0.65 + person.satisfaction * 0.28 + random.between(0, 7)),
        )
        const previousClose = game.reports.at(-1)?.date ?? game.scenario.startDate
        const reviewSeason = game.date.slice(0, 4) !== previousClose.slice(0, 4)
        if (reviewSeason && game.scenario.performanceReviews) {
          const assessment = Math.round(person.performance)
          game.feedback.push({
            id: `review-${game.turn}-${person.id}`,
            date: game.date,
            turn: game.turn,
            employeeId: person.id,
            authorId: person.managerId ?? 'founder',
            assessment,
            kind: 'manager',
            comment:
              assessment >= 72
                ? '전문성을 살려 업무 범위를 확대하는 방안을 제안했습니다.'
                : '최근 연도의 업무 부하와 역량 개발 계획을 함께 검토했습니다.',
          })
          const peer =
            game.scenario.peerFeedback && person.relationships.length
              ? game.employees.find(
                  (p) => p.id === person.relationships[0] && p.status === 'active',
                )
              : undefined
          if (peer)
            game.feedback.push({
              id: `peer-${game.turn}-${person.id}`,
              date: game.date,
              turn: game.turn,
              employeeId: person.id,
              authorId: peer.id,
              assessment: Math.round((person.performance + peer.trust) / 2),
              kind: 'peer',
              comment: '함께 수행한 업무의 협력도와 인수인계 경험을 기록했습니다.',
            })
        }
        const departure =
          (person.satisfaction < 50 ? 0.018 : 0.0018) *
          (1 + Math.max(0, 4 - game.economy.unemployment) * 0.08)
        if (random.occurs(departure, months)) {
          person.status = 'departed'
          const startup = person.personality === '도전형' && random.sample() < 0.3
          if (startup && game.competitors.filter((c) => c.status === 'active').length < 8) {
            game.competitors.push({
              id: `rival-staff-${person.id}`,
              name: (person.name + ' 스튜디오').slice(0, 180),
              cash: Math.round(game.monthlyBase * 0.4),
              share: 0.35,
              brand: 8,
              technology: person.skill,
              priceIndex: 1,
              strategy: '독립 창업',
              personality: person.personality,
              financing: 22,
              status: 'active',
              business: game.scenario.industry,
            })
          }
          new IncidentDesk(game).publish(
            {
              title: `${person.name} 님의 ${startup ? '독립 창업' : '퇴사'}`,
              description: startup
                ? '직무 경험을 살려 독립 사업을 시작했습니다.'
                : '외부 제안의 보상과 성장 기회를 검토한 뒤 이직을 선택했습니다.',
              category: 'people',
              severity: 'warning',
              duration: 2,
            },
            'engine',
            person.goal,
            person.id,
          )
        } else if (random.occurs(0.0009, months)) {
          person.status = 'leave'
          new IncidentDesk(game).publish(
            {
              title: `${person.name} 님의 휴직`,
              description: '당분간 업무를 분담할 인력이 필요합니다.',
              category: 'people',
              severity: 'info',
              duration: 2,
            },
            'engine',
            '개인 사정에 따른 휴직 신청',
            person.id,
          )
        } else if (random.occurs(0.0025 + (person.managerId ? 0.001 : 0), months)) {
          const promotion = person.goal.includes('리더') && person.performance > 58
          const reportIrregularity = game.accounts.wagesPayable < 0 && person.trust < 48
          const conflict =
            !reportIrregularity && person.satisfaction < 52 && person.relationships.length > 0
          const manager = person.role.includes('팀장')
          const title = reportIrregularity
            ? '임금 집행에 대한 내부 신고'
            : conflict
              ? '팀 내 역할 갈등 조정'
              : manager
                ? '팀장의 인력 운영 제안'
                : promotion
                  ? '승진 심사 요청'
                  : '연봉 협상 요청'
          new IncidentDesk(game).publish(
            {
              title: `${person.name} · ${title}`,
              description: `${person.role}의 목표와 업무 배분, 보상 수준을 함께 검토해 달라는 의견입니다.`,
              category: 'people',
              severity: reportIrregularity ? 'critical' : conflict ? 'warning' : 'info',
              duration: 2,
            },
            'engine',
            person.goal,
            person.id,
          )
          const entry = game.events.at(-1)!
          if (manager)
            entry.options.unshift({
              id: entry.id + '-team',
              kind: 'hire',
              title: '팀 증원 승인',
              targetId: person.divisionId,
              amount: Math.round(game.scenario.annualSalary),
              duration: 2,
            })
          else if (promotion)
            entry.options.unshift({
              id: entry.id + '-promote',
              kind: 'delegate',
              title: '팀 리더로 임명',
              targetId: person.id,
            })
          else if (!conflict && !reportIrregularity)
            entry.options.unshift({
              id: entry.id + '-salary',
              kind: 'delegate',
              title: '연봉 4% 인상 합의',
              targetId: person.id,
              amount: Math.round(person.annualSalary * 1.04),
            })
        }
      })
  }
}

export class IncidentDesk {
  constructor(readonly game: GameState) {}
  publish(
    proposal: EventProposal,
    origin: GameEvent['origin'],
    cause: string,
    actorId = 'world',
    risk: Pick<GameEvent, 'probability' | 'probabilityBasis' | 'exposure'> = {},
  ) {
    const g = this.game,
      id = `event-${g.turn}-${g.events.length + 1}`
    const cash = Math.max(0, g.accounts.cash)
    const allowance = Math.round(Math.min(cash * 0.04, g.monthlyBase * 0.085))
    const base = { duration: 3 }
    const actions: Partial<Record<EventProposal['category'], Omit<Intent, 'id'>[]>> = {
      people: [
        { kind: 'policy', title: '업무 부담과 복지 기준 조정', policy: 'welfare', value: 50 },
        {
          kind: 'hire',
          title: '충원 절차 개시',
          amount: Math.round(g.scenario.annualSalary),
          duration: 2,
        },
      ],
      finance: [
        { kind: 'restructure', title: '비용 및 상환 조건 조정' },
        {
          kind: 'loan',
          title: '운전자금 한도 심사',
          amount: Math.round(Math.max(1, g.monthlyBase * 0.5)),
          duration: 24,
        },
      ],
      supply: [
        { ...base, kind: 'project', title: '대체 공급처 검증', amount: allowance },
        { kind: 'policy', title: '조달 위험 상시 점검', policy: 'risk', value: 60 },
      ],
      regulation: [
        { ...base, kind: 'project', title: '규정 대응 절차 정비', amount: allowance },
        { kind: 'policy', title: '내부 통제 강화', policy: 'risk', value: 60 },
      ],
      research: [
        { ...base, kind: 'research', title: '검증 연구에 착수', amount: allowance },
        { kind: 'policy', title: '품질 기준 상향', policy: 'quality', value: 55 },
      ],
      opportunity: [
        { ...base, kind: 'project', title: '소규모 시장 검증', amount: allowance },
        { kind: 'policy', title: '고객 확보 활동 강화', policy: 'marketing', value: 45 },
      ],
      market: [
        { kind: 'price', title: '판매가 3% 조정', value: -3 },
        { kind: 'policy', title: '고객 유지 정책 시행', policy: 'quality', value: 55 },
      ],
    }
    const choices = [
      ...(actions[proposal.category] ?? []),
      { kind: 'information' as const, title: '근거와 노출 규모 확인' },
      { kind: 'hold' as const, title: '현 상태 유지' },
    ]
    const complexity = g.scenario.autoDifficulty
      ? g.divisions.length > 1 || g.metrics?.employees > 25
      : g.scenario.difficulty === '도전'
    if (complexity && proposal.category !== 'finance')
      choices.splice(2, 0, {
        kind: 'contract',
        title: '단계별 공급 계약 협상',
        amount: Math.max(1, Math.round(g.monthlyBase * 0.2)),
        duration: 3,
      })
    if (g.scenario.difficulty === '입문')
      cause += ' · 선택 전 예상 자금과 기간을 검토할 수 있습니다.'
    g.events.push({
      ...proposal,
      title: proposal.title.slice(0, 180),
      description: proposal.description.slice(0, 800),
      id,
      turn: g.turn,
      date: g.date,
      origin,
      cause: cause.slice(0, 800),
      scope: {
        market: '시장·경쟁사와 영업',
        people: '인력·조직 운영',
        supply: '조달·원가와 공급',
        opportunity: '영업·사업개발',
        regulation: '운영 기준과 준수 비용',
        finance: '재무·자금조달',
        research: '연구개발·기술',
      }[proposal.category],
      ...risk,
      actorId,
      resolved: false,
      response: '',
      options: choices.map((item, i) => ({ ...item, id: `${id}-${i + 1}` })),
    })
  }

  reviewOperatingPlans() {
    const g = this.game
    const current = g.date.slice(0, 7)
    const startMonth = Number(g.scenario.startDate.slice(5, 7))
    const startYear = Number(g.scenario.startDate.slice(0, 4))
    g.scenario.operatingPlans?.forEach((plan) => {
      if (g.scenario.businessOperators && plan.owner !== g.scenario.founder) return
      const review = g.operatingReviews?.[plan.id]
      if (review?.status === 'confirmed' || g.events.some((event) => event.operatingPlanId === plan.id && !event.resolved)) return
      const endMonth = plan.endMonth ?? plan.month
      const winter = plan.month !== undefined && endMonth !== undefined && endMonth < plan.month
      let year = startYear
      if (winter && endMonth !== undefined && startMonth <= endMonth) year--
      else if (!winter && endMonth !== undefined && startMonth > endMonth) year++
      const due = review?.nextMonth ?? (plan.month
        ? String(plan.year ?? year).padStart(4, '0') + '-' + String(plan.month).padStart(2, '0')
        : g.scenario.startDate.slice(0, 7))
      if (due > current) return
      const id = 'plan-' + plan.id + '-turn-' + g.turn
      const confirmed = plan.kind === 'intake' ? '실제 입식 수량 확인' : plan.kind === 'hatch' ? '출생 사실 확인' : plan.kind === 'completion' ? '실제 완공 확인' : '시설 현황 확인'
      g.events.push({
        id, operatingPlanId: plan.id, date: g.date, turn: g.turn,
        title: plan.title, description: [plan.period, plan.parcel, plan.detail].filter(Boolean).join(' · ').slice(0,800),
        category: 'opportunity', severity: 'warning', duration: 1, origin: 'engine',
        scope: '운영 계획 확인', cause: '시나리오에 등록한 운영 계획의 확인 시기입니다.',
        actorId: plan.owner ?? g.scenario.founder, resolved: false, response: '',
        options: [
          { id: id + '-confirm', kind: 'planReview', title: confirmed, targetId: plan.id, reviewAction: 'confirm', ...(plan.quantity === undefined ? {} : { reviewQuantity: plan.quantity }) },
          { id: id + '-defer', kind: 'planReview', title: '다른 달에 다시 검토', targetId: plan.id, reviewAction: 'defer', reviewMonth: WorldClock.afterMonths(g.date, 1).slice(0,7) },
          { id: id + '-info', kind: 'information', title: '원래 계획 확인' },
        ],
      })
    })
  }

  stakeholder(proposal: ActorAction, random: WorldRandom, months: number) {
    const g = this.game
    const last = g.events
      .slice(-10)
      .some(
        (e) => e.origin === 'ai' && e.actorId === proposal.actorId && e.cause === proposal.reason,
      )
    if (last) return
    const rival = g.competitors.find((c) => c.id === proposal.actorId && c.status === 'active')
    const employee = g.employees.find((e) => e.id === proposal.actorId && e.status === 'active')
    if (['priceCompetition', 'researchInvestment', 'retention'].includes(proposal.kind)) {
      if (!rival || !random.occurs(0.16 + g.scenario.competition * 0.0035, months)) return
      const budget = Math.round(((g.economy.marketSize * rival.share) / 100) * 0.02)
      if (proposal.kind === 'priceCompetition') {
        if (rival.priceIndex <= 0.68 || rival.cash < budget * 0.5) return
        rival.priceIndex = Math.max(0.65, rival.priceIndex * (1 - random.between(0.01, 0.035)))
        rival.strategy = '가격 경쟁'
      } else {
        if (rival.cash < Math.max(1, budget) * 2) return
        rival.cash -= budget
        if (proposal.kind === 'researchInvestment') {
          rival.strategy = '기술 투자'
          rival.technology = Math.min(99, rival.technology + random.between(0.5, 1.4))
        } else {
          rival.strategy = '고객 유지'
          rival.brand = Math.min(99, rival.brand + random.between(0.5, 1.3))
        }
      }
      this.publish(
        {
          title: rival.name + ' · ' + rival.strategy,
          description: proposal.reason,
          category: 'market',
          severity: 'info',
          duration: 2,
        },
        'ai',
        proposal.reason,
        rival.id,
        {
          probability: WorldRandom.probability(0.16 + g.scenario.competition * 0.0035, months),
          probabilityBasis: '재무 조건을 충족한 경쟁사 행동 제안의 기간 내 실행 확률',
          exposure: `경쟁 강도 ${g.scenario.competition}/100`,
        },
      )
      return
    }
    if (!employee || !random.occurs(0.16 + (100 - employee.satisfaction) * 0.003, months)) return
    const pay = proposal.kind === 'payNegotiation'
    this.publish(
      {
        title: employee.name + ' · ' + (pay ? '보상 협의 제안' : '업무 절차 개선안'),
        description: proposal.reason,
        category: 'people',
        severity: 'info',
        duration: 2,
      },
      'ai',
      proposal.reason,
      employee.id,
      {
        probability: WorldRandom.probability(0.16 + (100 - employee.satisfaction) * 0.003, months),
        probabilityBasis: '재직자가 해당 조건에서 제안을 제출할 기간 내 확률',
        exposure: `업무 만족도 ${Math.round(employee.satisfaction)}/100`,
      },
    )
    const item = g.events.at(-1)!
    item.options.unshift(
      pay
        ? {
            id: item.id + '-neg',
            kind: 'delegate',
            targetId: employee.id,
            title: '연봉 조정안 수락',
            amount: Math.round(employee.annualSalary * 1.035),
          }
        : {
            id: item.id + '-improve',
            kind: 'project',
            title: '현장 개선 실험',
            amount: Math.round(Math.min(g.accounts.cash * 0.015, g.monthlyBase * 0.025)),
            duration: 2,
          },
    )
  }

  delegateRoutineWork() {
    const g = this.game
    if (
      !/전략|주요/.test(g.scenario.intervention) ||
      !/위임|분권|팀장|자율/.test(g.scenario.authority)
    )
      return
    const manager = g.employees.find((p) => p.status === 'active' && /팀장|임원|부장/.test(p.role))
    if (!manager) return
    g.events
      .filter(
        (e) =>
          e.turn === g.turn &&
          !e.resolved &&
          e.severity === 'info' &&
          ['people', 'supply'].includes(e.category),
      )
      .forEach((e) => {
        if (e.category === 'people' && e.actorId === manager.id) return
        e.resolved = true
        e.response = manager.name + ' · 관련 인력의 의견을 접수하고 현 운영 기준을 유지했습니다.'
        g.decisions.push({
          id: 'delegated-' + e.id,
          kind: 'hold',
          title: '위임 업무 검토',
          turn: g.turn,
          date: g.date,
          actorId: manager.id,
          eventId: e.id,
          background: e.cause,
          outcome: e.response,
        })
      })
  }

  generate(random: WorldRandom, months: number) {
    const g = this.game,
      e = g.economy
    const risk = g.policies.find((p) => p.kind === 'risk')?.intensity ?? 0
    const exposure = 0.55 + g.scenario.eventFrequency / 100 + g.divisions.length * 0.04
    const incidentProbability = WorldRandom.probability(
      (0.05 + g.scenario.eventFrequency * 0.009) * exposure,
      months,
    )
    if (random.sample() >= incidentProbability) return
    const pool: Array<{
      category: EventProposal['category']
      title: string
      description: string
      cause: string
      actor?: string
    }> = [
      {
        category: 'market',
        title: '경쟁사의 가격 정책 변경',
        description: '동일 고객군을 두고 경쟁하는 업체가 판매 조건을 재검토하고 있습니다.',
        cause: '경쟁 강도와 구매력 변동',
        actor: g.competitors.find((c) => c.status === 'active')?.id,
      },
      {
        category: 'supply',
        title: '공급 단가 재협상',
        description: '공급사가 에너지와 원재료 비용 변동을 반영해 납품 조건 조정을 요청했습니다.',
        cause: `원재료 지수 ${e.materials.toFixed(1)}`,
      },
      {
        category: 'opportunity',
        title: '신규 고객군의 도입 문의',
        description:
          '영업 채널에 신규 문의가 접수되었습니다. 검증과 납품 역량이 실제 수주를 좌우합니다.',
        cause: `소비심리 지수 ${e.confidence.toFixed(1)}`,
      },
      {
        category: 'regulation',
        title: '산업 기준 개정 협의',
        description:
          '업계에서 새 기준을 논의하고 있습니다. 준수 비용과 적용 일정을 검토할 시점입니다.',
        cause: g.scenario.regulation,
      },
      {
        category: 'research',
        title: '공정 개선 아이디어',
        description: '기술 검토 중 반복 작업을 줄일 수 있는 개선안이 제안되었습니다.',
        cause: '현장 운영의 기술 축적',
      },
      ...(g.employees.some((p) => p.status === 'active')
        ? [
            {
              category: 'people' as const,
              title: '실무진의 운영 개선 제안',
              description:
                '담당자들이 업무 배분과 고객 대응 절차를 함께 검토해 달라고 요청했습니다.',
              cause: '업무량과 개인의 역할 기대',
              actor: g.employees.find((p) => p.status === 'active')?.id,
            },
          ]
        : []),
      ...(g.accounts.debt < 0
        ? [
            {
              category: 'finance' as const,
              title: '금융기관의 신용 재심사',
              description: '은행이 현금흐름과 담보 가치를 확인하기 위해 자료를 요청했습니다.',
              cause: '대출 계약의 재심사',
            },
          ]
        : []),
    ]
    const recent = new Set(g.events.slice(-2).map((item) => item.title))
    const eligible = pool.filter((option) => !recent.has(option.title))
    if (!eligible.length) return
    const topic = eligible[Math.floor(random.sample() * eligible.length)]
    const critical =
      random.sample() < (0.09 + 0.05 * (g.status === 'distressed' ? 1 : 0)) * (1 - risk * 0.006)
    this.publish(
      {
        title: topic.title,
        description: topic.description,
        category: topic.category,
        severity: critical ? 'critical' : random.sample() < 0.45 ? 'warning' : 'info',
        duration: Math.floor(random.between(1, 5)),
      },
      'engine',
      topic.cause,
      topic.actor,
      {
        probability: incidentProbability / eligible.length,
        probabilityBasis:
          '일반 외부 사건 경로에서 이번 기간 이 유형이 선택될 확률 · 심각도는 별도 판정',
        exposure: `운영 사업부 ${g.divisions.length}개 · 위험 관리 강도 ${risk}/100 · 후보 사건 ${eligible.length}개`,
      },
    )
  }
}

export class OperatingCycle {
  readonly industry: Industry
  readonly ledger: GeneralLedger
  constructor(
    readonly game: GameState,
    readonly random: WorldRandom,
    readonly months: number,
  ) {
    this.industry = new Industry(game.scenario.industry, game.scenario.industrySettings)
    this.ledger = new GeneralLedger(game, game.turn, game.date)
  }

  projects() {
    const g = this.game
    const workers = g.employees.filter((p) => p.status === 'active')
    const byId = new Map(g.projects.map((p) => [p.id, p]))
    const completed = new Set(g.projects.filter((p) => p.status === 'completed').map((p) => p.id))
    const active = g.projects.filter((project) => {
      if (!['active', 'delayed'].includes(project.status) || project.reviewStatus === 'pending')
        return false
      if (project.prerequisiteId && !completed.has(project.prerequisiteId)) {
        project.status = 'delayed'
        const prerequisite = byId.get(project.prerequisiteId)
        if (
          prerequisite?.status === 'failed' &&
          !g.events.some((e) => e.actorId === project.id && e.title === '선행 프로젝트 실패')
        ) {
          new IncidentDesk(g).publish(
            {
              title: '선행 프로젝트 실패',
              description: `${project.name} 진행에 필요한 선행 결과를 확보하지 못했습니다. 대체 계획을 검토해 주세요.`,
              category: 'research',
              severity: 'warning',
              duration: 3,
            },
            'engine',
            prerequisite.name,
            project.id,
          )
          const event = g.events.at(-1)!
          event.options.unshift({
            id: event.id + '-replan',
            kind: 'project',
            title: '선행조건 재검토 후 해제',
            targetId: project.id,
            prerequisiteId: null,
          })
        }
        return false
      }
      return true
    })
    active.forEach((project) => {
      const owner = workers.find((p) => p.id === project.ownerId)
      if (!owner && workers.length) project.ownerId = workers[0].id
      const congestion = workers.length
        ? Math.min(1, (workers.length + 0.8) / Math.max(1, active.length))
        : 0.27
      const skill = owner?.skill ?? 48
      if (!project.forecast) project.forecast = project.budget
      if (this.random.occurs(project.risk / 2600, this.months) && project.progress < 90) {
        project.forecast = Math.round(project.forecast * (1 + this.random.between(0.03, 0.13)))
      }
      const remaining = Math.max(0, project.forecast - project.spent)
      const capacity = Math.min(
        100 - project.progress,
        ((100 * this.months) / project.duration) *
          (0.65 + skill / 170) *
          congestion *
          this.random.between(0.8, 1.14),
      )
      const needed = Math.min(remaining, Math.round((project.forecast * capacity) / 100))
      const approved = Math.min(
        g.accounts.cash,
        Math.max(0, project.budget - project.spent),
        needed,
      )
      const funded = needed ? approved / needed : 1
      project.progress = Math.min(100, project.progress + capacity * funded)
      project.spent += approved
      this.ledger.post(
        project.name,
        project.kind === 'asset'
          ? 'equipment'
          : project.kind === 'research'
            ? 'research'
            : 'overhead',
        'cash',
        approved,
        project.id,
        project.kind === 'asset' ? 'investing' : 'operating',
      )
      if (
        project.forecast > project.budget &&
        project.spent >= project.budget &&
        !g.events.some((e) => e.actorId === project.id && !e.resolved)
      ) {
        new IncidentDesk(g).publish(
          {
            title: '프로젝트 예산 초과',
            description: `${project.name}의 외주·자원 비용 상승으로 예상 원가가 승인 예산을 초과했습니다.`,
            category: 'finance',
            severity: 'warning',
            duration: 3,
          },
          'engine',
          '추가 예산 필요',
          project.id,
        )
        const entry = g.events.at(-1)!
        entry.options.unshift({
          id: entry.id + '-budget',
          title: '수정 예산 승인',
          kind: 'project',
          targetId: project.id,
          amount: Math.max(1, project.forecast - project.budget),
          duration: 1,
        })
      }
      if (
        project.progress >= 99.999 ||
        (g.date >= project.targetDate && project.progress > 96 && needed === remaining)
      ) {
        project.progress = 100
        const chance = project.kind === 'hire' ? 0.008 : project.risk / 650
        if (project.reviewStatus !== 'accepted' && this.random.sample() < chance) {
          project.status = 'failed'
          if (project.kind === 'asset')
            this.ledger.post(
              '미완공 설비 손상',
              'otherExpense',
              'equipment',
              Math.min(g.accounts.equipment, Math.round(project.spent * 0.4)),
              project.id,
            )
          return
        }
        if (project.requiresApproval && project.reviewStatus !== 'accepted') {
          project.reviewStatus = 'pending'
          new IncidentDesk(g).publish(
            {
              title: '프로젝트 검수 요청',
              description: (
                project.name +
                '의 완료 기준을 검토해 주세요. ' +
                project.completion
              ).slice(0, 800),
              category: 'research',
              severity: 'warning',
              duration: 3,
            },
            'engine',
            project.completion,
            project.id,
          )
          const event = g.events.at(-1)!
          event.options.unshift({
            id: event.id + '-accept',
            kind: 'project',
            title: '검수 및 인수 승인',
            targetId: project.id,
            value: 1,
          })
          return
        }
        project.status = 'completed'
        if (project.kind === 'hire') {
          const payroll = new Workforce(g, this.random)
          const salary =
            g.decisions.find((d) => d.id === project.id)?.amount ?? g.scenario.annualSalary
          Array.from({ length: project.plannedHires ?? 1 }).forEach(() =>
            payroll.enroll(undefined, project.divisionId, salary),
          )
        } else if (project.kind === 'research') {
          g.quality = Math.min(100, g.quality + 4)
          g.brand = Math.min(100, g.brand + 1)
        } else if (project.kind === 'expansion') {
          const instruction = g.decisions.find((d) => d.id === project.id)
          const division: GameState['divisions'][number] = {
            id: `division-${g.divisions.length + 1}`,
            name: project.name,
            industry: instruction?.targetId ?? g.scenario.industry,
            industrySettings: instruction?.industrySettings ?? {},
            revenue: 0,
            directCost: 0,
            payroll: 0,
            overhead: 0,
            profit: 0,
            share: 0,
            capacity: Math.max(1, project.budget * 0.32),
            risk: 35,
            headcount: 0,
            metrics: {},
          }
          if (!new Husbandry(g, this.random).establish(division)) {
            project.status = 'failed'
            new IncidentDesk(g).publish(
              {
                title: '신규 사육시설 수용량 부족',
                description:
                  project.name +
                  '의 초기 개체 수가 계획한 정원을 초과해 운영을 개시할 수 없습니다.',
                category: 'supply',
                severity: 'warning',
                duration: 2,
              },
              'engine',
              '시설 정원과 개체 수 불일치',
              project.id,
            )
            return
          }
          g.divisions.push(division)
          const lead = g.employees.find(
            (person) => person.id === project.ownerId && person.status === 'active',
          )
          if (lead) lead.divisionId = division.id
          g.capacity += project.budget * 0.32
          g.monthlyBase += project.budget * 0.15
        } else {
          g.capacity += Math.max(1, project.spent * 0.2)
          g.brand = Math.min(99, g.brand + 1.2)
        }
      } else project.status = g.date > project.targetDate || funded < 0.9 ? 'delayed' : 'active'
    })
  }

  settleLoans() {
    const g = this.game,
      s = g.scenario
    g.contracts
      .filter((c) => c.status === 'active' && c.kind === 'loan')
      .forEach((contract) => {
        const previousDate = g.reports.at(-1)?.date ?? contract.start
        let elapsed = Math.max(contract.elapsed, WorldClock.elapsedMonths(contract.start, previousDate))
        const closing = WorldClock.elapsedMonths(contract.start, g.date)
        const periodRate =
          Math.max(
            0,
            contract.rate +
              (contract.rateType === 'fixed'
                ? 0
                : g.economy.interest - (contract.benchmarkAtSigning ?? s.baseInterestRate ?? s.interestRate)),
          ) / 1200
        const installments = Math.max(1, contract.months - contract.grace)
        const fixedRate = contract.rate / 1200
        let interest = contract.interestRemainder ?? 0
        // A quarterly close can cross three separate principal due dates. Accrue against
        // the amount outstanding in each interval, stopping when the loan is repaid.
        while (elapsed < closing && contract.remaining > 0) {
          const through = Math.min(closing, Math.floor(elapsed) + 1)
          interest += contract.remaining * periodRate * (through - elapsed)
          const eligible = Math.max(0, through - contract.grace)
          const scheduled = Math.min(
            installments,
            Math.floor((eligible + 1e-7) / contract.interval) * contract.interval,
          )
          const amortized =
            contract.method === 'annuity' && fixedRate > 0
              ? (contract.amount * Math.expm1(scheduled * Math.log1p(fixedRate))) /
                Math.expm1(installments * Math.log1p(fixedRate))
              : (contract.amount * scheduled) / installments
          const mature = through >= contract.months - 1e-7
          const principal = mature ? contract.amount : contract.method === 'bullet' ? 0 : amortized
          const due = Math.max(
            0,
            Math.min(
              contract.remaining,
              Math.round(principal) - (contract.amount - contract.remaining),
            ),
          )
          if (due > 0) {
            const paid = this.ledger.pay('대출 원금 상환', 'debt', due, contract.id, 'financing')
            contract.remaining -= paid
            if (paid >= due) contract.lastPaid = through
            if (contract.remaining === 0) contract.status = 'completed'
            else if (mature && elapsed < contract.months)
              new IncidentDesk(g).publish(
                {
                  title: '대출 상환 기한 도래',
                  description: '미상환 원금이 남아 재협상이 필요합니다.',
                  category: 'finance',
                  severity: 'critical',
                  duration: 2,
                },
                'engine',
                '만기 원금과 가용현금의 차이',
                contract.id,
              )
          }
          elapsed = through
        }
        contract.elapsed = elapsed
        const booked = Math.round(interest)
        contract.interestRemainder = interest - booked
        this.ledger.post('기간 대출 이자', 'interest', 'interestPayable', booked, contract.id)
      })
    this.ledger.pay('이자 지급', 'interestPayable', -g.accounts.interestPayable, 'bank')
  }

  salesAndCosts() {
    const { game: g, months: m, industry } = this,
      s = g.scenario,
      e = g.economy
    const employed = g.employees.filter((p) => p.status !== 'departed' && p.hired < g.date)
    const workers = employed.filter((p) => p.status === 'active')
    const priorities = Object.fromEntries(
      g.policies.map((p) => [p.kind, p.intensity / 100]),
    ) as Record<string, number | undefined>
    const quality = priorities.quality ?? 0,
      welfare = priorities.welfare ?? 0,
      efficiency = priorities.efficiency ?? 0,
      risk = priorities.risk ?? 0
    let marketing = priorities.marketing ?? 0
    const campaign = g.policies.find((p) => p.kind === 'marketing')
    const benchmarkSpend = g.monthlyBase * 0.025
    let monthlyMarketingSpend = benchmarkSpend * marketing
    if (campaign?.monthlyBudget !== undefined) {
      const available = Math.max(
        0,
        g.accounts.cash + g.accounts.wagesPayable + g.accounts.interestPayable,
      )
      const authorized = marketing > 0 ? campaign.monthlyBudget * m : 0
      const spent = this.ledger.accrue(
        '월간 마케팅 예산 집행',
        'advertising',
        'cash',
        Math.min(available, authorized),
        campaign.id,
        'operating',
      )
      monthlyMarketingSpend = spent / m
      marketing = Math.min(marketing, monthlyMarketingSpend / Math.max(1, benchmarkSpend))
    }
    const rivals = g.competitors.filter((c) => c.status === 'active')
    const rivalPrice =
      rivals.reduce((sum, c) => sum + c.priceIndex * c.share, 0) /
      Math.max(
        1,
        rivals.reduce((sum, c) => sum + c.share, 0),
      )
    const mix = g.scenario.competition / 100
    const pricePressure = Math.pow(
      g.priceIndex / (rivalPrice || 1),
      -industry.elasticity * (0.7 + mix * 0.6),
    )
    const labour = (workers.length + 0.8) / Math.max(1, s.employees + 0.8)
    const defect =
      industry.segment === 'factory'
        ? Math.min(0.85, industry.operatingValue(/불량률/, 2) / 100)
        : 0
    const returns =
      industry.segment === 'commerce'
        ? Math.min(0.8, industry.operatingValue(/반품률/, 3) / 100)
        : 0
    const capacity =
      g.capacity * Math.min(1.65, Math.max(0.09, labour) ** 0.62) * e.supply * (1 - defect)
    const season = e.seasonality
    const shocks = g.events.filter(
      (event) => event.turn < g.turn && event.turn + event.duration >= g.turn,
    )
    const supplyRisk = shocks
      .filter((event) => event.category === 'supply' || event.category === 'regulation')
      .reduce(
        (cost, event) =>
          cost +
          (event.severity === 'critical' ? 0.08 : 0.018) *
            (event.resolved ? 0.6 : 1) *
            (1 - risk * 0.55),
        0,
      )
    const marketRisk = shocks.filter((event) => event.category === 'market').length * 0.015
    const goodwill = 0.8 + g.brand * 0.0025 + g.quality * 0.0015
    const pricePerSubscriber = industry.operatingValue(
      /구독.*(?:가격|단가|료|요금)|subscription price/i,
      s.monthlyRevenue / Math.max(1, s.customers),
    )
    const recurringBase =
      industry.segment === 'software'
        ? Math.max(0, g.monthlyBase + (g.customerBase - s.customers) * pricePerSubscriber)
        : g.monthlyBase
    const demand = Math.min(
      e.marketSize * Math.max(0.005, 1 - rivals.reduce((sum, c) => sum + c.share / 100, 0)) * 0.7,
      recurringBase *
        e.demand *
        pricePressure *
        goodwill *
        (1 + marketing * 0.055) *
        (1 - marketRisk),
    )
    let contractedSales = 0
    g.contracts
      .filter((c) => c.status === 'active' && c.kind !== 'loan')
      .forEach((contract) => {
        contract.elapsed = WorldClock.elapsedMonths(contract.start, g.date)
        const cumulative = Math.round(
          contract.amount * Math.min(1, contract.elapsed / contract.months),
        )
        const realized =
          OpeningContracts.due(contract, g.date) ??
          (g.date >= contract.end
            ? contract.remaining
            : Math.max(0, cumulative - (contract.amount - contract.remaining)))
        if (contract.kind === 'lease') {
          const paid = this.ledger.pay(
            '리스 원금 지급',
            'leases',
            realized,
            contract.id,
            'financing',
          )
          contract.remaining -= paid
          if (contract.remaining === 0) contract.status = 'completed'
          return
        }
        if (contract.kind === 'customer') {
          contractedSales += realized
          const unearned = g.ledger.reduce(
            (sum, line) =>
              line.reference === contract.id
                ? sum +
                  (Number(line.credit === 'deferredRevenue') -
                    Number(line.debit === 'deferredRevenue')) *
                    line.amount
                : sum,
            0,
          )
          const deposit = Math.min(unearned, realized)
          this.ledger.post('계약금 매출 인식', 'deferredRevenue', 'sales', deposit, contract.id)
          this.ledger.post(
            '계약 납품 잔금 청구',
            'receivables',
            'sales',
            realized - deposit,
            contract.id,
          )
        } else
          this.ledger.post('계약 서비스 이용', 'costOfSales', 'payables', realized, contract.id)
        contract.remaining -= realized
        if (contract.remaining <= 0 || g.date >= contract.end) contract.status = 'completed'
      })
    const committedDelivery = contractedSales / (m * g.priceIndex)
    const delivery = Math.max(0, Math.min(capacity - committedDelivery, demand))
    const use = Math.min(1, (delivery + committedDelivery) / Math.max(1, capacity))
    const sales = Math.round(delivery * g.priceIndex * m * (1 - returns))
    const segmentWeights = g.divisions.map((d) => {
      const profile =
        d.id === 'division-1' ? industry : new Industry(d.industry, d.industrySettings)
      const headcount = workers.filter((p) => p.divisionId === d.id).length
      const reach = (headcount ? 1 : 0.42) * Math.pow(g.priceIndex, -profile.elasticity * 0.25)
      const payroll = employed
        .filter((p) => p.divisionId === d.id)
        .reduce(
          (total, p) => total + (p.annualSalary / 12) * (p.status === 'leave' ? 0.55 : 1) * m,
          0,
        )
      return {
        id: d.id,
        potential: d.capacity * reach,
        profile,
        headcount,
        payroll,
        care: 0,
        earned: 0,
        direct: 0,
      }
    })
    const potential = segmentWeights.reduce((sum, d) => sum + d.potential, 0)
    let recognized = 0
    segmentWeights.forEach((d, i) => {
      d.earned =
        i === segmentWeights.length - 1
          ? sales - recognized
          : Math.min(sales - recognized, Math.round((sales * d.potential) / Math.max(1, potential)))
      recognized += d.earned
    })
    this.ledger.post('제품·서비스 공급', 'receivables', 'sales', sales, 'division-1')
    const collectionDays = industry.operatingValue(/수금 주기|collection days/i, 0)
    const collectionRate = collectionDays
      ? 1 - Math.exp(-30 / Math.max(1, collectionDays))
      : industry.collection
    const availableCollection = Math.min(0.97, collectionRate * Math.min(1.1, e.confidence / 54))
    const collect = 1 - Math.pow(1 - availableCollection, m)
    this.ledger.accrue(
      '고객 대금 회수',
      'cash',
      'receivables',
      g.accounts.receivables * collect,
      'customers',
      'operating',
    )
    const costRatio =
      (s.variableCostRate / 100) *
      (1 + supplyRisk) *
      ((e.materials / 100) * 0.65 + (e.energy / 100) * 0.35) *
      (1 - efficiency * 0.065)
    const inputIntensity = {
      software: 0.72,
      factory: 1.2,
      farm: 1.15,
      research: 0.88,
      finance: 0.7,
      commerce: 1.25,
      service: 1,
    }
    segmentWeights.forEach((d) => {
      const deliveredSales = d.earned + (d.id === 'division-1' ? contractedSales : 0)
      d.direct = Math.max(
        0,
        Math.round(
          (((deliveredSales * costRatio) / g.priceIndex) * inputIntensity[d.profile.segment]) /
            inputIntensity[industry.segment],
        ),
      )
    })
    const variable = segmentWeights.reduce((sum, d) => sum + d.direct, 0)
    // Customer deliveries use the primary division. Each division incurs costs according
    // to its own method of production, even when the parent is in a different industry.
    const tangible = segmentWeights.filter((d) => d.profile.tangible)
    const inventoryCost = tangible.reduce((sum, d) => sum + d.direct, 0)
    if (tangible.length) {
      const desired = tangible.reduce((sum, d) => {
        const stocking =
          d.profile.segment === 'commerce'
            ? d.profile.operatingValue(/목표 재고 일수/, 20) / 30
            : d.profile.segment === 'factory'
              ? d.profile.operatingValue(/조달 기간/, 20) / 30
              : 0.65
        return sum + (d.direct / m) * (stocking + (e.supply < 0.95 ? 0.25 : 0))
      }, 0)
      const order = Math.max(0, Math.round(inventoryCost + desired - g.accounts.inventory))
      this.ledger.post('원재료 및 상품 매입', 'inventory', 'payables', order, 'suppliers')
      this.ledger.post(
        '판매분 재고 원가',
        'costOfSales',
        'inventory',
        Math.min(inventoryCost, g.accounts.inventory),
        'suppliers',
      )
    }
    this.ledger.post(
      '서비스 제공 원가',
      'costOfSales',
      'payables',
      variable - inventoryCost,
      'suppliers',
    )
    if (g.animals.length) {
      const animalsByDivision = new Map<string, number>()
      g.animals
        .filter((a) => a.bornTurn < g.turn)
        .forEach((a) =>
          animalsByDivision.set(a.divisionId, (animalsByDivision.get(a.divisionId) ?? 0) + 1),
        )
      segmentWeights.forEach((d) => {
        const residents = animalsByDivision.get(d.id) ?? 0
        if (!residents) return
        const unitCare = d.profile.operatingValue(
          /개체당.*(?:관리|사육)비/,
          s.monthlyRevenue * 0.003,
        )
        d.care = this.ledger.accrue(
          '개체별 사육 및 시설 유지비',
          'overhead',
          'payables',
          residents * unitCare * m,
          d.id === 'division-1' ? 'husbandry' : d.id,
        )
      })
    }
    const nominalPayroll = segmentWeights.reduce((sum, d) => sum + d.payroll, 0)
    const wage = this.ledger.accrue(
      '급여 발생',
      'payroll',
      'wagesPayable',
      nominalPayroll,
      'payroll',
    )
    this.ledger.accrue(
      '복리후생비 발생',
      'benefits',
      'payables',
      nominalPayroll * (0.035 + welfare * 0.035),
      'payroll',
    )
    this.ledger.accrue(
      '일반 관리비 발생',
      'overhead',
      'payables',
      (s.fixedCosts * (1 - efficiency * 0.08) +
        s.monthlyRevenue * (risk * 0.009 + quality * 0.01)) *
        m,
      'operations',
    )
    this.ledger.accrue('임차료 발생', 'rent', 'payables', s.rent * m, 'lease')
    if (campaign?.monthlyBudget === undefined)
      this.ledger.accrue(
        '고객 확보 활동',
        'advertising',
        'payables',
        monthlyMarketingSpend * m,
        'sales',
      )
    const amortizable = g.accounts.equipment + g.accounts.buildings + g.accounts.intangibles
    const depreciable = Math.max(0, amortizable + g.accounts.depreciation)
    this.ledger.accrue(
      '자산 감가상각',
      'depreciationExpense',
      'depreciation',
      Math.min(
        depreciable,
        (g.accounts.equipment / 96 + g.accounts.buildings / 360 + g.accounts.intangibles / 120) * m,
      ),
      'fixed-assets',
    )
    const grant = Math.min(g.accounts.restrictedCash, Math.round(wage * 0.2))
    this.ledger.post(
      '지원사업 적격 급여 지급',
      'wagesPayable',
      'restrictedCash',
      Math.min(grant, -g.accounts.wagesPayable),
      'grant',
      'operating',
    )
    this.ledger.post('조건 충족 보조금 수익', 'grantLiability', 'otherIncome', grant, 'grant')
    this.ledger.pay('임직원 급여 지급', 'wagesPayable', -g.accounts.wagesPayable, 'payroll')
    this.ledger.pay(
      '거래처 및 임대료 지급',
      'payables',
      -g.accounts.payables * (1 - Math.pow(0.2, m)),
      'suppliers',
    )
    this.ledger.pay(
      '전기 세금 및 부담금 납부',
      'taxPayable',
      -g.accounts.taxPayable * (1 - Math.pow(0.72, m)),
      'tax-office',
    )
    if (g.accounts.financialAssets > 0) {
      const portfolioRisk =
        industry.segment === 'finance'
          ? Math.min(3, industry.operatingValue(/위험 한도/, 8) / 8)
          : 1
      const reserve =
        industry.segment === 'finance'
          ? Math.min(0.99, industry.operatingValue(/유동성 비중/, 30) / 100)
          : 0
      const yieldRate =
        e.growth * 0.0012 * m +
        this.random.between(-0.012, 0.012) * portfolioRisk * (1 - reserve) * Math.sqrt(m)
      if (yieldRate >= 0)
        this.ledger.post(
          '금융자산 평가이익',
          'financialAssets',
          'otherIncome',
          g.accounts.financialAssets * yieldRate,
          'portfolio',
        )
      else
        this.ledger.post(
          '금융자산 평가손실',
          'otherExpense',
          'financialAssets',
          Math.min(g.accounts.financialAssets, -g.accounts.financialAssets * yieldRate),
          'portfolio',
        )
    }
    this.settleLoans()
    const beforeTax = this.ledger.statements(),
      taxPeriodStart = g.reports.at(-1)?.date ?? s.startDate
    const levies = [
      ...CorporateTax.accrue(s, beforeTax.revenue, taxPeriodStart, g.date, 'turnover'),
      ...CorporateTax.accrue(s, wage, taxPeriodStart, g.date, 'payroll'),
    ]
    levies.forEach((rule) =>
      this.ledger.post(
        '사업 부담금 · ' + rule.name + ' ' + rule.rate + '%',
        'overhead',
        'taxPayable',
        rule.amount,
        rule.id,
      ),
    )
    const taxable = beforeTax.netProfit - levies.reduce((total, rule) => total + rule.amount, 0)
    CorporateTax.accrue(s, taxable, taxPeriodStart, g.date).forEach((rule) => {
      this.ledger.post(
        '기간 법인세 · ' + rule.name + ' ' + rule.rate + '%',
        'tax',
        'taxPayable',
        rule.amount,
        rule.id,
      )
    })
    if (industry.segment === 'software') {
      const churn = Math.min(0.95, industry.operatingValue(/이탈률|churn/i, 2.4) / 100)
      const paidAcquisition =
        monthlyMarketingSpend /
        Math.max(1, industry.operatingValue(/고객 획득 비용|cac/i, pricePerSubscriber * 3))
      const retained = g.customerBase * Math.pow(1 - churn, m)
      const organic =
        s.customers *
        0.024 *
        e.demand *
        pricePressure *
        (0.85 + g.brand * 0.003) *
        (1 + quality * 0.04)
      g.customerBase = Math.max(
        0,
        Math.min(e.marketSize, retained + (organic + paidAcquisition) * m),
      )
    } else
      g.customerBase = Math.max(
        0,
        Math.min(
          e.marketSize,
          g.customerBase *
            (1 + 0.002 * (e.demand - 1) + marketing * 0.002 - (g.priceIndex - 1) * 0.006) ** m,
        ),
      )
    g.monthlyBase = Math.min(
      e.marketSize,
      Math.max(
        0,
        g.monthlyBase * (1 + (e.marketGrowth / 1200) * m * 0.38 + 0.0008 * marketing * m),
      ),
    )
    g.brand = Math.min(
      99,
      Math.max(5, g.brand + (0.05 + marketing * 0.22 + (use > 0.99 ? -0.16 : 0)) * m),
    )
    g.quality = Math.min(
      99,
      Math.max(5, g.quality + (0.02 + quality * 0.24 - (use > 0.99 ? 0.09 : 0)) * m),
    )
    new Workforce(g, this.random).develop(m, use, welfare)
    const statement = this.ledger.statements()
    const totalCapacity = g.divisions.reduce((sum, d) => sum + d.capacity, 0)
    const commonOverhead =
      statement.expenses - wage - segmentWeights.reduce((sum, d) => sum + d.care, 0)
    let leftRevenue = statement.revenue,
      leftCost = statement.revenue - statement.grossProfit,
      leftPayroll = wage,
      leftCommonOverhead = commonOverhead
    g.divisions.forEach((division, i) => {
      const weight = totalCapacity ? division.capacity / totalCapacity : 1 / g.divisions.length
      const last = i === g.divisions.length - 1
      const segment = segmentWeights[i]
      division.revenue = last
        ? leftRevenue
        : Math.min(leftRevenue, segment.earned + (i === 0 ? statement.revenue - sales : 0))
      division.directCost = last
        ? leftCost
        : Math.min(
            leftCost,
            segment.direct + (i === 0 ? statement.revenue - statement.grossProfit - variable : 0),
          )
      division.payroll = last ? leftPayroll : Math.min(leftPayroll, Math.round(segment.payroll))
      const common = last
        ? leftCommonOverhead
        : Math.min(leftCommonOverhead, Math.round(commonOverhead * weight))
      division.overhead = segment.care + common
      leftRevenue -= division.revenue
      leftCost -= division.directCost
      leftPayroll -= division.payroll
      leftCommonOverhead -= common
      division.profit =
        division.revenue - division.directCost - division.payroll - division.overhead
      division.headcount = g.employees.filter(
        (p) => p.status !== 'departed' && p.divisionId === division.id,
      ).length
      division.share = Math.min(100, (division.revenue / Math.max(1, e.marketSize * m)) * 100)
      const profile =
        division.id === 'division-1'
          ? industry
          : new Industry(division.industry, division.industrySettings)
      division.metrics = profile.indicators(
        division.revenue,
        g.customerBase * weight,
        use,
        division.directCost,
        division.headcount,
        m,
      )
      const residents = g.animals.filter((a) => a.divisionId === division.id)
      const confirmedPlans = division.id === g.divisions[0].id ? (s.operatingPlans ?? []).filter((plan) => g.operatingReviews?.[plan.id]?.status === 'confirmed') : []
      const intakePlans = confirmedPlans.filter((plan) => plan.kind === 'intake')
      const confirmedIntake = intakePlans.reduce((total, plan) => total + (g.operatingReviews?.[plan.id]?.quantity ?? 0), 0)
      if (intakePlans.length) {
        division.metrics['입식 확인 개체 수'] = confirmedIntake
        division.metrics['사육 개체 수'] = residents.length + confirmedIntake
      }
      const sites = confirmedPlans.filter((plan) => plan.kind === 'facility' && plan.unit === '동')
      if (sites.length) division.metrics['확인된 시설 동수'] = sites.reduce((total, plan) => total + (g.operatingReviews?.[plan.id]?.quantity ?? 0), 0)
      if (residents.length) {
        division.metrics['사육 개체 수'] = residents.length + confirmedIntake
        division.metrics['미성숙 개체 수'] = residents.filter((a) => a.status === 'juvenile').length
        division.metrics['평균 건강 지수'] = Math.round(
          residents.reduce((sum, a) => sum + a.health, 0) / residents.length,
        )
      }
    })
    return { utilization: use, season }
  }

  assessSolvency() {
    const g = this.game,
      m = this.months,
      a = g.accounts
    const pastDue =
      -(a.wagesPayable + a.interestPayable) + Math.max(0, -a.payables - g.monthlyBase * 0.65)
    const overdue = g.contracts.filter(
      (c) =>
        (c.kind === 'loan' || c.kind === 'lease') &&
        c.status === 'active' &&
        c.remaining > 0 &&
        g.date >= c.end,
    )
    const operatingShortfall =
      pastDue > a.cash + Math.max(1, g.monthlyBase * 0.15) || (g.metrics.equity < 0 && a.cash <= 0)
    const overdueMonths = overdue.reduce(
      (longest, c) => Math.max(longest, WorldClock.elapsedMonths(c.end, g.date)),
      0,
    )
    const shortfall = operatingShortfall || overdue.length > 0
    const elapsedInDistress = operatingShortfall ? m : Math.min(m, overdueMonths)
    g.distressMonths = shortfall
      ? g.distressMonths + elapsedInDistress
      : Math.max(0, g.distressMonths - m * 2)
    const before = g.status
    g.status =
      g.distressMonths >= 3 - 1e-8
        ? 'bankrupt'
        : g.distressMonths > 0.35 || overdue.length > 0
          ? 'distressed'
          : g.status === 'restructuring' && g.distressMonths > 0
            ? 'restructuring'
            : 'operating'
    if (before !== g.status && g.status !== 'operating')
      new IncidentDesk(g).publish(
        {
          title: g.status === 'bankrupt' ? '지급불능 및 회생 협의' : '단기 유동성 경보',
          description:
            '상환 기한이 지난 채무와 현금 부족이 확인되었습니다. 채권자와 상환 일정 조정을 협의할 수 있습니다.',
          category: 'finance',
          severity: 'critical',
          duration: 3,
        },
        'engine',
        '만기 채무와 실현된 영업현금흐름',
      )
  }
}
