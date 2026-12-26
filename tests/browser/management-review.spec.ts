import { expect, test } from '@playwright/test'

test('취소한 배당의 종류·금액이 다음 대출 신청에 남지 않는다', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('navigation').getByRole('button', { name: '재무 및 회계' }).click()
  const open = page.getByRole('button', { name: '대출 신청 제안' })
  await open.click()
  const form = page.locator('.action-form')
  await form.getByLabel('안건 유형').selectOption('dividend')
  await form.getByLabel('안건명').fill('보류한 배당')
  await form.getByLabel(/금액/).fill('80000')
  await expect(form.getByLabel(/금액/)).toHaveValue('80,000')
  await form.getByRole('button', { name: '취소' }).click()
  await open.click()
  await expect(form.getByLabel('안건 유형')).toHaveValue('loan')
  await expect(form.getByLabel('안건명')).toHaveValue('')
  await expect(form.getByLabel(/금액/)).toHaveValue('')
})

test('결정 기록에서 알림을 누르면 미결 안건이 열리고 정보 요청을 중복 결재하지 않는다', async ({
  page,
}) => {
  await page.goto('/')
  const bell = page.getByRole('button', { name: /안건 알림/ })
  await bell.click()
  await page.getByRole('button', { name: '결정 기록', exact: true }).click()
  await bell.click()
  await expect(page.getByRole('button', { name: /결재 대기/ })).toHaveAttribute('aria-pressed', 'true')
  const agenda = page.locator('.agenda').first()
  const information = agenda.getByRole('button', { name: /근거와 노출 규모 확인/ })
  const letter = await information.locator('b').first().innerText()
  const approve = page.getByRole('button', { name: '선택한 1건 일괄 결재' })
  await information.click()
  await approve.click()
  await expect(agenda.locator('p.notice')).toBeVisible()
  await page.getByLabel('자유 입력 경영 지시').fill('제품 가격 2% 인하')
  await page.getByRole('button', { name: '지시 해석' }).click()
  await page.getByRole('button', { name: '지시 승인' }).click()
  await expect(page.locator('.proposal')).toHaveCount(0)
  await information.click()
  await approve.click()
  await expect(page.getByRole('status')).toContainText('이미 처리된 결정입니다.')
  await agenda.getByRole('button', { name: '다른 조건 제안' }).click()
  await page.getByLabel('자유 입력 경영 지시').fill(letter + '안')
  await page.getByRole('button', { name: '지시 해석' }).click()
  await page.getByRole('button', { name: '지시 승인' }).click()
  await expect(page.locator('.proposal')).toHaveCount(0)
  await page.getByRole('button', { name: '결정 기록', exact: true }).click()
  await expect(
    page.locator('main details.record summary b').filter({ hasText: '근거와 노출 규모 확인' }),
  ).toHaveCount(1)
})

test('금액만 바꾼 계약은 원래 만기를 유지하며 변경된 총액이 재시작 후에도 남는다', async ({ page }) => {
  await page.goto('/')
  const contracts = page.getByRole('navigation').getByRole('button', { name: '계약', exact: true })
  await contracts.click()
  const name = '기업 고객 장기 구독 계약'
  const contract = page
    .locator('main details.record')
    .filter({ has: page.getByText(name, { exact: true }) })
  const dates = await contract.locator('summary small').innerText()
  await page.getByRole('button', { name: '계약 체결 제안' }).click()
  const form = page.locator('.action-form')
  await form.getByLabel('안건 유형').selectOption('contractChange')
  await form.getByLabel('안건명').fill('총액 감액 합의')
  await form.getByRole('combobox', { name: '대상', exact: true }).selectOption({ label: name })
  await expect(form.getByRole('button', { name: '승인', exact: true })).toBeDisabled()
  const amount = form.getByLabel(/변경 후 총계약금액/)
  await amount.fill('0')
  await expect(amount).toHaveAttribute('aria-invalid', 'true')
  await amount.fill('140,000,000원')
  await expect(amount).toHaveValue('140,000,000')
  expect(await amount.evaluate((input: HTMLInputElement) => input.checkValidity())).toBe(true)
  await expect(form.getByLabel(/만기 연장/)).toHaveValue('')
  await form.getByRole('button', { name: '승인', exact: true }).click()
  await expect(form).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.save-state')).toHaveText('자동 저장됨')
  await contracts.click()
  await contract.locator('summary').click()
  await expect(contract.locator('summary small')).toHaveText(dates)
  await expect(contract.locator('p').first()).toContainText('140,000,000')
})

test('좁은 화면에서는 보이는 메뉴만 키보드로 이동하며 닫으면 호출 위치로 돌아온다', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '오르빗 랩스' })).toBeVisible()
  const menu = page.getByRole('button', { name: '메뉴 열기' })
  await page.keyboard.press(browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab')
  await expect(menu).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('navigation').getByRole('button', { name: '경영 대시보드' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await menu.click()
  await page.getByRole('navigation').getByRole('button', { name: '인사 및 조직' }).click()
  await expect(page.getByRole('heading', { level: 1, name: '인사 및 조직' })).toBeFocused()
  await page.getByLabel('직원 검색').fill('재직')
  await expect(page.locator('main details.record').first()).toBeVisible()
})

test('결재 저장이 끝날 때까지 다음 지시와 선택을 보호하고 성공한 뒤 다시 편집한다', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /안건 알림/ }).click()
  const input = page.getByLabel('자유 입력 경영 지시')
  await input.fill('제품 가격 2% 인하')
  await page.getByRole('button', { name: '지시 해석' }).click()
  await page.evaluate(async () => {
    const path = performance
      .getEntriesByType('resource')
      .find((entry) => new URL(entry.name).pathname === '/src/storage/index.ts')?.name
    if (!path) throw new Error('현재 저장소 모듈을 찾을 수 없습니다.')
    const { GameSaves } = (await import(path)) as typeof import('../../src/storage')
    const commit = GameSaves.commit.bind(GameSaves)
    GameSaves.commit = async (...args) => {
      const wait = new Promise<void>((resolve) =>
        window.addEventListener('finish-local-write', () => resolve(), { once: true }),
      )
      document.documentElement.dataset.testWriting = 'true'
      await wait
      return commit(...args)
    }
  })
  await page.getByRole('button', { name: '지시 승인' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-test-writing', 'true')
  await expect(input).toBeDisabled()
  await expect(page.getByLabel('관련 안건')).toBeDisabled()
  await expect(page.locator('.agenda .options button').first()).toBeDisabled()
  await page.evaluate(() => window.dispatchEvent(new Event('finish-local-write')))
  await expect(input).toBeEnabled()
  await input.fill('다음 분기 채용 계획')
  await expect(input).toHaveValue('다음 분기 채용 계획')
})

test('월 마케팅 예산이 지속 정책과 광고비 원장에 반영되고 이전 턴의 미승인 선택은 해제된다', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: /안건 알림/ }).click()
  const input = page.getByLabel('자유 입력 경영 지시')
  await input.fill('매월 마케팅에 100만원 투자하는 정책을 시행')
  await page.getByRole('button', { name: '지시 해석' }).click()
  await expect(page.locator('.proposal')).toContainText('월 예산 한도 ₩1,000,000')
  await page.getByRole('button', { name: '지시 승인' }).click()
  await expect(input).toHaveValue('')
  await page.getByRole('button', { name: '지속 정책', exact: true }).click()
  await expect(page.locator('.record-row').filter({ hasText: '마케팅' })).toContainText(
    '월 예산 한도 ₩1,000,000',
  )
  await page.getByRole('button', { name: /결재 대기/ }).click()
  await page
    .locator('.agenda')
    .first()
    .getByRole('button', { name: /현 상태 유지/ })
    .click()
  await expect(page.getByRole('button', { name: '선택한 1건 일괄 결재' })).toBeEnabled()
  await page.getByRole('button', { name: '다음 턴', exact: true }).click()
  await expect(page.locator('.turn-badge')).toContainText('TURN 09')
  await expect(page.getByRole('button', { name: '선택한 0건 일괄 결재' })).toBeDisabled()
  await page.getByRole('navigation').getByRole('button', { name: '재무 및 회계' }).click()
  await page.getByRole('button', { name: '거래 원장' }).click()
  await page.getByLabel('원장 검색').fill('광고')
  await expect(page.locator('table tbody tr').filter({ hasText: '1,000,000' }).first()).toBeVisible()
})

test('12월 말에 시작해 1월에 마감한 첫 결산을 새해 차트에서 조회한다', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: '다음 턴', exact: true })).toBeEnabled()
  await page.evaluate(async () => {
    const domain = '/src/domain/index.ts'
    const storage = '/src/storage/index.ts'
    const { GameEngine, ScenarioSchema } = (await import(domain)) as typeof import('../../src/domain')
    const { GameSaves } = (await import(storage)) as typeof import('../../src/storage')
    const opening = GameEngine.create(
      ScenarioSchema.parse({
        companyName: '월말 결산 회사',
        industry: '서비스업',
        startDate: '2025-12-31',
      }),
      151,
    )
    const saved = await GameSaves.create([opening, GameEngine.advance(opening)], '월말 결산 회사')
    localStorage.setItem('strata.last', saved.id)
  })
  await page.reload()
  await expect(page.getByRole('heading', { name: '월말 결산 회사' })).toBeVisible()
  await expect(page.locator('.chart-wrap svg rect[tabindex]').first()).toHaveAttribute(
    'aria-label',
    /^1월 매출/,
  )
  await page.getByRole('button', { name: '연도별' }).click()
  await expect(page.locator('.chart-wrap svg rect[tabindex]').first()).toHaveAttribute(
    'aria-label',
    /^2026년 매출/,
  )
})

test('허용된 길이의 영문 이름이 보고서와 직원·계약 화면을 가로로 밀어내지 않는다', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: '다음 턴', exact: true })).toBeEnabled()
  await page.evaluate(async () => {
    const domain = '/src/domain/index.ts',
      storage = '/src/storage/index.ts'
    const { GameEngine, ScenarioSchema } = (await import(domain)) as typeof import('../../src/domain')
    const { GameSaves } = (await import(storage)) as typeof import('../../src/storage')
    const initial = GameEngine.create(
      ScenarioSchema.parse({
        companyName: 'Enterprise'.repeat(18),
        industry: '제조업',
        employees: 1,
        staff: [{ name: 'Rep'.repeat(60), role: 'Account'.repeat(25) }],
        initialContracts: ['Supply'.repeat(30)],
      }),
      44,
    )
    const slot = await GameSaves.create(initial, initial.scenario.companyName)
    localStorage.setItem('strata.last', slot.id)
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Enterprise'.repeat(18) })).toBeVisible()
  const sections = ['경영보고서', '의사결정', '인사 및 조직', '계약']
  for (let index = 0; index < sections.length; index++) {
    await page.getByRole('button', { name: '메뉴 열기' }).click()
    await page
      .getByRole('navigation')
      .getByRole('button', { name: new RegExp(sections[index]) })
      .click()
    await expect(page.getByRole('heading', { level: 1, name: sections[index] })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  }
})

test('지급불능 세계에서 회생안을 제출하고 다시 턴을 진행할 수 있다', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: '다음 턴', exact: true })).toBeEnabled()
  await page.evaluate(async () => {
    const domain = '/src/domain/index.ts',
      storage = '/src/storage/index.ts'
    const { GameEngine, ScenarioSchema } = (await import(domain)) as typeof import('../../src/domain')
    const { GameSaves } = (await import(storage)) as typeof import('../../src/storage')
    const start = GameEngine.create(
      ScenarioSchema.parse({
        companyName: '회생 검토 회사',
        industry: '서비스업',
        cash: 1000,
        capital: 0,
        debt: 10000,
        interestRate: 0,
        repaymentMethod: 'bullet',
        repaymentMonths: 3,
        monthlyRevenue: 0,
        employees: 0,
        rent: 0,
        fixedCosts: 0,
        equipment: 30000,
        timeUnit: 'quarter',
      }),
      5,
    )
    const due = GameEngine.advance(start)
    const save = await GameSaves.create(
      [start, due, GameEngine.advance(due)],
      start.scenario.companyName,
    )
    localStorage.setItem('strata.last', save.id)
  })
  await page.reload()
  await expect(page.getByRole('heading', { name: '회생 검토 회사' })).toBeVisible()
  const next = page.getByRole('button', { name: '다음 턴', exact: true })
  await expect(next).toBeDisabled()
  await page.getByRole('button', { name: '회생안 작성', exact: true }).click()
  const form = page.locator('.action-form')
  await expect(form.getByLabel('안건 유형')).toHaveValue('restructure')
  await form.getByLabel('안건명').fill('미상환 원금 유예 협상')
  await form.getByRole('button', { name: '승인', exact: true }).click()
  await expect(next).toBeEnabled()
  await next.click()
  await expect(page.locator('.turn-badge')).toContainText('TURN 03')
  await page.reload()
  await expect(page.locator('.turn-badge')).toContainText('TURN 03')
})
