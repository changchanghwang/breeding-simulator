import { Industry } from '../domain/world'
import { ScenarioSchema, type Scenario } from '../domain/schema'

export const roles = [
  '창업자',
  '기존 기업의 대표이사',
  '중소기업 경영자',
  '대기업 경영진',
  '투자자',
  '연구기관 운영자',
  '농업 또는 축산업 경영자',
]
export const goals = [
  '안정적인 현금흐름',
  '장기적인 기업 성장',
  '수익 극대화',
  '기술 혁신',
  '브랜드 가치',
  '사회적 책임',
  '동물복지 및 환경보전',
  '직원 복지',
  '시장 점유율 확대',
]
export const industries = [
  '소프트웨어 및 SaaS',
  '제조업',
  '농업 및 축산업',
  '유통 및 커머스',
  '금융 및 투자',
  '연구개발',
  '서비스업',
  '복합 사업',
]

export const currencyByCountry: Record<string, string> = {
  대한민국: 'KRW',
  미국: 'USD',
  일본: 'JPY',
  중국: 'CNY',
  영국: 'GBP',
  독일: 'EUR',
  프랑스: 'EUR',
  캐나다: 'CAD',
  호주: 'AUD',
  인도: 'INR',
  브라질: 'BRL',
  싱가포르: 'SGD',
  베트남: 'VND',
}
export const regionsByCountry: Record<string, string[]> = {
  대한민국: [
    '서울',
    '부산',
    '인천',
    '대구',
    '대전',
    '광주',
    '울산',
    '세종',
    '경기',
    '강원',
    '충북',
    '충남',
    '전북',
    '전남',
    '경북',
    '경남',
    '제주',
  ],
  미국: ['뉴욕', '샌프란시스코', '로스앤젤레스', '시카고', '시애틀'],
  일본: ['도쿄', '오사카', '교토', '후쿠오카'],
  중국: ['베이징', '상하이', '선전'],
  영국: ['런던', '맨체스터'],
  독일: ['베를린', '뮌헨'],
  프랑스: ['파리', '리옹'],
  캐나다: ['토론토', '밴쿠버'],
  호주: ['시드니', '멜버른'],
  인도: ['뉴델리', '뭄바이'],
  브라질: ['상파울루', '리우데자네이루'],
  싱가포르: ['싱가포르'],
  베트남: ['하노이', '호찌민'],
}
export const monetaryFields: ReadonlySet<keyof Scenario> = new Set([
  'cash',
  'capital',
  'debt',
  'financialAssets',
  'land',
  'buildings',
  'equipment',
  'intangibles',
  'inventory',
  'initialInvestment',
  'monthlyRevenue',
  'fixedCosts',
  'annualSalary',
  'rent',
  'grant',
  'workingCapital',
])
export const industryMoneyLabel =
  /가격|비용|요금|단가|예산|금액|자본금|연봉|급여|임대료|운전자본|원가|매출|\b(?:CAC|LTV|MRR|ARR|cost|price|budget|salary)\b/i
const currencies = [
  ...new Set([...Object.values(currencyByCountry), ...Intl.supportedValuesOf('currency')]),
]
const currencyDisplay = new Intl.DisplayNames('ko-KR', { type: 'currency' })
export const currencyNames: Record<string, string> = Object.fromEntries(
  currencies.map((code) => [code, code + ' · ' + currencyDisplay.of(code)]),
)

export const questionsByIndustry: Record<string, Record<string, string | number>> = {
  '소프트웨어 및 SaaS': {
    '서비스 유형': '기업용 구독 서비스',
    '기술 스택': '웹 애플리케이션',
    '월 구독 가격': 50000,
    '고객 획득 비용': 150000,
    '월 고객 이탈률 (%)': 3,
    '개발 인력': 3,
  },
  제조업: {
    '주력 제품': '산업 부품',
    '월 생산능력': 1200,
    '설비 가동률 (%)': 70,
    '불량률 (%)': 2,
    '주요 공급망': '지역 원자재 공급업체',
    '조달 기간 (일)': 30,
  },
  '농업 및 축산업': {
    '생산 품목': '작물 재배',
    '시설 수용 규모': 400,
    '성장 주기 (개월)': 3,
    '주요 출하 시기': '가을',
    '건강 관리': '정기 검진',
  },
  '유통 및 커머스': {
    '판매 채널': '온라인 직판',
    '주력 상품': '생활용품',
    '목표 재고 일수': 30,
    '반품률 (%)': 3,
  },
  '금융 및 투자': {
    '운용 전략': '분산 투자',
    '투자 기간 (개월)': 24,
    '유동성 비중 (%)': 30,
    '위험 한도 (%)': 8,
  },
  연구개발: {
    '연구 분야': '산업 응용 기술',
    '연구 기간 (개월)': 18,
    '전임 연구원': 4,
    '기술 성숙 단계': '초기 검증',
  },
  서비스업: { '서비스 유형': '기업 대상 전문 서비스', '월 서비스 용량': 120, '수금 주기 (일)': 30 },
  '복합 사업': { '주력 사업': '서비스', '보조 사업': '유통', '공통비 배부 기준': '매출 비중' },
}
export const breedingQuestions = {
  '대상 품종': '직접 입력',
  '개체 수': 8,
  '개체 건강·혈통 기록': '개체별 기록부',
  '번식 가능 시점': '개체별 성숙도와 검진 결과 기준',
  '사육시설 수용 개체 수': 12,
}

export type ScenarioField = {
  key: keyof Scenario
  label: string
  unit?: string
  options?: string[]
  lines?: boolean
  min?: number
  max?: number
  step?: string
}
export const steps = [
  '역할',
  '산업과 사업 모델',
  '세계와 경제',
  '기업의 초기 상태',
  '재무 조건',
  '인력과 조직',
  '경영 목표',
  '시뮬레이션',
  '산업별 조건',
] as const
export const fields: ScenarioField[][] = [
  [
    { key: 'role', label: '플레이어의 역할', options: roles },
    { key: 'founder', label: '대표자' },
  ],
  [
    { key: 'industry', label: '산업', options: industries },
    {
      key: 'businessModel',
      label: '사업 모델',
      options: [
        '직접 판매',
        '구독 서비스',
        '위탁 생산',
        '도매 납품',
        '중개 수수료',
        '용역 계약',
        '라이선스',
      ],
    },
  ],
  [
    { key: 'country', label: '국가', options: Object.keys(currencyByCountry) },
    { key: 'region', label: '지역' },
    { key: 'startDate', label: '시작일' },
    { key: 'currency', label: '통화 코드', options: currencies },
    { key: 'economicClimate', label: '경제 상황', options: ['보통', '안정', '성장', '침체', '회복'] },
    { key: 'priceLevel', label: '물가 수준 지수', min: 0.01, max: 1000000 },
    { key: 'inflation', label: '연간 물가상승률', unit: '%', min: -20, max: 150 },
    { key: 'baseInterestRate', label: '기준 금리', unit: '%', min: 0, max: 100 },
    { key: 'growthRate', label: '경제성장률', unit: '%', min: -40, max: 80 },
    { key: 'exchangeRate', label: '환율 기준값', min: 1e-6, max: 1000000 },
    { key: 'marketMaturity', label: '시장 성숙도', unit: '/ 100', min: 0, max: 100 },
    { key: 'industryGrowth', label: '산업 성장률', unit: '%', min: -50, max: 100 },
    { key: 'competition', label: '경쟁 강도', unit: '/ 100', min: 0, max: 100 },
    { key: 'regulation', label: '규제 환경', options: ['보통', '완화', '엄격', '강화 중'] },
  ],
  [
    { key: 'companyName', label: '기업명' },
    { key: 'foundedDate', label: '설립일' },
    {
      key: 'legalForm',
      label: '사업자·조직 형태',
      options: ['주식회사', '유한회사', '개인사업자', '비영리법인', '협동조합'],
    },
    { key: 'cofounders', label: '공동 창업자' },
    {
      key: 'ownership',
      label: '지분 구조',
      options: ['창업자 100%', '창업자 70%, 공동 창업자 30%', '창업자 60%, 기존 투자자 40%'],
    },
    { key: 'capital', label: '자본금' },
    { key: 'cash', label: '가용현금' },
    { key: 'debt', label: '총 대출 원금' },
    { key: 'financialAssets', label: '금융자산' },
    { key: 'land', label: '토지' },
    { key: 'buildings', label: '건물' },
    { key: 'equipment', label: '설비' },
    { key: 'intangibles', label: '무형자산' },
    { key: 'inventory', label: '재고자산' },
    { key: 'customers', label: '기존 고객', unit: '명', min: 0, max: 1e15, step: '1' },
    { key: 'employees', label: '직원 수', unit: '명', step: '1', min: 0, max: 3000 },
    {
      key: 'marketPosition',
      label: '시장 내 위치',
      options: ['신규 진입', '성장 기업', '기존 중견기업', '시장 선도 기업'],
    },
    { key: 'technologies', label: '보유 기술 (한 줄에 하나)', lines: true },
  ],
  [
    { key: 'debt', label: '대출 잔액' },
    { key: 'loanName', label: '대출 상품명' },
    { key: 'loanRateType', label: '금리 유형', options: ['variable', 'fixed'] },
    { key: 'interestRate', label: '대출 금리', unit: '%', min: 0, max: 100 },
    { key: 'graceMonths', label: '거치기간', unit: '개월', step: '1', min: 0, max: 600 },
    { key: 'loanTermBasis', label: '상환기간 산정', options: ['includingGrace', 'afterGrace'] },
    { key: 'repaymentMonths', label: '상환기간', unit: '개월', step: '1', min: 1, max: 1200 },
    {
      key: 'repaymentMethod',
      label: '대출 상환 방식',
      options: ['undecided', 'equalPrincipal', 'annuity', 'bullet'],
    },
    { key: 'repaymentInterval', label: '상환 주기', unit: '개월', step: '1', min: 1, max: 60 },
    { key: 'initialInvestment', label: '초기 외부 투자금' },
    { key: 'monthlyRevenue', label: '초기 월매출' },
    { key: 'fixedCosts', label: '월 고정 운영비' },
    { key: 'variableCostRate', label: '매출 대비 변동비', unit: '%', min: 0, max: 100 },
    { key: 'annualSalary', label: '평균 연봉' },
    { key: 'rent', label: '월 임대료' },
    { key: 'grant', label: '용도 제한 지원금' },
    { key: 'workingCapital', label: '운전자본' },
    { key: 'taxRate', label: '가정한 유효 법인세율', unit: '%', min: 0, max: 100 },
  ],
  [
    { key: 'employees', label: '직원 수', unit: '명', step: '1', min: 0, max: 3000 },
    { key: 'annualSalary', label: '기본 연봉' },
    { key: 'hiringMarket', label: '채용시장', options: ['보통', '인력 부족', '인력 풍부', '채용 과열'] },
    {
      key: 'culture',
      label: '기업문화',
      options: ['협력', '성과 중심', '자율·신뢰', '안정 지향', '혁신 중심'],
    },
    {
      key: 'managementStyle',
      label: '조직 운영 방식',
      options: ['직접 관리', '팀 단위 운영', '사업부 책임 경영', '프로젝트 중심'],
    },
    {
      key: 'authority',
      label: '의사결정 권한 위임',
      options: ['대표 승인', '팀장 위임', '사업부별 위임', '예산 한도 내 위임'],
    },
  ],
  [],
  [
    { key: 'timeUnit', label: '한 턴의 시간', options: ['day', 'week', 'month', 'quarter'] },
    { key: 'uncertainty', label: '경제적 불확실성', unit: '/ 100', min: 0, max: 100 },
    { key: 'eventFrequency', label: '사건 발생 빈도', unit: '/ 100', min: 0, max: 100 },
    { key: 'difficulty', label: '초기 난이도', options: ['표준', '입문', '도전'] },
    { key: 'realism', label: '현실성 수준', options: ['표준', '높음', '엄격'] },
    { key: 'reportDetail', label: '보고서 상세도', options: ['표준', '요약', '상세'] },
    {
      key: 'intervention',
      label: '플레이어 개입 범위',
      options: ['모든 의사결정', '주요 경영 의사결정', '모든 운영', '전략 중심'],
    },
  ],
  [],
]

export const recommendedFields = [
  'cash',
  'capital',
  'employees',
  'customers',
  'monthlyRevenue',
  'annualSalary',
  'fixedCosts',
  'rent',
  'equipment',
  'inventory',
  'variableCostRate',
  'industrySettings',
] as const satisfies readonly (keyof Scenario)[]

export class ScenarioCatalog {
  static suggest(industry: string, currency = 'KRW', context = ''): Scenario {
    const estimatedFactor = (
      {
        KRW: 1,
        USD: 0.00075,
        EUR: 0.0007,
        JPY: 0.11,
        GBP: 0.0006,
        CNY: 0.0053,
        CAD: 0.001,
        AUD: 0.0012,
        INR: 0.064,
        SGD: 0.001,
        BRL: 0.004,
        VND: 18.8,
      } as Record<string, number>
    )[currency]
    // Without a game estimate, initial amounts use the neutral assumption of one unit per USD.
    const factor = estimatedFactor ?? 0.00075
    const segment = new Industry(industry, {}).segment
    const factory = segment === 'factory',
      farm = segment === 'farm',
      software = segment === 'software'
    const template = {
      software: industries[0],
      factory: industries[1],
      farm: industries[2],
      commerce: industries[3],
      finance: industries[4],
      research: industries[5],
      service: /서비스|컨설팅|식당|카페/i.test(industry) ? industries[6] : '',
    }[segment]
    const questions = {
      ...(questionsByIndustry[industry] ??
        questionsByIndustry[template] ?? { '주력 상품 또는 서비스': '', '월 운영 규모': 100 }),
      ...(farm && /브리딩|앵무새|조류|사육|aviary|breeding/i.test(industry + ' ' + context)
        ? {
            ...breedingQuestions,
            '생산 품목': /앵무|반려조/.test(industry + ' ' + context) ? '반려조 사육' : '동물 사육',
          }
        : {}),
    }
    const cash = Math.round((factory ? 420000000 : farm ? 140000000 : 200000000) * factor)
    return ScenarioSchema.parse({
      companyName: '새로운 기업',
      exchangeRate: estimatedFactor === undefined ? 1 : estimatedFactor / 0.00075,
      baseInterestRate: ScenarioSchema.shape.interestRate.parse(undefined),
      industry,
      currency,
      cash,
      capital: cash,
      customers: software ? 1100 : 100,
      employees: factory ? 8 : farm ? 3 : 5,
      monthlyRevenue: Math.round((factory ? 110000000 : farm ? 28000000 : 55000000) * factor),
      annualSalary: Math.round(42000000 * factor),
      fixedCosts: Math.round(3000000 * factor),
      rent: Math.round(2000000 * factor),
      equipment: Math.round((factory ? 185000000 : farm ? 54000000 : 12000000) * factor),
      inventory: Math.round((factory ? 22000000 : farm ? 8000000 : 0) * factor),
      variableCostRate: factory ? 42 : farm ? 34 : software ? 17 : 28,
      goals: [goals[0]],
      industrySettings: Object.fromEntries(
        Object.entries(questions).map(([key, value]) => [
          key,
          typeof value === 'number' && /요금|가격|비용/.test(key) ? Math.round(value * factor) : value,
        ]),
      ),
    })
  }
}
