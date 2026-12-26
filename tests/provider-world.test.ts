import { describe, expect, it, vi } from 'vitest'
import { GameEngine } from '../src/domain/engine'
import { GameMaster, RemoteAIProvider } from '../src/ai'
import { ScenarioCatalog } from '../src/scenario/catalog'
import { DesktopAI } from '../src/storage/desktop'

describe('회사 설명과 별도로 지정한 현실 여건', () => {
  const draft = {
    ...ScenarioCatalog.suggest('제조업'),
    country: '대한민국',
    region: '대전',
    startDate: '2025-05-30',
    growthRate: 1.8,
    inflation: 2.23,
    baseInterestRate: 2.5,
    exchangeRate: 1372,
    regulation: '사용자 가정',
  }
  const story =
    '2020년 프랑스의 정책 금리는 40%라고 들었습니다. 회사명은 “솔봄”, 대표자는 김솔입니다. 직원 8명, 자본금 1억원, 가용현금 3천만원. 목표는 직원 복지입니다.'
  const world = {
    country: draft.country,
    region: draft.region,
    currency: draft.currency,
    startDate: draft.startDate,
    inflation: draft.inflation,
    growthRate: draft.growthRate,
    baseInterestRate: draft.baseInterestRate,
    exchangeRate: draft.exchangeRate,
    regulation: draft.regulation,
    sources: draft.sources,
    marketMaturity: draft.marketMaturity,
    competition: draft.competition,
    taxRate: draft.taxRate,
  }
  it('모델 없이 회사·대표자·인력·자본을 구조화하고 선택된 경제 환경을 보존한다', async () => {
    const { value } = await new GameMaster().scenario(draft, story)
    expect(value).toMatchObject({
      ...world,
      companyBackground: story,
      companyName: '솔봄',
      founder: '김솔',
      employees: 8,
      capital: 100000000,
      cash: 30000000,
      goals: ['직원 복지'],
    })
  })
  it('원격 응답의 세계 변경안은 배제하고 명시한 금액과 통화를 모든 제공자에서 검증한다', async () => {
    const remote = new GameMaster(new RemoteAIProvider({ provider: 'openai', model: 'local-fixture' }))
    const request = vi.spyOn(DesktopAI, 'complete').mockResolvedValue(
      JSON.stringify({
        companyName: '솔봄',
        industry: '제조업',
        cash: 7,
        currency: 'EUR',
        region: '파리',
        country: '프랑스',
        startDate: '1990-01-01',
        inflation: 70,
        growthRate: -12,
        baseInterestRate: 40,
        exchangeRate: 12,
        sources: [{ title: '미확인 통계' }],
        regulation: '허구 정책',
        competition: 91,
        taxRate: 98,
      }),
    )
    try {
      const { value, notice } = await remote.scenario(draft, story)
      expect(notice).toBeUndefined()
      expect(value).toMatchObject({
        ...world,
        companyBackground: story,
        companyName: '솔봄',
        capital: 100000000,
        cash: 30000000,
      })
      await expect(remote.scenario(draft, '자본금은 2만 유로')).rejects.toThrow('통화')
      expect(request).toHaveBeenCalledTimes(1)
    } finally {
      request.mockRestore()
    }
  })
})

describe('공동 브랜드의 사업자와 미래 운영 계획', () => {
  const draft = ScenarioCatalog.suggest('소프트웨어 및 SaaS')
  const story = [
    '회사명은 솔바람, 대표자는 이솔봄 박가람. 총 2명으로, 대표자 2명은 전직 소프트웨어 프로그래머였음.',
    '법인이 아니고 현재 두 개의 개인사업자로 운영 중인 브랜드로, 서로 독립 경영한다.',
    '현재 땅 약 1,600평, 브리딩센터 건설 중 (12월 내 완공 예정). 플라이트 4개, 개별 케이지 최대 60개 설치 계획.',
    '앵무새 38마리(노말 33마리, 파이드 5마리)는 3월에 입식 예정. 12마리는 가을쯤 입식 예정.',
    '솔빛시 해솔면 가람리 21번지와 22번지. 박가람은 21번지 소유주고 이솔봄은 22번지 소유주입니다.',
  ].join(' ')
  it('전직·대표·계획을 현업 업종·급여대상·개시 자산으로 오인하지 않는다', async () => {
    const gm = new GameMaster()
    const { value, statedEmployees } = await gm.scenario(draft, story)
    expect(statedEmployees).toBe(0)
    expect(value).toMatchObject({
      companyName: '솔바람',
      businessOperators: ['이솔봄', '박가람'],
      legalForm: '개인사업자',
      cofounders: '',
      region: '솔빛시',
      industry: '농업 및 축산업',
      employees: 0,
      industrySettings: {
        '사업장 소재지': '솔빛시 해솔면 가람리 21번지와 22번지',
        '이솔봄 소유 필지': '22번지',
        '박가람 소유 필지': '21번지',
        '브랜드 전체 부지 면적 (평)': 1600,
        '건설 중 시설 · 플라이트 (개)': 4,
        '건설 중 시설 · 개별 케이지 한도 (개)': 60,
        '시설 완공 계획': '12월 내 완공 예정',
        '개체 수': 0,
        '사육시설 상태': '건설 중',
      },
    })
    expect(value.industrySettings['입식 계획']).toContain('가을쯤 입식 예정')
    const game = GameEngine.create({ ...value, founder: '이솔봄' }, 1)
    expect(game.employees).toHaveLength(0)
    expect(game.facilities).toHaveLength(0)
    expect(game.animals).toHaveLength(0)
    expect((await gm.questions(value, story)).value.length).toBeGreaterThan(0)
    const pinned = await gm.scenario({ ...draft, region: '서울' }, story, ['region'])
    expect(pinned.value.region).toBe('서울')
    expect(pinned.value.industrySettings['사업장 소재지']).toContain('솔빛시')
  })
  it('대표가 불명확한 독립 사업자는 이름 확인이 필요하며 소유자를 추정하지 않는다', async () => {
    const gm = new GameMaster()
    const unknown = await gm.scenario(
      draft,
      '대표자는 미정입니다. 두 개의 개인사업자가 독립 운영하는 브랜드입니다.',
    )
    expect(unknown.value.businessOperators).toEqual([])
    expect(unknown.statedEmployees).toBeUndefined()
    const qualified = await gm.scenario(
      draft,
      '대표자는 이솔봄 박가람. 개인사업자 두 개가 독립 운영한다. 박가람은 21번지에 출근하고 이솔봄은 22번지 소유주가 아니다. 최새봄은 23번지 소유자다.',
    )
    expect(
      Object.keys(qualified.value.industrySettings).filter((k) => k.endsWith('소유 필지')),
    ).toEqual([])
    const single = await gm.scenario(
      qualified.value,
      '회사명은 솔길, 대표자 이솔봄. 개인사업자. 대표 포함 4명. 내년 직원 10명 채용 예정.',
    )
    expect(single.value).toMatchObject({ founder: '이솔봄', legalForm: '개인사업자', employees: 3 })
    expect(single.value.businessOperators).toBeUndefined()
    expect((await gm.scenario(draft, '대표자 이솔봄. 직원 2명.')).value.employees).toBe(2)
    const supplier = await gm.scenario(
      draft,
      '거래처는 두 개의 개인사업자이며 거래처 주소는 솔빛시 해솔면 가람리 21번지입니다.',
    )
    expect(supplier.value.businessOperators).toBeUndefined()
    expect(supplier.value.region).toBe(draft.region)
  })
  it('원격 응답의 공동 법인·직원·다른 지역 제안이 명시된 독립 운영 범위를 덮어쓰지 않는다', async () => {
    const gm = new GameMaster({
      generate: async () => ({
        companyName: '솔바람',
        industry: '소프트웨어 및 SaaS',
        legalForm: '주식회사',
        founder: '공동 대표',
        cofounders: '서로 합병',
        employees: 8,
        region: '도쿄',
        staff: [{ name: '대표1', role: '개발자' }],
        industrySettings: { '개체 수': 64 },
      }),
    })
    const { value, statedEmployees } = await gm.scenario(draft, story)
    expect(statedEmployees).toBe(0)
    expect(value).toMatchObject({
      legalForm: '개인사업자',
      industry: '농업 및 축산업',
      region: '솔빛시',
      cofounders: '',
      staff: [],
      employees: 0,
      businessOperators: ['이솔봄', '박가람'],
      industrySettings: { '개체 수': 0 },
    })
  })
  it('현재 사육하는 개체와 추가 입식 예정 개체를 구분한다', async () => {
    const { value } = await new GameMaster().scenario(
      draft,
      '앵무새 브리딩센터에서 현재 사육 중인 개체 3마리. 8마리는 5월 입식 예정.',
    )
    expect(value.industrySettings['개체 수']).toBe(3)
    expect(GameEngine.create(value, 7).animals).toHaveLength(3)
  })
})
