import { describe, expect, it } from 'vitest'
import { GameMaster } from '../src/ai'
import { GameEngine, GameStateSchema, ScenarioSchema, type OperatingPlan } from '../src/domain'

const story = [
  '회사명은 솔바람, 대표자는 이솔봄 박가람. 총 2명으로, 대표자 2명은 전직 웹 개발자로 이솔봄은 서버 개발자, 박가람은 프론트 개발자였습니다.',
  '두 개의 개인사업자가 운영하는 공동 브랜드입니다. 브리딩센터 3억 8천만원에 건설중 (12월 내 완공 예정) - 플라이트 4개, 개별 케이지 최대 60개 설치 계획.',
  '왕관 앵무 38마리 (노말 33마리, 파이드 5마리)는 3월에 입식 예정, 청금 마카우 12마리는 5월에 태어난 개체를 가상국에서 수입하여 가을쯤 입식예정.',
  '솔빛시 해솔면 가람리 21번지와 22번지로 되어있고 21번지는 사육동 1동 (보관실 및 운동장), 관리사 1동이 있습니다.',
  '22번지는 사육동 1동 (보관실, 육추실, 검사실)이 있습니다. 박가람은 21번지 소유주고 이솔봄은 22번지 소유주입니다. 서로 독립경영 합니다.',
].join(' ')

const march: OperatingPlan = { id: 'march', kind: 'intake', title: '왕관 앵무 입식 확인', detail: '3월 입식 예정', period: '3월', month: 3, species: '왕관 앵무', quantity: 38, unit: '마리' }
const scenario = ScenarioSchema.parse({ companyName: '일정 테스트', industry: '농업 및 축산업', startDate: '2026-02-21', monthlyRevenue: 0, employees: 0, rent: 0, debt: 0, fixedCosts: 0, equipment: 0, cash: 1000000000, industrySettings: { '개체 수': 0, '사육시설 상태': '건설 중' } })

describe('원문 운영 계획과 실제 확인 기록', () => {
  it('창업자 경력, 필지별 동수·용도 및 두 무리의 계획 시기를 서로 섞지 않는다', async () => {
    const { value } = await new GameMaster().scenario(scenario, story)
    expect(value.operatorProfiles?.이솔봄).toContain('서버')
    expect(value.operatorProfiles?.박가람).toContain('프론트')
    expect(value.employees).toBe(0)
    expect(value.operatingPlans?.filter((plan) => plan.kind === 'facility')).toHaveLength(3)
    expect(value.operatingPlans).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'facility', parcel:'21번지', title:'관리사 1동', quantity: 1 }),
      expect.objectContaining({ kind: 'facility', parcel:'22번지', detail: expect.stringContaining('육추실') }),
      expect.objectContaining({ kind:'completion', month:12, period:'12월 내 완공 예정', budget:380000000 }),
      expect.objectContaining({ kind:'intake', month:3, quantity:38, species:'왕관 앵무', varieties:{노말:33, 파이드:5} }),
      expect.objectContaining({ kind:'hatch', month:5, quantity:12, species:'청금 마카우', origin:'가상국' }),
      expect.objectContaining({ kind:'intake', month:9, endMonth:11, quantity:12, species:'청금 마카우', origin:'가상국' }),
    ]))
    expect(value.operatingPlans?.find((plan) => plan.kind === 'completion')?.paid).toBeUndefined()
    expect(value.operatingPlans?.every((plan) => plan.year === undefined)).toBe(true)
    expect(value.operatingPlans?.filter((plan) => plan.kind !== 'facility').every((plan) => !plan.owner)).toBe(true)
    expect(value.operatingPlans?.filter((plan) => plan.owner === '박가람').map((plan) => plan.parcel)).toEqual(['21번지','21번지'])
    expect(value.operatingPlans?.filter((plan) => plan.owner === '이솔봄').map((plan) => plan.parcel)).toEqual(['22번지'])
    const scoped = GameEngine.create({ ...value, founder:'박가람' }, 5)
    expect(scoped.scenario.operatingPlans).toHaveLength(2)
    expect(scoped.scenario.operatorProfiles).not.toHaveProperty('이솔봄')
    expect(scoped.events.filter((event) => event.operatingPlanId)).toHaveLength(2)
    expect(scoped.facilities).toHaveLength(0)
  })

  it('해당 달에는 확인만 요청하고 수량 정정·결재 뒤 실제 입식 묶음을 한 번 기록한다', () => {
    const before = GameEngine.create({ ...scenario, operatingPlans:[march] }, 4)
    expect(before.events.some((event) => event.operatingPlanId)).toBe(false)
    const due = GameEngine.advance(before, {requestId:'march-close'})
    expect(GameEngine.advance(due, {requestId:'march-close'})).toBe(due)
    const review = due.events.find((event) => event.operatingPlanId === 'march')!
    expect(review.date).toBe(due.date)
    expect(due.operatingReviews?.march).toBeUndefined()
    expect(due.animals).toHaveLength(0)
    expect(() => GameEngine.resolve(due,review.id,{id:'wrong',kind:'contract',title:'임의 수입 계약'})).toThrow()
    const action = {...review.options[0],reviewQuantity:32}
    expect(() => GameEngine.decide(due, action)).toThrow()
    const confirmed = GameEngine.resolve(due, review.id, action)
    expect(confirmed.operatingReviews?.march).toMatchObject({status:'confirmed',quantity:32,date:due.date})
    expect(confirmed.divisions[0].metrics['사육 개체 수']).toBe(32)
    expect(confirmed.animals).toHaveLength(0)
    expect(confirmed.ledger).toEqual(due.ledger)
    expect(confirmed.decisions.at(-1)?.outcome).toContain('32마리')
    expect(GameEngine.resolve(confirmed, review.id, action)).toBe(confirmed)
    const next = GameEngine.advance(GameStateSchema.parse(structuredClone(confirmed)))
    expect(next.events.filter((event) => event.operatingPlanId === 'march')).toHaveLength(1)
    expect(next.divisions[0].metrics['입식 확인 개체 수']).toBe(32)
  })

  it('기지급과 총예산은 구분하고 실제 시설 확인에서도 거래 원장은 건드리지 않는다', async () => {
    const { value } = await new GameMaster().scenario(scenario, '앵무새 브리딩센터 건설 중, 공사 예산 4억원, 공사비 기지급액 1억원. 12월 내 완공 예정.')
    const plan = value.operatingPlans?.find((item)=>item.kind==='completion')!
    expect(plan).toMatchObject({budget:400000000, paid:100000000,month:12})
    const game = GameEngine.create({...scenario, startDate:'2026-12-01', operatingPlans:[plan, { id:'site', title:'관리사', kind:'facility',detail:'21번지 관리사',unit:'동',quantity:1,parcel:'21번지'}]},4)
    const site = game.events.find((event)=>event.operatingPlanId==='site')!
    const registered = GameEngine.resolve(game,site.id,site.options[0])
    expect(registered.divisions[0].metrics['확인된 시설 동수']).toBe(1)
    const completion = registered.events.find((event)=>event.operatingPlanId===plan.id)!
    const confirmed = GameEngine.resolve(registered,completion.id,completion.options[0])
    expect(confirmed.divisions[0].industrySettings['사육시설 상태']).toBe('완공 확인')
    expect(confirmed.ledger).toEqual(game.ledger)
    expect(confirmed.accounts.buildings).toBe(game.accounts.buildings)
  })
  it('분기가 계획 월을 건너뛰어도 확인 시기를 놓치지 않고 연기한 월에만 다시 묻는다', () => {
    const opening = GameEngine.create({...scenario,timeUnit:'quarter',operatingPlans:[march]},6)
    const due = GameEngine.advance(opening)
    const event = due.events.find((entry) => entry.operatingPlanId === march.id)!
    const wrong = {...event.options[1],reviewMonth:due.date.slice(0,7)}
    expect(() => GameEngine.resolve(due,event.id,wrong)).toThrow()
    const deferred = GameEngine.resolve(due,event.id,{...event.options[1],reviewMonth:'2026-10'})
    const august = GameEngine.advance(deferred)
    expect(august.events.filter((entry) => entry.operatingPlanId && !entry.resolved)).toHaveLength(0)
    const november = GameEngine.advance(august)
    expect(november.events.filter((entry) => entry.operatingPlanId && !entry.resolved)).toHaveLength(1)
    expect(november.operatingReviews?.march).toMatchObject({status:'deferred',nextMonth:'2026-10'})
    expect(november.animals).toHaveLength(0)
  })
})
