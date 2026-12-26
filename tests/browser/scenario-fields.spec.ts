import { test, expect } from '@playwright/test'

test('금액을 입력 중에 묶어 표시하고 붙여넣기·중간 편집·빈 값과 범위를 처리한다', async ({
  page,
  context,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: '새 시나리오', exact: true }).click()
  const dialog = page.getByRole('dialog')
  const cash = dialog.getByRole('textbox', { name: '가용현금', exact: true })
  await cash.fill('')
  await cash.pressSequentially('1234567')
  await expect(cash).toHaveValue('1,234,567')
  await cash.evaluate((node: HTMLInputElement) => node.setSelectionRange(3, 3))
  await page.keyboard.insertText('9')
  await expect(cash).toHaveValue('12,934,567')
  expect(await cash.evaluate((node: HTMLInputElement) => node.selectionStart)).toBe(4)
  await cash.evaluate((node: HTMLInputElement) => node.setSelectionRange(3, 3))
  await cash.press('Backspace')
  await expect(cash).toHaveValue('1,934,567')
  await cash.evaluate((node: HTMLInputElement) => node.setSelectionRange(1, 1))
  await cash.press('Delete')
  await expect(cash).toHaveValue('134,567')
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.evaluate(() => navigator.clipboard.writeText(' ₩1,260,345 '))
  await cash.press('ControlOrMeta+a')
  await cash.press('ControlOrMeta+v')
  await expect(cash).toHaveValue('1,260,345')
  await ['-12', '1,50'].reduce(async (previous, invalid) => {
    await previous
    await page.evaluate((amount) => navigator.clipboard.writeText(amount), invalid)
    await cash.press('ControlOrMeta+a')
    await cash.press('ControlOrMeta+v')
    await expect(cash).toHaveValue(invalid)
    await expect(cash).toHaveAttribute('aria-invalid', 'true')
    await dialog.getByRole('button', { name: '시나리오 검토', exact: true }).click()
    await expect(cash).toBeFocused()
    await expect(dialog.getByRole('button', { name: '시뮬레이션 시작' })).toHaveCount(0)
    await cash.press('Escape')
    await expect(cash).toHaveValue('1,260,345')
  }, Promise.resolve())
  await cash.fill('1000000000000001')
  await expect(cash).toHaveAttribute('aria-invalid', 'true')
  await dialog.getByRole('button', { name: '시나리오 검토', exact: true }).click()
  await expect(dialog.getByRole('alert')).toBeVisible()
  await cash.fill('0')
  await expect(cash).toHaveValue('0')
  await cash.fill('')
  await dialog.getByRole('button', { name: '시나리오 검토', exact: true }).click()
  await expect(cash).toBeFocused()
  const currency = dialog.getByRole('combobox', { name: '통화 코드', exact: true })
  await currency.selectOption({ label: 'CHF · 스위스 프랑' })
  await expect(currency).toHaveValue('CHF')
  await currency.selectOption({ label: '기타 · 직접 입력' })
  await dialog.getByLabel('통화 코드 직접 입력').fill('zxy')
  await expect(dialog.getByLabel('통화 코드 직접 입력')).toHaveValue('ZXY')
  await currency.selectOption('USD')
  await cash.fill('USD 1,205,234')
  await expect(cash).toHaveValue('1,205,234')
  await dialog.getByRole('button', { name: '시나리오 검토', exact: true }).click()
  await dialog.locator('summary').filter({ hasText: '기업의 초기 상태' }).click()
  await expect(dialog.getByLabel('가용현금', { exact: true })).toHaveValue('1,205,234')
})

test('상세 선택에서 직접 정의를 보존하고 계약·인력·산업 예산을 통화 기준 정수로 저장한다', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/')
  await page.getByRole('button', { name: '새 시나리오', exact: true }).click()
  const studio = page.getByRole('dialog')
  await studio.getByRole('button', { name: /상세 설정/ }).click()
  const next = studio.getByRole('button', { name: '다음 단계', exact: true })
  await studio.getByLabel('플레이어의 역할', { exact: true }).selectOption({ label: '기타 · 직접 입력' })
  await studio.getByLabel('플레이어의 역할 직접 입력').fill('재단 이사장')
  await next.click()
  await studio.getByLabel('산업', { exact: true }).selectOption('소프트웨어 및 SaaS')
  await studio.getByLabel('사업 모델', { exact: true }).selectOption('구독 서비스')
  await next.click()
  await studio.getByLabel('국가', { exact: true }).selectOption('미국')
  await studio.getByLabel('통화 코드', { exact: true }).selectOption('USD')
  await studio.getByLabel('경제 상황', { exact: true }).selectOption('침체')
  await expect(studio.getByLabel(/환율 기준값/)).toHaveValue('1')
  await expect(studio.getByLabel(/환율 기준값/)).toHaveAttribute('readonly', '')
  await studio.getByLabel('시작일', { exact: true }).fill('2026-01-01')
  await next.click()
  await studio.getByLabel('기업명', { exact: true }).fill('검증 재단')
  await studio.getByLabel('가용현금', { exact: true }).fill('250000')
  await studio.getByLabel('계약명', { exact: true }).fill('정기 납품')
  await studio.getByLabel('계약 상대방', { exact: true }).fill('구매처')
  await studio.getByLabel(/원계약액/).fill('45000')
  await studio.getByLabel('계약 개시일', { exact: true }).fill('2025-11-01')
  await studio.getByLabel('계약 만기일', { exact: true }).fill('2026-11-01')
  await studio.getByLabel(/잔여 미이행 계약액/).fill('32000')
  await studio.getByLabel(/미이행분 선수금/).fill('10000')
  await expect(studio.getByLabel(/잔여 미이행 계약액/)).toHaveValue('32,000')
  const contractAmount = studio.getByLabel(/원계약액/)
  await page.evaluate(() => navigator.clipboard.writeText('1.5'))
  await contractAmount.press('ControlOrMeta+a')
  await contractAmount.press('ControlOrMeta+v')
  await studio.getByRole('button', { name: '계약 등록', exact: true }).click()
  await expect(contractAmount).toBeFocused()
  await expect(studio.getByRole('button', { name: '정기 납품 계약 수정' })).toHaveCount(0)
  await next.click()
  await expect(contractAmount).toBeFocused()
  await contractAmount.fill('45000')
  await studio.getByRole('button', { name: '계약 등록', exact: true }).click()
  await studio.getByRole('button', { name: '정기 납품 계약 수정' }).click()
  await page.evaluate(() => navigator.clipboard.writeText('45,25'))
  await contractAmount.press('ControlOrMeta+a')
  await contractAmount.press('ControlOrMeta+v')
  await studio.getByRole('button', { name: '계약 수정 저장', exact: true }).click()
  await expect(contractAmount).toBeFocused()
  await expect(contractAmount).toHaveValue('45,25')
  await contractAmount.fill('45250')
  await studio.getByRole('button', { name: '계약 수정 저장', exact: true }).click()
  await next.click()
  await studio.getByLabel('대출 잔액', { exact: true }).fill('4200')
  await expect(studio.getByLabel('대출 잔액', { exact: true })).toHaveValue('4,200')
  await next.click()
  await studio.getByLabel('이름', { exact: true }).fill('김규리')
  await studio.getByLabel('직책', { exact: true }).selectOption('연구원')
  await studio.getByLabel('연봉', { exact: true }).fill('47000')
  await expect(studio.getByLabel('연봉', { exact: true })).toHaveValue('47,000')
  const salary = studio.getByLabel('연봉', { exact: true })
  await page.evaluate(() => navigator.clipboard.writeText('-47000'))
  await salary.press('ControlOrMeta+a')
  await salary.press('ControlOrMeta+v')
  await studio.getByRole('button', { name: '직원 추가' }).click()
  await expect(studio.getByRole('button', { name: '김규리 삭제' })).toHaveCount(0)
  await expect(salary).toBeFocused()
  await salary.fill('47000')
  await studio.getByRole('button', { name: '직원 추가' }).click()
  await next.click()
  await next.click()
  await next.click()
  await studio.getByLabel('월 구독 가격', { exact: true }).fill('2400')
  await expect(studio.getByLabel('월 구독 가격', { exact: true })).toHaveValue('2,400')
  await studio.getByRole('button', { name: '시나리오 검토' }).click()
  const business = studio.locator('summary').filter({ hasText: '기업의 초기 상태' })
  await business.click()
  const cash = studio.getByLabel('가용현금', { exact: true })
  await cash.fill('-1')
  await business.click()
  await studio.getByRole('button', { name: '시뮬레이션 시작' }).click()
  await expect(cash).toBeFocused()
  await cash.press('Escape')
  await studio.getByRole('button', { name: '시뮬레이션 시작' }).click()
  await expect(page.getByRole('heading', { name: '검증 재단' })).toBeVisible()
  const state = await page.evaluate(async () => {
    const url = performance
      .getEntriesByType('resource')
      .find((r) => new URL(r.name).pathname === '/src/storage/index.ts')!.name
    const { GameSaves } = (await import(url)) as typeof import('../../src/storage')
    return (await GameSaves.open((await GameSaves.list())[0].id)).state
  })
  expect(state.scenario).toMatchObject({
    country: '미국',
    currency: 'USD',
    exchangeRate: 1,
    role: '재단 이사장',
    businessModel: '구독 서비스',
    economicClimate: '침체',
    cash: 250000,
    debt: 4200,
    industrySettings: { '월 구독 가격': 2400 },
  })
  expect(state.scenario.openingContracts[0]).toMatchObject({
    amount: 45250,
    remaining: 32000,
    advance: 10000,
  })
  expect(state.employees.find((p) => p.name === '김규리')).toMatchObject({
    role: '연구원',
    annualSalary: 47000,
  })
})

test('잘못 붙여넣거나 지운 대출 금액은 승인되지 않고 다시 입력한 금액만 저장한다', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/')
  await page.getByRole('navigation').getByRole('button', { name: '재무 및 회계' }).click()
  await page.getByRole('button', { name: '대출 신청 제안' }).click()
  const form = page.locator('.action-form')
  await form.getByLabel('안건명').fill('재입력 대출 검증')
  const amount = form.getByLabel(/금액/)
  const approve = form.getByRole('button', { name: '승인', exact: true })
  await amount.fill('12345')
  await page.evaluate(() => navigator.clipboard.writeText('1.5'))
  await amount.press('ControlOrMeta+a')
  await amount.press('ControlOrMeta+v')
  await approve.click()
  await expect(amount).toHaveValue('1.5')
  await expect(amount).toBeFocused()
  await amount.fill('')
  await approve.click()
  await expect(amount).toBeFocused()
  await amount.fill('67890')
  await approve.click()
  await expect(form).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.save-state')).toHaveText('자동 저장됨')
  const records = await page.evaluate(async () => {
    const url = performance
      .getEntriesByType('resource')
      .find((resource) => new URL(resource.name).pathname === '/src/storage/index.ts')!.name
    const { GameSaves } = (await import(url)) as typeof import('../../src/storage')
    const state = (await GameSaves.open((await GameSaves.list())[0].id)).state
    return state.decisions.filter((record) => record.title === '재입력 대출 검증')
  })
  expect(records).toHaveLength(1)
  expect(records[0].amount).toBe(67890)
})
