import { GameEngine, ScenarioSchema, type GameState } from './domain'
import { GameSaves, type SaveSlot } from './storage'

/** A playable example. Starting a new world always opens the scenario editor. */
export class ExampleWorld {
  readonly frames: GameState[]
  constructor() {
    let state = GameEngine.create(
      ScenarioSchema.parse({
        companyName: '오르빗 랩스',
        industry: '소프트웨어 · SaaS',
        startDate: '2026-01-01',
        foundedDate: '2023-03-01',
        role: '기존 기업의 대표이사',
        businessModel: '기업용 협업 소프트웨어 구독',
        region: '서울',
        employees: 10,
        founder: '대표이사',
        monthlyRevenue: 72000000,
        cash: 320000000,
        capital: 300000000,
        debt: 40000000,
        equipment: 52000000,
        annualSalary: 35400000,
        customers: 380,
        industryGrowth: 16,
        goals: ['장기적인 기업 성장', '기술 혁신'],
        initialContracts: ['업무 관리 플랫폼 공급'],
        technologies: ['워크플로 자동화'],
        eventFrequency: 85,
      }),
      42,
    )
    this.frames = [state]
    Array.from({ length: 8 }, (_, index) => index).forEach((index) => {
      if (index === 1 || index === 4)
        state = GameEngine.decide(state, {
          id: 'demo-hire-' + index,
          kind: 'hire',
          title: '고객 성공팀 채용',
          duration: 2,
          amount: 38000000,
        })
      if (index === 3)
        state = GameEngine.decide(state, {
          id: 'demo-partner',
          kind: 'contract',
          title: '기업 고객 장기 구독 계약',
          amount: 144000000,
          duration: 12,
        })
      if (index === 5)
        state = GameEngine.decide(state, {
          id: 'demo-rd',
          kind: 'research',
          title: '데이터 분석 엔진 개발',
          amount: 40000000,
          duration: 9,
        })
      if (index === 6)
        state = GameEngine.decide(state, {
          id: 'demo-project',
          kind: 'project',
          title: '엔터프라이즈 제품 출시',
          amount: 24000000,
          duration: 7,
        })
      if (index < 6)
        state.events
          .filter((e) => !e.resolved)
          .forEach((e) => {
            state = GameEngine.resolve(state, e.id, {
              id: 'demo-review-' + e.id,
              kind: 'hold',
              title: '현행 계획 유지',
            })
          })
      this.frames[index] = state
      state = GameEngine.advance(state, { requestId: 'demo-close-' + index })
      this.frames.push(state)
    })
  }
  async save(): Promise<SaveSlot> {
    return GameSaves.create(this.frames, this.frames[0].scenario.companyName)
  }
}
