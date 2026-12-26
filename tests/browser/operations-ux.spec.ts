import { expect, test } from '@playwright/test'

test('320px에서 재무 자료 6종과 거래 날짜·금액을 온전히 읽을 수 있다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 745 })
  await page.goto('/')
  await page.getByRole('button', { name: '메뉴 열기' }).click()
  await page.getByRole('navigation').getByRole('button', { name: '재무 및 회계' }).click()

  const tabs = page.getByRole('group', { name: '재무 자료' })
  const tabButtons = tabs.getByRole('button')
  await expect(tabButtons).toHaveText(['재무상태표', '손익계산서', '현금흐름표', '거래 원장', '주주 명부', '대출·지원금'])
  const tabLayout = await tabs.evaluate((group) => {
    const region = group.getBoundingClientRect()
    return [...group.querySelectorAll('button')].map((tab) => {
      const bounds = tab.getBoundingClientRect()
      return bounds.left >= region.left - 1 && bounds.right <= region.right + 1 && bounds.height >= 44
    })
  })
  expect(tabLayout.every(Boolean)).toBe(true)
  await tabs.getByRole('button', { name: '거래 원장' }).click()
  await page.getByLabel('원장 검색').fill(' 세무 당국 ')
  const posted = page.locator('tbody tr').first()
  await expect(posted).toContainText('세무 당국')
  await expect(posted.locator('.mobile-column-title:visible')).toHaveCount(6)
  const lines = await posted.locator('td').evaluateAll((cells) =>
    [cells[0], cells[4]].map((cell) => {
      const value = [...cell.childNodes].find((node) => node.nodeType === Node.TEXT_NODE)!
      const range = document.createRange()
      range.selectNodeContents(value)
      return new Set([...range.getClientRects()].map((rect) => rect.y)).size
    }),
  )
  expect(lines).toEqual([1, 1])
  await tabs.getByRole('button', { name: '주주 명부' }).click()
  await expect(page.locator('tbody tr').first()).toContainText('100.00%')
  await tabs.getByRole('button', { name: '대출·지원금' }).click()
  await expect(page.getByRole('heading', { name: '지원금 수령 내역' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('결재 유형을 선택하고 키보드로 양식을 여닫으면 초점이 돌아온다', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('navigation').getByRole('button', { name: '재무 및 회계' }).click()
  await page.getByRole('combobox', { name: '작성할 안건 유형' }).selectOption('dividend')
  const proposal = page.getByRole('button', { name: '배당 제안' })
  await proposal.focus()
  await proposal.press('Enter')
  await expect(page.getByLabel('안건명')).toBeFocused()
  await expect(page.getByLabel('안건 유형', { exact: true })).toHaveValue('dividend')
  await page.getByRole('button', { name: '취소', exact: true }).press('Enter')
  await expect(proposal).toBeFocused()

  await page.getByRole('navigation').getByRole('button', { name: '인사 및 조직' }).click()
  const employee = page.locator('details.record').first()
  const row = employee.locator('summary')
  expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await row.press('Enter')
  await expect(employee).toHaveAttribute('open', '')
  await expect(employee.getByText('연봉', { exact: true })).toBeVisible()
  await row.press('Enter')
  await expect(employee).not.toHaveAttribute('open', '')
})

test('대시보드에서 선택한 프로젝트 기록을 열고 키보드 초점을 옮긴다', async ({ page }) => {
  await page.goto('/')
  const preview = page.locator('button.project-preview').last()
  const name = (await preview.locator('span > span').first().textContent())!
  await preview.click()
  const selected = page.locator('.project-record').filter({ has: page.locator('summary b', { hasText: name }) })
  await expect(selected).toHaveAttribute('open', '')
  await expect(selected.locator('summary')).toBeFocused()
})
