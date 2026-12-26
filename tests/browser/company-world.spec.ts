import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-13T04:00:00Z'))
  await page.goto('/')
  await page.getByRole('button', { name: '새 시나리오', exact: true }).click()
})

test('회사 배경으로 세계 가정을 덮어쓰지 않고 시작일의 공표 지표로 새 게임을 연다', async ({ page }) => {
  const studio = page.getByRole('dialog')
  await studio.getByRole('button', { name: /자유 입력/ }).click()
  await expect(studio.getByText(/세계 경제는 선택한 국가·시작일의 공표 자료/)).toBeVisible()
  await studio.getByLabel('지역', { exact: true }).selectOption('부산')
  const background =
    '2020년 프랑스의 물가는 50%라고 가정합니다. 회사명은 “새솔”, 대표자는 김솔입니다. 자본금은 3억원, 가용현금은 1억원. 직원 4명으로 제조업을 시작합니다.'
  await studio.getByLabel('나와 회사의 배경').fill(background)
  await studio.getByRole('button', { name: '시나리오 검토', exact: true }).click()
  await expect(studio.getByRole('heading', { name: '새솔' })).toBeVisible()
  await expect(studio.getByLabel('나와 회사의 배경')).toHaveValue(background)
  const economy = studio.getByRole('region', { name: '시작일 경제 여건' })
  await expect(economy).toContainText('대한민국 · 2026-12-13 기준')
  await expect(economy.locator('.studio-record').filter({ hasText: '실질 GDP 성장률' })).toContainText(
    '3.5%',
  )
  await expect(economy.locator('.studio-record').filter({ hasText: '소비자물가 상승률' })).toContainText(
    '2.7%',
  )
  await expect(economy.locator('.studio-record').filter({ hasText: '기준금리' })).toContainText('3.25%')
  await expect(economy).toContainText('전년 동기 대비')
  await expect(economy).toContainText('전년 동월 대비')
  await studio.locator('summary').filter({ hasText: '세계와 경제' }).click()
  await expect(studio.getByLabel('지역', { exact: true })).toHaveValue('부산')
  await studio.getByLabel(/연간 물가상승률/).fill('8.25')
  const cpi = economy.locator('.studio-record').filter({ hasText: '소비자물가 상승률' })
  await expect(cpi).toContainText('시뮬레이션 가정')
  await economy.getByRole('button', { name: '기준일 공표값 다시 적용' }).click()
  await expect(cpi).toContainText('2.7%')
  await studio.getByRole('button', { name: '시뮬레이션 시작' }).click()
  await expect(studio).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '경영 대시보드' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: /새솔/ }).first()).toBeVisible()
})

test('국가 전환과 지역이 먼저 적힌 JSON에서 위치·통화·자료의 출처를 일관되게 유지한다', async ({
  page,
}) => {
  const studio = page.getByRole('dialog')
  await studio.getByRole('button', { name: '시나리오 검토', exact: true }).click()
  await studio.locator('summary').filter({ hasText: '세계와 경제' }).click()
  await studio.getByLabel('지역', { exact: true }).selectOption('부산')
  await studio.getByLabel('국가', { exact: true }).selectOption('미국')
  await expect(studio.getByLabel('지역', { exact: true })).toHaveValue('뉴욕')
  await expect(studio.getByLabel('통화 코드')).toHaveValue('USD')
  await expect(studio.getByLabel(/환율 기준값/)).toHaveValue('1')
  await studio.locator('summary').filter({ hasText: '초기 데이터와 출처' }).click()
  const data = {
    region: '오사카',
    country: '일본',
    inflation: 6,
    exchangeRate: 125,
    sources: [
      {
        field: 'inflation',
        value: 6,
        title: '게임 설정 물가',
        source: '사용자 설정표',
        date: '2026-11-30',
        confidence: 60,
        estimated: true,
        countryCode: 'JPN',
        origin: 'official-baseline',
        dataset: '사용자 인용 자료',
      },
    ],
  }
  const source = { ...data.sources[0], field: 'exchangeRate', value: 125, currencyPair: 'USD/JPY' }
  const wrong = { ...data, sources: [{ ...source, currencyPair: 'USD/KRW' }] }
  await studio.locator('input[type=file]').setInputFiles({
    name: 'wrong-pair.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(wrong)),
  })
  await expect(studio.getByText(/지표의 값·대상 국가·통화쌍/)).toBeVisible()
  await expect(studio.getByLabel('국가', { exact: true })).toHaveValue('미국')
  await expect(studio.getByLabel(/환율 기준값/)).toHaveValue('1')
  await studio.locator('input[type=file]').setInputFiles({
    name: 'company-world.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...data, sources: [...data.sources, source] })),
  })
  await expect(studio.getByText('초기 데이터와 출처를 반영했습니다.')).toBeVisible()
  await expect(studio.getByLabel('지역', { exact: true })).toHaveValue('오사카')
  await expect(studio.getByLabel('통화 코드')).toHaveValue('JPY')
  await expect(studio.getByLabel(/환율 기준값/)).toHaveValue('125')
  const imported = studio
    .getByRole('region', { name: '시작일 경제 여건' })
    .locator('.studio-record')
    .filter({ hasText: '소비자물가 상승률' })
  await expect(imported).toContainText('사용자 제공 자료')
  await expect(imported).toContainText('6%')
  await expect(imported).not.toContainText('공표 자료')
  await studio.getByLabel('시작일', { exact: true }).fill('1950-01-01')
  const historical = studio.getByRole('region', { name: '시작일 경제 여건' })
  await expect(historical).not.toContainText('2026')
  await expect(historical).toContainText('시뮬레이션 가정')
})
