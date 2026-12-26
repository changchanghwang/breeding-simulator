import { expect, test } from '@playwright/test'

test('320px에서도 상단 상태와 턴 버튼이 온전히 보이고 메뉴를 키보드로 닫고 돌아온다', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 760 })
  await page.goto('/')
  const opener = page.getByRole('button', { name: '메뉴 열기' })
  const options = page.getByRole('button', { name: '턴 진행 옵션' })
  await expect(options).toBeEnabled()
  expect(
    await page.locator('.save-state').evaluate((element) => {
      const text = document.createRange()
      text.selectNodeContents(element.lastChild!)
      const box = element.getBoundingClientRect()
      const header = element.closest('header')!.getBoundingClientRect()
      return (
        text.getClientRects().length === 1 && box.top >= header.top && box.bottom <= header.bottom
      )
    }),
  ).toBe(true)
  expect(
    await options.evaluate((button) => {
      const r = button.getBoundingClientRect()
      const adjacent = button.previousElementSibling!.getBoundingClientRect()
      return (
        r.height === adjacent.height &&
        [r.top + 2, r.bottom - 2].every((y) =>
          button.contains(document.elementFromPoint(r.left + r.width / 2, y)),
        )
      )
    }),
  ).toBe(true)
  await options.click()
  await expect(page.getByRole('button', { name: '자동 진행', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(options).toBeFocused()
  await opener.click()
  const drawer = page.getByRole('dialog', { name: '주메뉴' })
  const brand = drawer.getByRole('button', { name: 'STRATA 대시보드' })
  const newScenario = drawer.getByRole('button', { name: '새 시나리오', exact: true })
  await brand.focus()
  await page.keyboard.press('Shift+Tab')
  await expect(newScenario).toBeFocused()
  await newScenario.press('Enter')
  await expect(page.locator('.studio-dialog[open]')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(opener).toBeFocused()
  await opener.click()
  await drawer.getByRole('button', { name: '기업 역사' }).click()
  await expect(
    page.getByRole('heading', { name: '기업 역사', exact: true, level: 1 }),
  ).toBeFocused()
  await page.evaluate(() => scrollTo(0, document.scrollingElement!.scrollHeight))
  await expect(opener).toBeInViewport()
  await opener.click()
  await drawer.getByRole('button', { name: '메뉴 닫기' }).click()
  await expect(opener).toBeFocused()
})

test('차트의 글자와 터치 영역이 화면 폭을 따라가고 예시 세계에서 새 게임을 열 수 있다', async ({
  page,
}) => {
  await page.goto('/')
  for (const width of [1440, 820, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    const svg = page.locator('.chart-wrap > svg')
    await expect
      .poll(() =>
        svg.evaluate((chart) => {
          const svg = chart as SVGSVGElement
          return Math.abs(svg.getBoundingClientRect().width - svg.viewBox.baseVal.width)
        }),
      )
      .toBeLessThan(1)
    expect(
      await svg
        .locator('text')
        .first()
        .evaluate((label) => label.getBoundingClientRect().height),
    ).toBeGreaterThan(10)
    if (width >= 820) {
      expect(
        await page.locator('.brand span').evaluate((element) => {
          const range = document.createRange()
          range.selectNodeContents(element)
          return range.getClientRects().length
        }),
      ).toBe(1)
    }
  }
  const point = page.locator('.chart-wrap rect[tabindex]').last()
  await point.click()
  await expect(page.locator('.chart-tooltip')).toContainText('원')
  await page.keyboard.press('Escape')
  await expect(page.locator('.chart-tooltip')).toHaveCount(0)
  await page.getByRole('button', { name: '내 시나리오 만들기' }).click()
  await expect(page.getByRole('textbox', { name: '기업명', exact: true })).toBeVisible()
})

test('접은 사이드바에서도 지표와 보고서가 해당 장부와 안건을 바로 연다', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 740 })
  await page.goto('/')
  const nav = page.getByRole('navigation')
  const home = nav.getByRole('button', { name: '경영 대시보드' })
  const width = (await page.locator('.main-inner').boundingBox())!.width
  await page.getByRole('button', { name: '사이드바 접기' }).click()
  expect((await page.locator('.main-inner').boundingBox())!.width).toBeGreaterThan(width)
  await page.locator('.kpi').filter({ hasText: '월간 매출' }).click()
  await expect(page.getByRole('button', { name: '손익계산서', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await home.click()
  await page.locator('.kpi').filter({ hasText: '가용현금' }).click()
  await expect(page.getByRole('button', { name: '재무상태표', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await nav.getByRole('button', { name: '경영보고서' }).click()
  await page.getByRole('button', { name: '이전 결산' }).click()
  await expect(page.locator('.report-period')).toContainText('TURN 7')
  await page.getByRole('button', { name: '다음 결산' }).click()
  const review = page.getByRole('button', { name: /안건 검토$/ }).first()
  const title = (await review.getAttribute('aria-label'))!.replace(/ 안건 검토$/, '')
  await review.click()
  await expect(page.locator('.agenda:focus')).toContainText(title)
  await page.getByRole('button', { name: '사이드바 펼치기' }).click()
  await expect(nav.getByRole('button', { name: /의사결정/ })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await expect(page.getByRole('button', { name: '다음 턴', exact: true })).toBeInViewport()
  expect((await page.locator('.main-inner').boundingBox())!.width).toBe(width)
})
