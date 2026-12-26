import { expect, test } from '@playwright/test'

test('구버전 문서의 원문을 새 세계로 재분석하고 지나간 턴·원장·백업을 그대로 보존한다', async ({
  page,
}) => {
  const story =
    '회사명은 봄날농원, 대표자는 김가람 이여름. 총 2명으로 대표자 2명은 전직 소프트웨어 프로그래머로 김가람은 풀스택 개발자, 이여름은 프론트 개발자였음. 두 개의 개인사업자가 독립 경영하는 브랜드입니다. 1억 3천만원의 자본금 중 7천만원은 소모함. 현재 10억정도의 부채가 있습니다. 10억 대출은 농신보 대출로 5년거치 20년 균등상환, 1.5% 고정 금리입니다. 내년 2월부터 육성지원자금으로 3년동안 첫 1년은 110씩, 2년차엔 105, 3년차엔 85씩 지급합니다. 솔빛시에서 3년이 지나면 2년동안 매월 100씩 추가로 지원합니다. 김가람 이여름 둘다 각각 받습니다.'
  await page.goto('/')
  await expect(page.getByRole('button', { name: '다음 턴', exact: true })).toBeEnabled()
  const original = await page.evaluate(async (background) => {
    const domain = '/src/domain/index.ts',
      storage = '/src/storage/index.ts'
    const { GameEngine, ScenarioSchema } = (await import(domain)) as typeof import('../../src/domain')
    const { GameSaves } = (await import(storage)) as typeof import('../../src/storage')
    const old = GameEngine.create(
      ScenarioSchema.parse({
        companyName: '옛 저장 농원',
        industry: '농업 및 축산업',
        startDate: '2024-04-30',
        companyBackground: background,
        debt: 48000000,
        interestRate: 5,
        graceMonths: 6,
        repaymentMonths: 60,
        repaymentMethod: 'equalPrincipal',
      }),
      31,
    )
    delete old.contracts[0].rateType
    const save = await GameSaves.create([old, GameEngine.advance(old)], '원장 보존 대상')
    localStorage.setItem('strata.last', save.id)
    return { id: save.id, backup: await GameSaves.backup(save.id) }
  }, story)
  await page.reload()
  await page.getByRole('navigation').getByRole('button', { name: '문서 보관함' }).click()
  const create = page.getByRole('button', { name: '이 배경으로 새 시나리오', exact: true })
  await create.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('나와 회사의 배경')).toHaveValue(story)
  await expect(dialog.getByLabel('시작일', { exact: true })).toHaveValue('2024-04-30')
  await dialog.getByRole('button', { name: '시나리오 검토', exact: true }).click()
  const loan = dialog.getByRole('region', { name: '대출 약정' })
  await expect(loan.getByLabel('대출 상품명', { exact: true })).toHaveValue('농신보 대출')
  await expect(loan.getByLabel('금리 유형', { exact: true })).toHaveValue('fixed')
  await expect(loan.getByRole('spinbutton', { name: /^대출 금리/ })).toHaveValue('1.5')
  await expect(loan.getByRole('spinbutton', { name: /^거치기간/ })).toHaveValue('60')
  await expect(loan.getByRole('spinbutton', { name: /^상환기간/ })).toHaveValue('240')
  const method = loan.getByLabel('대출 상환 방식', { exact: true })
  await expect(method).toHaveValue('undecided')
  const support = dialog.getByRole('region', { name: '지원금 지급 일정' })
  await expect(support.locator('summary')).toHaveCount(4)
  await expect(support.locator('summary').first()).toContainText('2025-02-01')
  const scope = dialog.getByRole('region', { name: '독립 사업자 설정' })
  await expect(scope).toContainText('풀스택')
  await expect(scope).toContainText('프론트')
  await scope.getByLabel('경영할 대표자').selectOption('김가람')
  await scope.getByRole('textbox', { name: '사업자 자본금', exact: true }).fill('40000000')
  await scope.getByRole('textbox', { name: '사업자 가용현금', exact: true }).fill('30000000')
  await scope.getByRole('textbox', { name: '사업자 대출 잔액', exact: true }).fill('20000000')
  await scope.getByRole('textbox', { name: '장부에 반영할 토지 금액', exact: true }).fill('0')
  await method.selectOption('annuity')
  await dialog.getByRole('button', { name: '시뮬레이션 시작', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  const result = await page.evaluate(async ({ id }) => {
    const storage = '/src/storage/index.ts'
    const { GameSaves } = (await import(storage)) as typeof import('../../src/storage')
    const slots = await GameSaves.list()
    const current = (await GameSaves.open(slots.find((s) => s.id !== id)!.id)).state
    return {
      oldBackup: await GameSaves.backup(id),
      slots: slots.length,
      oldTurn: (await GameSaves.open(id)).state.turn,
      current: current.scenario,
      turn: current.turn,
      loan: current.contracts.find((c) => c.kind === 'loan'),
    }
  }, original)
  expect(result.oldBackup).toBe(original.backup)
  expect(result.slots).toBe(2)
  expect(result.oldTurn).toBe(1)
  expect(result.turn).toBe(0)
  expect(result.current).toMatchObject({
    founder: '김가람',
    employees: 0,
    startDate: '2024-04-30',
    companyBackground: story,
    interestRate: 1.5,
    repaymentMonths: 240,
  })
  expect(result.current.supportSchedules).toHaveLength(4)
  expect(result.current.operatorProfiles?.['김가람']).toContain('풀스택')
  expect(result.loan).toMatchObject({
    name: '농신보 대출',
    rateType: 'fixed',
    rate: 1.5,
    grace: 60,
    months: 300,
    method: 'annuity',
    amount: 20000000,
  })
})

test('외국 단일 사업자의 구세이브를 가져오면 저장된 지역과 통화에 맞는 새 금액을 제안한다', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: '다음 턴', exact: true })).toBeEnabled()
  const expected = await page.evaluate(async () => {
    const domain = '/src/domain/index.ts',
      storage = '/src/storage/index.ts',
      catalog = '/src/scenario/catalog.ts'
    const { GameEngine } = (await import(domain)) as typeof import('../../src/domain')
    const { GameSaves } = (await import(storage)) as typeof import('../../src/storage')
    const { ScenarioCatalog, industries } = (await import(
      catalog
    )) as typeof import('../../src/scenario/catalog')
    const recommended = ScenarioCatalog.suggest(industries[0], 'USD')
    const old = GameEngine.create(
      {
        ...recommended,
        companyName: '메리디언',
        companyBackground: '회사명은 메리디언입니다. 소프트웨어 구독 서비스를 제공합니다.',
        country: '미국',
        region: '시애틀',
        startDate: '2024-04-30',
      },
      33,
    )
    const slot = await GameSaves.create(old, '미국의 이전 회사')
    localStorage.setItem('strata.last', slot.id)
    return recommended.cash.toLocaleString('ko-KR')
  })
  await page.reload()
  await page.getByRole('navigation').getByRole('button', { name: '문서 보관함' }).click()
  const dialog = page.getByRole('dialog')
  const fromDocument = page.getByRole('button', { name: '이 배경으로 새 시나리오', exact: true })
  await fromDocument.click()
  await expect(dialog.getByLabel('지역', { exact: true })).toHaveValue('시애틀')
  await expect(dialog.getByLabel('통화 코드', { exact: true })).toHaveValue('USD')
  await dialog.getByRole('button', { name: '시나리오 검토', exact: true }).click()
  await dialog.locator('summary').filter({ hasText: '기업의 초기 상태' }).click()
  await expect(dialog.getByLabel('가용현금', { exact: true })).toHaveValue(expected)
  await dialog.getByRole('button', { name: /닫기/ }).click()
  await page.getByRole('button', { name: '새 시나리오', exact: true }).click()
  await dialog.getByRole('button', { name: /자유 입력/ }).click()
  await dialog.getByRole('button', { name: /메리디언의 기존 배경 가져오기/ }).click()
  await expect(dialog.getByLabel('지역', { exact: true })).toHaveValue('시애틀')
  await dialog.getByRole('button', { name: '시나리오 검토', exact: true }).click()
  await dialog.locator('summary').filter({ hasText: '기업의 초기 상태' }).click()
  await expect(dialog.getByLabel('가용현금', { exact: true })).toHaveValue(expected)
})

test('이전 세계의 중복 대출과 개인 수령 기본값을 원문으로 복구해 다른 대표의 장부를 만든다', async ({
  page,
}) => {
  const story = [
    '회사명은 바람농원, 대표자는 김가람 이여름. 두 개의 개인사업자가 독립 경영하는 앵무새 브리딩센터입니다.',
    '농신보 대출 잔액은 두 사업자 합계 10억 원입니다. 대출은 5년 거치 20년 원금균등상환, 연 1.5% 고정금리입니다.',
    '내년 2월부터 육성지원자금으로 3년동안 첫 1년은 110씩, 2년차엔 105, 3년차엔 85씩 들어옵니다.',
    '솔빛시에서 3년이 지나면 2년동안 100씩 줍니다. 이것 역시 김가람 이여름 둘다 각각 받습니다.',
    '두 지원사업의 지원금은 각각 매월 각 사업자 계좌에 입금됩니다.',
    '21번지는 브리딩센터 1동 (창고), 22번지는 관리사 1동 (안내실)으로 되어있습니다.',
    '김가람은 21번지 소유주고 이여름은 22번지 소유주입니다.',
  ].join('\n')
  await page.goto('/')
  await expect(page.getByRole('button', { name: '다음 턴', exact: true })).toBeEnabled()
  const original = await page.evaluate(async (background) => {
    const domain = '/src/domain/index.ts',
      storage = '/src/storage/index.ts'
    const { GameEngine, ScenarioSchema } = (await import(
      domain
    )) as typeof import('../../src/domain')
    const { GameSaves } = (await import(storage)) as typeof import('../../src/storage')
    const owners = ['김가람', '이여름']
    const row = { program: '육성지원자금', account: 'personal', recipients: owners }
    const old = GameEngine.create(
      ScenarioSchema.parse({
        companyName: '바람농원',
        industry: '농업 및 축산업',
        legalForm: '개인사업자',
        businessOperators: owners,
        founder: owners[0],
        startDate: '2026-12-14',
        companyBackground: background,
        cash: 30000000,
        capital: 65000000,
        debt: 1000000000,
        loanName: '농신보 대출',
        loanRateType: 'fixed',
        interestRate: 1.5,
        graceMonths: 60,
        repaymentMonths: 240,
        loanTermBasis: 'afterGrace',
        repaymentMethod: 'equalPrincipal',
        openingAmounts: { debt: 1000000000 },
        operatorBalances: Object.fromEntries(
          owners.map((name) => [
            name,
            { debt: 1000000000, capital: 65000000, cash: 30000000, land: 0 },
          ]),
        ),
        operatingPlans: [
          {
            id: 'facility-1',
            title: '브리딩센터 1동',
            detail: '21번지 브리딩센터 1동 · 창고',
            parcel: '21번지',
            owner: owners[0],
            kind: 'facility',
          },
        ],
        supportSchedules: [
          ...[1100000, 1050000, 850000].map((amount, i) => ({
            ...row,
            id: 'support-stage-' + (i + 1),
            firstPayment: 2027 + i + '-02-01',
            months: 12,
            monthlyAmount: amount,
          })),
          {
            ...row,
            id: 'support-local',
            program: '솔빛시 지원금',
            firstPayment: '2030-02-01',
            months: 24,
            monthlyAmount: 1000000,
          },
        ],
      }),
      93,
    )
    const january = GameEngine.advance(old)
    const february = GameEngine.advance(january)
    const save = await GameSaves.create([old, january, february], '이전 원장')
    localStorage.setItem('strata.last', save.id)
    return {
      id: save.id,
      backup: await GameSaves.backup(save.id),
      received: february.supportReceipts?.[0].account,
    }
  }, story)
  expect(original.received).toBe('personal')
  await page.reload()
  await page.getByRole('navigation').getByRole('button', { name: '문서 보관함' }).click()
  await page.getByRole('button', { name: '이 배경으로 새 시나리오' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: '시나리오 검토', exact: true }).click()
  const scope = dialog.getByRole('region', { name: '독립 사업자 설정' })
  await scope.getByLabel('경영할 대표자').selectOption('이여름')
  await expect(scope.getByRole('textbox', { name: '사업자 대출 잔액', exact: true })).toHaveValue(
    '',
  )
  const grants = dialog.getByRole('region', { name: '지원금 지급 일정' })
  await expect(grants.getByLabel('전체 구간 수령 계좌')).toHaveValue('business')
  await expect(grants.locator('summary')).toHaveCount(4)
  const plans = dialog.getByRole('region', { name: '시설과 운영 일정' })
  await expect(plans.getByLabel('관리사 1동 담당 사업자')).toHaveValue('이여름')
  await scope.getByRole('textbox', { name: '사업자 대출 잔액', exact: true }).fill('375000000')
  await dialog.getByRole('button', { name: '시뮬레이션 시작', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: '다음 턴', exact: true }).click()
  await expect(page.locator('.turn-badge')).toContainText('TURN 01')
  await page.getByRole('button', { name: '다음 턴', exact: true }).click()
  await expect(page.locator('.turn-badge')).toContainText('TURN 02')
  const result = await page.evaluate(async (originalId) => {
    const storage = '/src/storage/index.ts'
    const { GameSaves } = (await import(storage)) as typeof import('../../src/storage')
    const slots = await GameSaves.list()
    const current = (await GameSaves.open(slots.find((slot) => slot.id !== originalId)!.id)).state
    return {
      oldBackupUnchanged: await GameSaves.backup(originalId),
      owners: current.scenario.operatorBalances,
      opening: current.scenario.openingAmounts,
      loan: current.contracts.find((c) => c.kind === 'loan')?.amount,
      plans: current.scenario.operatingPlans,
      schedules: current.scenario.supportSchedules,
      receipt: current.supportReceipts,
      entries: current.ledger.filter((entry) => entry.reference.startsWith('support-payment:')),
    }
  }, original.id)
  expect(result.oldBackupUnchanged).toBe(original.backup)
  expect(result.opening).toMatchObject({ debt: 1000000000, debtScope: 'combined' })
  expect(result.owners).toMatchObject({ 김가람: { debt: 625000000 }, 이여름: { debt: 375000000 } })
  expect(result.loan).toBe(375000000)
  expect(result.plans).toEqual([expect.objectContaining({ parcel: '22번지', owner: '이여름' })])
  expect(result.schedules).toHaveLength(4)
  result.schedules!.forEach((row) =>
    expect(row).toMatchObject({ account: 'business', sourceAccount: 'business' }),
  )
  expect(result.receipt).toEqual([
    expect.objectContaining({
      recipient: '이여름',
      account: 'business',
      date: '2027-02-01',
      amount: 1100000,
    }),
  ])
  expect(result.entries).toEqual([
    expect.objectContaining({ debit: 'restrictedCash', amount: 1100000 }),
  ])
})
