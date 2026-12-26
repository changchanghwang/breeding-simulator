import { expect, test } from '@playwright/test'

const layoutWidths = [1440, 390] as const

layoutWidths.forEach((width) => {
  test(`${width}px 경영 조치에서 오류가 생겨도 입력창과 버튼이 행 기준선에 맞는다`, async ({ page }) => {
    const height = width === 390 ? 44 : 40
    await page.setViewportSize({ width, height: 940 })
    await page.goto('/')
    if (width === 390) await page.getByRole('button', { name: '메뉴 열기' }).click()
    await page.getByRole('navigation').getByRole('button', { name: '재무 및 회계' }).click()
    await page.getByRole('button', { name: '대출 신청 제안' }).click()
    await page.evaluate(() => document.fonts.ready)
    const form = page.locator('.action-form')
    await form.getByLabel(/금액/).fill('1.5')
    await expect(form.getByRole('status')).toBeVisible()
    const controls = await form.locator('select, input, button').evaluateAll((elements) =>
      elements.map((element) => {
        const { top, bottom, height } = element.getBoundingClientRect()
        return { top, bottom, height }
      }),
    )
    expect(controls).toHaveLength(6)
    controls.forEach((box) => expect(box.height).toBe(height))
    const [type, title, amount, duration, cancel, submit] = controls
    expect(type.top).toBe(title.top)
    expect(amount.top).toBe(duration.top)
    expect(cancel.top).toBe(submit.top)
    const notice = await form.getByRole('status').boundingBox()
    expect(notice!.y).toBeGreaterThanOrEqual(amount.bottom)
    if (width === 390) {
      expect(amount.top).toBeGreaterThanOrEqual(type.bottom)
      expect(submit.top).toBeGreaterThanOrEqual(notice!.y + notice!.height)
    } else {
      expect(type.top).toBe(amount.top)
      expect(amount.top).toBe(submit.top)
    }

    if (width === 390) await page.getByRole('button', { name: '메뉴 열기' }).click()
    await page.getByRole('navigation').getByRole('button', { name: /의사결정/ }).click()
    const directive = await page.getByLabel('자유 입력 경영 지시').boundingBox()
    const interpret = await page.getByRole('button', { name: '지시 해석' }).boundingBox()
    expect(directive!.height).toBe(height)
    expect(interpret!.height).toBe(height)
    expect(directive!.y).toBe(interpret!.y)

    if (width === 390) await page.getByRole('button', { name: '메뉴 열기' }).click()
    await page.getByRole('navigation').getByRole('button', { name: '기업 역사' }).click()
    const search = page.getByRole('textbox', { name: '이력 검색' })
    await expect(search).toBeVisible()
    expect(await search.evaluate((input) => input.closest('label')!.getBoundingClientRect().height)).toBe(height)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  })
})
