import { expect, test } from '@playwright/test'

test.use({ reducedMotion: 'reduce' })

const viewports = [
  { name: '데스크톱', width: 1440, height: 940, columns: 2, controlHeight: 40 },
  { name: '모바일', width: 390, height: 844, columns: 1, controlHeight: 44 },
]

viewports.forEach(({ name, width, height, columns, controlHeight }) => {
  test(name + ' 시나리오에서 한 줄 입력창의 높이와 행 정렬을 유지한다', async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    if (columns === 1) await page.getByRole('button', { name: '메뉴 열기' }).click()
    await page.getByRole('button', { name: '새 시나리오', exact: true }).click()
    const dialog = page.getByRole('dialog')
    const industry = dialog.getByRole('combobox', { name: '산업', exact: true })

    await ['빠른 시작', '직접 입력', '세계와 경제'].reduce(async (previousStage, stage) => {
      await previousStage
      await test.step(stage, async () => {
        if (stage === '직접 입력') {
          await industry.selectOption({ label: '기타 · 직접 입력' })
          await expect(dialog.getByRole('textbox', { name: '산업 직접 입력' })).toBeVisible()
        }
        if (stage === '세계와 경제') {
          await industry.selectOption('제조업')
          await dialog.getByRole('button', { name: /상세 설정/ }).click()
          const next = dialog.getByRole('button', { name: '다음 단계', exact: true })
          await next.click()
          await next.click()
          await expect(dialog.getByRole('spinbutton', { name: /연간 물가상승률/ })).toBeVisible()
        } else {
          await expect(dialog.getByRole('textbox', { name: '가용현금', exact: true })).toBeVisible()
        }
        await page.evaluate(() => document.fonts.ready.then(() => undefined))
        const grid = dialog.locator('.studio-form').filter({
          has: page.getByLabel(stage === '세계와 경제' ? '경제 상황' : '산업', { exact: true }),
        })
        const fields = await grid.locator(':scope > .studio-field').evaluateAll((nodes) =>
          nodes.map((field) => ({
            label: field.querySelector('label, span')?.textContent?.trim(),
            controls: Array.from(field.querySelectorAll('input, select')).map((control) => {
              const { left, right, top, bottom, height } = control.getBoundingClientRect()
              return { left, right, top, bottom, height }
            }),
          })),
        )
        expect(fields.length).toBeGreaterThan(2)
        const reference = fields[0].controls[0]
        expect.soft(Math.abs(reference.height - controlHeight), '기준 입력창 높이').toBeLessThan(0.5)
        fields.forEach(({ controls, label }, index) => {
          const primary = controls[0]
          controls.forEach((control) => {
            expect.soft(Math.abs(control.height - reference.height), label + ' 높이').toBeLessThan(0.5)
          })
          if (columns === 2 && index % 2 === 1) {
            const left = fields[index - 1].controls[0]
            expect.soft(primary.left, label + ' 열 위치').toBeGreaterThan(left.right)
            expect.soft(Math.abs(primary.top - left.top), label + ' 상단').toBeLessThan(0.5)
            expect.soft(Math.abs(primary.bottom - left.bottom), label + ' 하단').toBeLessThan(0.5)
          }
          if (columns === 1) {
            expect.soft(Math.abs(primary.left - reference.left), label + ' 왼쪽').toBeLessThan(0.5)
            expect.soft(Math.abs(primary.right - reference.right), label + ' 오른쪽').toBeLessThan(0.5)
            if (index > 0) {
              const previous = fields[index - 1].controls.at(-1)!
              expect.soft(primary.top, label + ' 이전 행과의 간격').toBeGreaterThan(previous.bottom)
            }
          }
          if (controls.length > 1) {
            const custom = controls[1]
            expect.soft(custom.top, label + ' 직접 입력 간격').toBeGreaterThan(primary.bottom)
            expect.soft(Math.abs(custom.left - primary.left), label + ' 직접 입력 왼쪽').toBeLessThan(0.5)
            expect.soft(Math.abs(custom.right - primary.right), label + ' 직접 입력 오른쪽').toBeLessThan(0.5)
          }
        })
      })
    }, Promise.resolve())

    const next = dialog.getByRole('button', { name: '다음 단계', exact: true })
    await next.click()
    await next.click()
    await next.click()
    const staff = dialog.locator('.studio-inline.staff')
    const role = staff.getByRole('combobox', { name: '직책', exact: true })
    const salary = staff.getByLabel('연봉', { exact: true })
    const controls = [
      staff.getByLabel('이름', { exact: true }), role, salary,
      staff.getByRole('button', { name: '직원 추가' }),
    ]
    const sameRowPairs: [number, number][] = []
    await ['기본 직원 등록', '직책 직접 입력', '연봉 오류'].reduce(async (previousStage, stage) => {
      await previousStage
      await test.step(stage, async () => {
        if (stage === '직책 직접 입력') {
          await role.selectOption({ label: '기타 · 직접 입력' })
          await expect(staff.getByLabel('직책 직접 입력')).toBeVisible()
        }
        if (stage === '연봉 오류') {
          await salary.fill('1.5')
          await expect(salary).toHaveAttribute('aria-invalid', 'true')
        }
        const boxes = await Promise.all(controls.map((locator) => locator.evaluate((el) => {
          const { top, bottom, height } = el.getBoundingClientRect()
          const rowTop = el.closest('.staff')!.getBoundingClientRect().top
          return { top: top - rowTop, bottom: bottom - rowTop, height }
        })))
        boxes.forEach((box, index) => {
          expect.soft(Math.abs(box.height - controlHeight), '직원 행 입력·버튼 높이').toBeLessThan(0.5)
          if (stage === '기본 직원 등록') {
            boxes.slice(0, index).forEach((previous, previousIndex) => {
              if (columns === 2 || Math.abs(previous.top - box.top) < controlHeight / 2) {
                sameRowPairs.push([previousIndex, index])
              }
            })
          }
        })
        sameRowPairs.forEach(([first, second]) => {
          expect.soft(Math.abs(boxes[first].top - boxes[second].top), '직원 행 상단').toBeLessThan(0.5)
          expect.soft(Math.abs(boxes[first].bottom - boxes[second].bottom), '직원 행 하단').toBeLessThan(0.5)
        })
        if (stage !== '기본 직원 등록') {
          const extra = staff.getByLabel('직책 직접 입력')
          const top = await extra.evaluate((el) => el.getBoundingClientRect().top - el.closest('.staff')!.getBoundingClientRect().top)
          expect(top).toBeGreaterThan(boxes[1].bottom)
        }
        if (stage === '연봉 오류') {
          const notice = staff.getByRole('status')
          await expect(notice).toBeVisible()
          const top = await notice.evaluate((el) => el.getBoundingClientRect().top - el.closest('.staff')!.getBoundingClientRect().top)
          expect(top).toBeGreaterThan(boxes[2].bottom)
        }
      })
    }, Promise.resolve())
  })
})
