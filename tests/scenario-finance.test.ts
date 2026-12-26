import { describe, expect, it } from 'vitest'
import { GameMaster } from '../src/ai'
import { KoreanAmount } from '../src/ai/KoreanAmount'
import { GameEngine } from '../src/domain/engine'
import { ScenarioCatalog } from '../src/scenario/catalog'

const sharedBrand =
  '두개의 개인사업자가 운영하는 브랜드입니다. 1억 3천만원의 자본금 중 7천만원을 썼습니다. 현재 땅 약 1600평 (2억 6천만원에 구입), 브리딩센터 3억 8천만원에 건설중 (12월 내 완공 예정) - 플라이트 4개, 개별 케이지 최대 60개 설치 계획. 21번지와 22번지. 박가람은 21번지 소유주고 이솔봄은 22번지 소유주입니다. 솔바람는 하나의 브랜드고, 사업자는 각각 나야해. 서로 독립 경영 하는거야.'
const draft = ScenarioCatalog.suggest('농업 및 축산업')

describe('시작 시점 재무 서술', () => {
  it('각 사업자의 금액이 같거나 달라도 브랜드 잔액으로 합산하지 않고 대표 선택용 원문을 보존한다', async () => {
    const gm = new GameMaster()
    const story =
      '두 개의 개인사업자가 독립 경영합니다. 대표자는 박가람과 이솔봄입니다. 박가람의 자본금 8천만원, 현금 3천만원, 대출 없음. 이솔봄의 자본금 5천만원, 현금 3천만원, 대출 1천만원.'
    const proposal = await gm.scenario(draft, story)
    expect(proposal.value).toMatchObject({
      businessOperators: ['박가람', '이솔봄'],
      companyBackground: story,
      capital: 0,
      cash: 0,
    })
    expect(proposal.financialFacts).toEqual({})
    expect(
      (await gm.scenario(draft, story + ' 브랜드 전체 가용현금은 6천만원.')).financialFacts,
    ).toEqual({ cash: 60000000, cashBasis: 'stated' })
    const unnamed = '두 개의 개인사업자가 독립 경영합니다. 현금 5천만원. 현금 3천만원.'
    expect((await gm.scenario(draft, unnamed)).financialFacts).toEqual({})
    await expect(gm.scenario(draft, story.replace('현금 3천만원', '현금 3천달러'))).rejects.toThrow(
      '통화',
    )
    await expect(gm.scenario(draft, story.replace('현금 3천만원', '현금 -3천만원'))).rejects.toThrow(
      '0 이상',
    )
    await expect(gm.scenario(draft, '한 회사의 가용현금 5천만원. 현재 현금 3천만원.')).rejects.toThrow(
      '여러 금액',
    )
  })
  it('브랜드 자본과 지출에서 잔액을 구하고 대표자 소유 토지와 진행 중 총공사비를 분리한다', async () => {
    const proposal = await new GameMaster().scenario({ ...draft, debt: 1e9 }, sharedBrand)
    expect(proposal.financialFacts).toEqual({
      capital: 130000000,
      spent: 70000000,
      remainingCapital: 60000000,
      cashBasis: 'capitalLessSpent',
      cash: 60000000,
      landPurchasePrice: 260000000,
      constructionBudget: 380000000,
    })
    expect(proposal.value).toMatchObject({
      capital: 130000000,
      cash: 60000000,
      debt: 0,
      land: 0,
      buildings: 0,
    })
    expect(() => GameEngine.create(proposal.value, 31)).toThrow('대표자')
    const state = GameEngine.create(
      {
        ...proposal.value,
        businessOperators: ['박가람', '이솔봄'],
        founder: '박가람',
        capital: 40000000,
        cash: 10000000,
      },
      31,
    )
    expect(state.accounts).toMatchObject({ cash: 10000000, debt: 0, land: 0, buildings: 0 })
  })
  it('원문의 자산, 잔액, 차입이 원격 제안을 덮고 직접 수정한 조건은 유지한다', async () => {
    const gm = new GameMaster({
      async generate() {
        return {
          companyName: '사례',
          industry: draft.industry,
          cash: 1,
          capital: 2,
          debt: 3,
          land: 4,
          buildings: 380000000,
          equipment: 380000000,
        }
      },
    })
    const source =
      '자본금 1억 3천만원 중 7천만원은 이미 소모했습니다. 보유 현금 5천만원, 대출 잔액 2천만원. 회사 토지를 2억 6천만원에 구입했습니다. 브리딩센터 3억 8천만원에 건설 중입니다.'
    const { value, financialFacts } = await gm.scenario({ ...draft, debt: 12345000 }, source, ['debt'])
    expect(financialFacts).toMatchObject({
      capital: 130000000,
      spent: 70000000,
      cash: 50000000,
      cashBasis: 'stated',
      debt: 20000000,
      land: 260000000,
      constructionBudget: 380000000,
    })
    expect(value).toMatchObject({
      cash: 50000000,
      capital: 130000000,
      debt: 12345000,
      land: 260000000,
      buildings: draft.buildings,
      equipment: draft.equipment,
    })
  })
  it('부채 미기재와 명시적 0을 구분하고 대출 계획·기간·공사 예산은 현재 지출에 반영하지 않는다', () => {
    const source =
      '자본금 1억원. 브리딩센터 공사비는 5억원. 12월 내 완공 예정. 대출 2억원을 신청할 예정입니다. 토지 1600평과 40개 케이지가 있습니다.'
    expect(KoreanAmount.opening(source, 'KRW')).toEqual({
      capital: 100000000,
      cash: 100000000,
      cashBasis: 'capitalOnly',
      constructionBudget: 500000000,
    })
    expect(KoreanAmount.opening('부채 없음. 현재 현금 0원.', 'KRW')).toEqual({
      debt: 0,
      cash: 0,
      cashBasis: 'stated',
    })
    expect(KoreanAmount.opening('공사 예산 4억원, 공사비 기지급액 1억원.', 'KRW')).toEqual({
      constructionBudget: 400000000,
      constructionPaid: 100000000,
    })
    expect(KoreanAmount.opening('초기 대출 6개월 거치. 3년 뒤 설비 완공.', 'KRW')).toEqual({})
    expect(
      KoreanAmount.opening('1억 3천만원의 자본금 중 7천만원을 썼습니다. 대출 잔액 2천만원.', 'KRW'),
    ).toEqual({
      capital: 130000000,
      spent: 70000000,
      remainingCapital: 60000000,
      debt: 20000000,
    })
    expect(KoreanAmount.opening('대출 1억원을 전액 상환했습니다.', 'KRW')).toEqual({})
  })
  it('다른 통화, 상충하는 금액과 음수는 재확인을 요청한다', async () => {
    const gm = new GameMaster()
    await Promise.all(
      ['5만 유로의 자본금', '자본금 1억원 중 4만 유로는 소모함', '토지 3만 유로에 매입'].map((source) =>
        expect(gm.scenario(draft, source)).rejects.toThrow('통화'),
      ),
    )
    expect(() => KoreanAmount.opening('자본금 1,50원', 'KRW')).toThrow('자릿수')
    expect(() => KoreanAmount.opening('가용현금 500만원, 현금 700만원', 'KRW')).toThrow('여러 금액')
    expect(() => KoreanAmount.opening('자본금 -5천만원', 'KRW')).toThrow('0 이상')
    expect(() => KoreanAmount.opening('현금 0.3원', 'KRW')).toThrow('정수')
    expect(KoreanAmount.opening('현금 1.15억원', 'KRW').cash).toBe(115000000)
    expect(() => KoreanAmount.read('대출 5천만원과 배당 3천만원')).toThrow('한 번에')
    expect(KoreanAmount.read('3개월간 1억을 대출')?.value).toBe(100000000)
  })
})
