import { expect, test } from '@playwright/test'

test('백업 오류와 완료 안내를 저장 창에서 확인하고 분기 대상과 이름을 검토한다', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: '저장된 세계', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('백업 파일').setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{}'),
  })
  await expect(dialog.getByRole('alert')).toContainText('백업')
  await expect(dialog.getByRole('button', { name: '백업 가져오기' })).toBeEnabled()
  await dialog.getByRole('button', { name: '닫기' }).click()

  await page.getByRole('button', { name: '메뉴 열기' }).click()
  await page.getByRole('navigation').getByRole('button', { name: '기업 역사' }).click()
  await page.locator('main details summary').first().click()
  await page.getByRole('button', { name: '이 시점 조회', exact: true }).first().click()
  await dialog.getByRole('button', { name: '원장', exact: true }).click()
  await dialog.locator('.dialog-content').evaluate((body) => {
    body.scrollTop = body.scrollHeight
  })
  const viewport = await dialog.boundingBox()
  const close = await dialog.getByRole('button', { name: '닫기' }).boundingBox()
  const branch = dialog.getByRole('button', { name: '이 시점에서 분기' })
  const action = await branch.boundingBox()
  expect(close!.y).toBeGreaterThanOrEqual(viewport!.y)
  expect(action!.y + action!.height).toBeLessThanOrEqual(viewport!.y + viewport!.height)
  await branch.click()
  await dialog.getByLabel('새 세계 이름').fill('분기 검수')
  await dialog.getByRole('button', { name: '분기 생성', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: '저장된 세계', exact: true }).click()
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: '분기 검수 백업 내보내기' }).click()
  expect((await download).suggestedFilename().normalize('NFC')).toContain('분기 검수')
  await expect(dialog.getByRole('status')).toContainText('분기 검수')
  const split = dialog.getByRole('button', { name: '분기 검수 분기', exact: true })
  await split.click()
  await expect(dialog.getByText('분기 검수', { exact: true })).toBeVisible()
  await dialog.getByLabel('새 세계 이름').fill('  ')
  await expect(dialog.getByRole('button', { name: '분기 생성' })).toBeDisabled()
  await dialog.getByRole('button', { name: '목록으로' }).click()
  await expect(split).toBeFocused()
})

test('선택한 안건은 긴 목록 끝에서도 결재하고 빈 정책 목록에서 지시로 돌아간다', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 720 })
  await page.goto('/')
  await page.getByRole('button', { name: '메뉴 열기' }).click()
  await page
    .getByRole('navigation')
    .getByRole('button', { name: /^의사결정/ })
    .click()
  await page.getByRole('button', { name: '지속 정책', exact: true }).click()
  await page.getByRole('button', { name: '정책 지시 작성' }).click()
  await expect(page.getByLabel('자유 입력 경영 지시')).toBeFocused()
  const last = page.locator('.agenda').last()
  await last.getByRole('button', { name: /현 상태 유지/ }).click()
  const approve = page.getByRole('button', { name: '선택한 1건 일괄 결재' })
  const bounds = await approve.boundingBox()
  expect(bounds!.y).toBeGreaterThanOrEqual(0)
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(720)
  await approve.click()
  await expect(page.getByRole('button', { name: '선택한 0건 일괄 결재' })).toBeDisabled()
})
