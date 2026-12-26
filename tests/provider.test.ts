import { describe, expect, it, vi } from 'vitest'
import { GameMaster, RemoteAIProvider } from '../src/ai'
import { DesktopAI } from '../src/storage/desktop'
import { GameEngine } from '../src/domain/engine'
import { EventProposalSchema, ScenarioSchema } from '../src/domain/schema'
import { ScenarioCatalog, industries } from '../src/scenario/catalog'

describe('게임 마스터', () => {
  it('자연어의 기업·인력과 별도로 설정한 지역·통화·시작일을 보존한다', async () => {
    const gm = new GameMaster()
    const result = await gm.scenario(
      ScenarioCatalog.suggest(industries[0]),
      '2028년 3월 4일 부산에서 앵무새 브리딩센터를 운영합니다. 회사명은 “초록날개”, 자본금은 1.5억원, 직원 3명입니다.',
    )
    expect(result.value).toMatchObject({
      companyName: '초록날개',
      industry: industries[2],
      region: '서울',
      cash: 150000000,
      employees: 3,
      startDate: '2026-01-01',
    })
    expect(ScenarioSchema.safeParse(result.value).success).toBe(true)
    const questions = await gm.questions(result.value, result.value.businessModel)
    expect(questions.value.some((q) => q.label.includes('혈통'))).toBe(true)
    expect((await gm.scenario(result.value, '일본 도쿄의 제조업 회사')).value).toMatchObject({
      country: '대한민국',
      currency: 'KRW',
      industry: industries[1],
    })
    expect(result.value.sources).toHaveLength(0)
  })
  it('선택한 운영 조건과 산업별 질문을 유지한다', async () => {
    const gm = new GameMaster()
    const draft = ScenarioCatalog.suggest(industries[1])
    draft.cash = 62400000
    draft.companyName = '제조 한림'
    const { value } = await gm.scenario(draft, '')
    expect(value).toMatchObject({ companyName: '제조 한림', cash: 62400000 })
    const { value: questions } = await gm.questions(value, '')
    expect(questions.find((q) => q.label === '주요 공급망')?.choices.length).toBeGreaterThan(1)
    expect(questions.find((q) => q.label === '월 생산능력')?.suggestion).toBe(1200)
  })
  it('한국어 경영 지시를 확인 가능한 약정·정책·정보 요청으로 분류한다', async () => {
    const gm = new GameMaster(),
      s = GameEngine.create(ScenarioCatalog.suggest(industries[0]), 42)
    expect((await gm.interpret('판매 가격을 7% 인하해 주세요', s)).intent).toMatchObject({
      kind: 'price',
      value: -7,
    })
    expect((await gm.interpret('2천만원을 18개월 동안 대출받겠습니다', s)).intent).toMatchObject({
      kind: 'loan',
      amount: 20000000,
      duration: 18,
    })
    expect((await gm.interpret('매월 산업 안전 정책을 유지합니다', s)).intent).toMatchObject({
      kind: 'policy',
      policy: 'risk',
    })
    expect((await gm.interpret('현금 흐름을 알려 주세요', s)).intent.kind).toBe('information')
    await expect(gm.interpret('...', s)).rejects.toThrow()
    await expect(gm.interpret('권한을 위임합니다', s)).rejects.toThrow()
    expect((await gm.interpret(s.employees[0].name + ' 팀장 임명', s)).intent.targetId).toBe(
      s.employees[0].id,
    )
  })
  it('스키마 외 상태 변경안과 불완전한 응답은 폐기하고 로컬 제공자로 복구한다', async () => {
    const gm = new GameMaster({
      async generate() {
        return { event: { title: '외부 요청', payload: { cash: 999 } }, report: '결산', cash: 999 }
      },
    })
    const s = GameEngine.create(ScenarioCatalog.suggest(industries[1]), 42)
    const before = structuredClone(s)
    const proposal = await gm.proposeTurn(s)
    expect(proposal.notice).toBeTruthy()
    expect(EventProposalSchema.safeParse(proposal.event).success).toBe(true)
    expect(s).toEqual(before)
    expect(proposal).not.toHaveProperty('cash')
    expect((await gm.interpret('가격 3% 인하', s)).intent).toMatchObject({ kind: 'price', value: -3 })
    const closed = GameEngine.advance(s, proposal)
    expect((await gm.report(closed)).value).toContain(closed.metrics.revenue.toLocaleString('ko-KR'))
  })
  it('외부 제공자에 과업별 JSON 스키마를 전달하고 객체 응답을 검증한다', async () => {
    const state = GameEngine.create(ScenarioCatalog.suggest(industries[0]), 19)
    const bridge = vi.spyOn(DesktopAI, 'complete')
    const gm = new GameMaster(new RemoteAIProvider({ provider: 'openai', model: 'test-model' }))
    try {
      bridge.mockResolvedValueOnce(
        JSON.stringify({ questions: [{ label: '공급 기간', suggestion: 42, choices: [] }] }),
      )
      expect((await gm.questions(state.scenario, '검증')).notice).toBeUndefined()
      expect(bridge.mock.calls[0][2]).toContain('questions')
      bridge.mockResolvedValueOnce(JSON.stringify(state.scenario))
      expect((await gm.scenario(state.scenario, '검증')).value).toEqual({
        ...state.scenario,
        companyBackground: '검증',
      })
      bridge.mockResolvedValueOnce(
        JSON.stringify({ summary: '결산 기록을 바탕으로 작성한 해설입니다.' }),
      )
      expect(await gm.report(state)).toEqual({ value: '결산 기록을 바탕으로 작성한 해설입니다.' })
      bridge.mockResolvedValueOnce('invalid json')
      expect((await gm.proposeTurn(state)).notice).toBeTruthy()
    } finally {
      bridge.mockRestore()
    }
  })
  it('이해관계자 자신의 동기를 바탕으로 현존하는 행위자의 행동만 제안한다', async () => {
    const game = GameEngine.create(ScenarioCatalog.suggest(industries[1]), 4)
    const gm = new GameMaster()
    const employee = await gm.proposeTurn(game)
    expect(game.employees.some((person) => person.id === employee.actorAction?.actorId)).toBe(true)
    const next = GameEngine.advance(game)
    const rival = await gm.proposeTurn(next)
    expect(next.competitors.some((c) => c.id === rival.actorAction?.actorId)).toBe(true)
    const invalid = new GameMaster({
      async generate() {
        return {
          report: '시장 진단',
          actorAction: { actorId: game.employees[0].id, kind: 'priceCompetition', reason: '매출 확대' },
        }
      },
    })
    const result = await invalid.proposeTurn(game)
    expect(result.actorAction).toBeUndefined()
    expect(result.notice).toContain('보류')
    const injection = new GameMaster({
      async generate() {
        return {
          report: '진단',
          actorAction: {
            actorId: game.employees[0].id,
            kind: 'payNegotiation',
            reason: '보상 검토',
            cash: 123,
          },
        }
      },
    })
    expect((await injection.proposeTurn(game)).notice).toContain('로컬')
  })
  it('오래 전 이름으로 지목한 계약·직원의 원장과 사건·평가를 원본 날짜·ID와 함께 회수한다', async () => {
    let state = GameEngine.create(ScenarioCatalog.suggest(industries[0]), 4)
    const person = state.employees[0]
    state = GameEngine.decide(state, {
      id: 'historic-supply',
      kind: 'contract',
      title: '여름 납품 약정',
      amount: 5000000,
      duration: 5,
    })
    state.events[0].actorId = person.id
    state.feedback.push({
      id: 'historic-feedback',
      turn: 0,
      date: state.date,
      employeeId: person.id,
      authorId: 'founder',
      kind: 'manager',
      assessment: 68,
      comment: '납기 개선 제안',
    })
    const archived = state.events[0].id
    Array.from({ length: 16 }).forEach((_, i) => {
      state = GameEngine.decide(state, { id: 'hold-' + i, kind: 'hold', title: '현상 유지' })
    })
    state.turn = 132
    state.date = '2037-01-01'
    state.reports.push({
      ...state.reports[0],
      id: 'new-report',
      turn: 132,
      date: state.date,
      summary: '여름 납품 약정과 ' + person.name + ' 님의 거래 조건을 재검토했습니다.',
    })
    const bridge = vi.spyOn(DesktopAI, 'complete')
    try {
      const gm = new GameMaster(new RemoteAIProvider({ provider: 'openai', model: 'test-model' }))
      bridge.mockResolvedValueOnce(JSON.stringify({ kind: 'information', title: '과거 계약·평가 조회' }))
      await gm.interpret('2026년 여름 납품 약정과 ' + person.name + ' 평가를 조회해 주세요.', state)
      bridge.mockResolvedValueOnce(JSON.stringify({ summary: '과거 계약 조건을 비교했습니다.' }))
      await gm.report(state)
      bridge.mock.calls.forEach((call) => {
        const context = JSON.parse(call[3]).relatedHistory
        expect(context.contracts[0].id).toBe('historic-supply')
        expect(context.employees[0].id).toBe(person.id)
        expect(context.history.events.records.map((record: { id: string }) => record.id)).toContain(
          archived,
        )
        expect(
          context.history.ledger.records.some(
            (line: { reference: string; date: string }) =>
              line.reference === 'historic-supply' && line.date === '2026-01-01',
          ),
        ).toBe(true)
        expect(context.history.feedback.records[0].id).toBe('historic-feedback')
        expect(context.history.decisions.records.length).toBeLessThanOrEqual(16)
      })
    } finally {
      bridge.mockRestore()
    }
  })
  it('연결 실패 이후에도 같은 확정 상태에서 같은 로컬 제안을 받는다', async () => {
    const gm = new GameMaster({
      async generate() {
        throw new Error('offline')
      },
    })
    const s = GameEngine.create(ScenarioCatalog.suggest(industries[0]), 7)
    expect(await gm.proposeTurn(s)).toEqual(await gm.proposeTurn(s))
  })
})
