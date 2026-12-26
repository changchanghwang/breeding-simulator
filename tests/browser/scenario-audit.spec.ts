import { expect, test } from '@playwright/test'

test('업종과 통화를 바꿔도 직접 입력한 현금은 보존하고 기기 통계를 오프라인으로 적용한다', async ({
  page,
}) => {
  const externalRequests: string[] = []
  await page.route('https://**/*', async (route) => {
    externalRequests.push(route.request().url())
    await route.abort()
  })
  await page.goto('/')
  await page.getByRole('button', { name: '새 시나리오', exact: true }).click()
  const studio = page.getByRole('dialog')
  await studio.getByLabel(/가용현금/).fill('12345')
  await studio.getByRole('button', { name: /상세 설정/ }).click()
  const next = studio.getByRole('button', { name: '다음 단계', exact: true })
  await next.click()
  await studio.getByLabel('산업', { exact: true }).selectOption('제조업')
  await next.click()
  await studio.getByLabel('통화 코드').selectOption('USD')
  await expect(studio.getByLabel('통계 자료')).toHaveValue('snapshot')
  await studio.getByRole('button', { name: '공표값 조회', exact: true }).click()
  await expect(studio.getByText(/내장된 세계은행 원본 자료/)).toHaveCount(2)
  await studio.getByRole('button', { name: '조회값 적용' }).click()
  await expect(studio.getByText('2개 초기 조건과 출처를 반영했습니다.')).toBeVisible()
  await studio.getByLabel(/기준 금리/).fill('2.75')
  await next.click()
  await expect(studio.getByLabel('자본금', { exact: true })).toHaveValue('315,000')
  await expect(studio.getByLabel('가용현금', { exact: true })).toHaveValue('12,345')
  await expect(studio.getByLabel(/기존 고객/)).toHaveValue('100')
  await next.click()
  await expect(studio.getByLabel(/대출 금리/)).toHaveValue('5')
  await studio.getByLabel(/대출 금리/).fill('8.2')
  await studio.getByRole('button', { name: '이전', exact: true }).click()
  await studio.getByRole('button', { name: '이전', exact: true }).click()
  await expect(studio.getByLabel(/기준 금리/)).toHaveValue('2.75')
  expect(externalRequests).toEqual([])
})

test('검토 화면에서 직접 편집한 산업·인사 조건을 업종 및 통화에 맞게 보존한다', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '새 시나리오', exact: true }).click()
  const studio = page.getByRole('dialog')
  await studio.getByRole('button', { name: '시나리오 검토', exact: true }).click()
  await studio.locator('summary').filter({ hasText: '산업별 조건' }).click()
  await studio.getByLabel('기술 스택').fill('React')
  await studio.locator('summary').filter({ hasText: '세계와 경제' }).click()
  await studio.getByLabel('통화 코드').selectOption('USD')
  await expect(studio.getByLabel('월 구독 가격')).toHaveValue('38')
  await expect(studio.getByLabel('기술 스택')).toHaveValue('React')
  await studio.locator('summary').filter({ hasText: '인력과 조직' }).click()
  await expect(studio.getByLabel('연봉', { exact: true })).toHaveValue('31,500')
  await studio.locator('summary').filter({ hasText: '산업과 사업 모델' }).click()
  await studio.getByLabel('산업', { exact: true }).selectOption('제조업')
  await expect(studio.getByLabel('월 생산능력')).toHaveValue('1200')
  await expect(studio.getByLabel('기술 스택')).toHaveCount(0)
  await studio.getByLabel('산업', { exact: true }).selectOption('소프트웨어 및 SaaS')
  await expect(studio.getByLabel('기술 스택')).toHaveValue('React')
})

test('잘못된 자료 가져오기에서 복구하며 다른 지표 출처를 유지하고 국가 변경 시 공표값을 정리한다', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: '새 시나리오', exact: true }).click()
  const studio = page.getByRole('dialog')
  await studio.getByRole('button', { name: '시나리오 검토', exact: true }).click()
  await studio.locator('summary').filter({ hasText: '세계와 경제' }).click()
  await studio.getByRole('button', { name: '공표값 조회', exact: true }).click()
  await studio.getByRole('button', { name: '조회값 적용' }).click()
  await studio.locator('summary').filter({ hasText: '초기 데이터와 출처' }).click()
  const file = studio.locator('input[type=file]')
  await file.setInputFiles({
    name: 'broken.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{'),
  })
  await expect(studio.getByText(/JSON 파일을 선택해 주세요/)).toBeVisible()
  const input = {
    cash: 123000,
    sources: [
      {
        title: '개시 통장',
        source: '사용자 명세',
        date: '2025-12-31',
        confidence: 90,
        estimated: false,
      },
    ],
  }
  await file.setInputFiles({
    name: 'opening.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(input)),
  })
  await expect(studio.getByText('초기 데이터와 출처를 반영했습니다.')).toBeVisible()
  await expect(studio.locator('summary').filter({ hasText: '초기 데이터와 출처' })).toContainText('5건')
  await studio.getByLabel('국가', { exact: true }).selectOption('프랑스')
  await expect(studio.locator('summary').filter({ hasText: '초기 데이터와 출처' })).toContainText('4건')
  await expect(studio.getByText('개시 통장', { exact: true })).toBeVisible()
  await expect(studio.getByLabel(/경제성장률/)).toHaveValue('0.840949955479587')
  await studio.locator('summary').filter({ hasText: '기업의 초기 상태' }).click()
  await expect(studio.getByLabel('가용현금', { exact: true })).toHaveValue('123,000')
})

test('브라우저에서 이전 외부 모델 설정을 읽어도 로컬 제공자로 복구하고 키 없이 저장한다', async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'strata.ai.v1',
      JSON.stringify({ provider: 'openai', model: '이전-데스크톱-설정' }),
    ),
  )
  await page.goto('/')
  await page.getByRole('button', { name: '설정', exact: true }).click()
  await page.getByRole('button', { name: /AI 게임 마스터.*로컬 게임 마스터/ }).click()
  const dialog = page.getByRole('dialog', { name: 'AI 게임 마스터' })
  await dialog.getByRole('button', { name: /OpenAI/ }).click()
  await expect(dialog.getByRole('button', { name: '설정 저장' })).toBeDisabled()
  await dialog.getByRole('button', { name: /로컬 게임 마스터/ }).click()
  await dialog.getByRole('button', { name: '설정 저장' }).click()
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('strata.ai.v1')!))).toEqual({
    provider: 'mock',
    model: 'strata-local',
  })
})
