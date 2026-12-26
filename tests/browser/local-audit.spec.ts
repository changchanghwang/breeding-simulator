import { expect, test } from '@playwright/test'

test('해석 도중 지시를 바꾸면 이전 제안을 승인할 수 없고, 관련 안건의 A안은 원안대로 표시한다', async ({
  page,
}) => {
  await page.goto('/')
  await page
    .getByRole('navigation')
    .getByRole('button', { name: /의사결정/ })
    .click()
  await page.evaluate(async () => {
    const path = performance
      .getEntriesByType('resource')
      .find((entry) => new URL(entry.name).pathname === '/src/ai/index.ts')?.name
    if (!path) throw new Error('게임이 사용 중인 AI 모듈을 찾을 수 없습니다.')
    const { gameMaster } = (await import(path)) as typeof import('../../src/ai')
    const original = gameMaster.interpret.bind(gameMaster)
    gameMaster.interpret = async (...args) => {
      const result = await original(...args)
      await new Promise<void>((resolve) =>
        window.addEventListener('complete-test-proposal', () => resolve(), { once: true }),
      )
      return result
    }
  })
  const input = page.getByRole('textbox', { name: '자유 입력 경영 지시' })
  await input.fill('가격을 5% 인하')
  await page.getByRole('button', { name: '지시 해석' }).click()
  await expect(page.getByRole('button', { name: '해석 중' })).toBeVisible()
  await input.fill('개발자 2명 채용')
  await page.evaluate(() => window.dispatchEvent(new Event('complete-test-proposal')))
  await expect(page.getByRole('button', { name: '지시 해석' })).toBeEnabled()
  await expect(page.getByRole('button', { name: '지시 승인' })).toHaveCount(0)

  await page.reload()
  await page
    .getByRole('navigation')
    .getByRole('button', { name: /의사결정/ })
    .click()
  const agenda = page.locator('.agenda').first()
  const title = await agenda.locator('h3').innerText()
  const option = await agenda.locator('.options button span').first().innerText()
  await agenda.getByRole('button', { name: '다른 조건 제안' }).click()
  await input.fill('A안')
  await page.getByRole('button', { name: '지시 해석' }).click()
  await expect(page.locator('.proposal')).toContainText(title)
  await expect(page.locator('.proposal')).toContainText(option.split('\n')[0])
})

test('외부 통신과 화면 설정 저장이 차단되어도 모든 메뉴와 게임 저장·복원이 동작한다', async ({
  context,
  page,
}) => {
  const external: string[] = []
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await context.route(/^https?:\/\//, async (route) => {
    const url = new URL(route.request().url())
    if (url.hostname === '127.0.0.1') return route.continue()
    external.push(url.origin)
    await route.abort()
  })
  await context.addInitScript(() => {
    const get = Storage.prototype.getItem
    const set = Storage.prototype.setItem
    Storage.prototype.getItem = function (key: string) {
      if (key.startsWith('strata.')) throw new DOMException('Preferences unavailable', 'SecurityError')
      return get.call(this, key)
    }
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith('strata.'))
        throw new DOMException('Preferences unavailable', 'QuotaExceededError')
      set.call(this, key, value)
    }
  })
  await page.goto('/')
  const menu = page.getByRole('navigation').getByRole('button')
  const destinations = await menu.locator('span').allTextContents()
  expect(destinations.length).toBe(14)
  for (let index = 0; index < destinations.length; index++) {
    await menu.nth(index).click()
    await expect(page.locator('main h1')).toHaveText(destinations[index])
    await expect(page.getByRole('alert')).toHaveCount(0)
  }
  await page.getByRole('navigation').getByRole('button', { name: '경영보고서' }).click()
  await page.getByRole('button', { name: '다음 턴', exact: true }).click()
  await expect(page.locator('.report-period')).toContainText('TURN 9')
  await page.getByLabel('결산 기간').selectOption('8')
  await page.getByRole('button', { name: '다음 턴', exact: true }).click()
  await expect(page.locator('.turn-badge')).toContainText('TURN 10')
  await expect(page.locator('.report-period')).toContainText('TURN 8')
  await page.getByLabel('결산 기간').selectOption('latest')
  await expect(page.locator('.report-period')).toContainText('TURN 10')
  await page.reload()
  await expect(page.locator('.turn-badge')).toContainText('TURN 10')
  expect(external).toEqual([])
  expect(errors).toEqual([])
})

test('직접 지시의 가격과 인원을 검토하고 턴이 바뀌면 새 조건으로 해석한다', async ({ page }) => {
  await page.goto('/')
  await page
    .getByRole('navigation')
    .getByRole('button', { name: /의사결정/ })
    .click()
  const directive = page.getByRole('textbox', { name: '자유 입력 경영 지시' })
  await directive.fill('제품 가격을 5% 인하')
  await page.getByRole('button', { name: '지시 해석' }).click()
  await expect(page.locator('.proposal')).toContainText('가격 변동 -5%')
  await page.getByRole('button', { name: '다음 턴', exact: true }).click()
  await expect(
    page.getByText('현재 조건으로 지시를 다시 해석해 주세요.', { exact: false }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: '지시 승인' })).toHaveCount(0)
  await directive.fill('개발자 3명 채용')
  await page.getByRole('button', { name: '지시 해석' }).click()
  await expect(page.locator('.proposal')).toContainText('채용 3명')
  await expect(page.locator('.proposal')).toContainText('1인당 연봉')
})

test('두 창의 결재가 충돌하면 기존 기록을 보존하고 최신 저장을 다시 연다', async ({ context, page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '다음 턴', exact: true }).click()
  await expect(page.locator('.turn-badge')).toContainText('TURN 09')
  const second = await context.newPage()
  await second.goto('/')
  await expect(second.locator('.turn-badge')).toContainText('TURN 09')
  await page
    .getByRole('navigation')
    .getByRole('button', { name: /의사결정/ })
    .click()
  await page.getByRole('textbox', { name: '자유 입력 경영 지시' }).fill('제품 가격 5% 인하')
  await page.getByRole('button', { name: '지시 해석' }).click()
  await page.getByRole('button', { name: '지시 승인' }).click()
  await expect(page.locator('.proposal')).toHaveCount(0)
  await second.getByRole('button', { name: '다음 턴', exact: true }).click()
  await expect(second.getByRole('alert')).toContainText('다시 불러와 주세요.')
  await expect(second.locator('.save-state')).toContainText('저장 확인 필요')
  await second.getByRole('button', { name: '최신 저장 불러오기' }).click()
  await expect(second.locator('.save-state')).toContainText('자동 저장됨')
  await second
    .getByRole('navigation')
    .getByRole('button', { name: /의사결정/ })
    .click()
  await second.getByRole('button', { name: '결정 기록' }).click()
  await expect(second.getByText('제품 가격 5% 인하', { exact: true })).toBeVisible()
  await second.getByRole('button', { name: '다음 턴', exact: true }).click()
  await expect(second.locator('.turn-badge')).toContainText('TURN 10')
})
