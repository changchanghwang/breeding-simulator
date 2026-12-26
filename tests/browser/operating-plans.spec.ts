import { expect, test } from '@playwright/test'

test('예정 입식은 사업부에서 해당 안건을 열고 실제 수량을 확인한 뒤에만 반영된다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.getByRole('button', { name: '다음 턴', exact: true })).toBeEnabled()
  await page.evaluate(async () => {
    const domain = '/src/domain/index.ts', storage = '/src/storage/index.ts'
    const { GameEngine, ScenarioSchema } = await import(domain) as typeof import('../../src/domain')
    const { GameSaves } = await import(storage) as typeof import('../../src/storage')
    const initial = GameEngine.create(ScenarioSchema.parse({
      companyName:'입식 일정 회사', industry:'앵무새 브리딩', startDate:'2026-02-01', monthlyRevenue:0, employees:0,
      operatingPlans:[
        {id:'cohort',kind:'intake',title:'왕관 앵무 입식',detail:'3월 중 입식 계획',month:3,period:'3월',quantity:38,unit:'마리'},
        {id:'building',kind:'facility',title:'사육동 1동',detail:'21번지 사육동',parcel:'21번지',quantity:1,unit:'동'},
      ], industrySettings:{'사육시설 상태':'건설 중','개체 수':0},
    }),4)
    const save = await GameSaves.create([initial,GameEngine.advance(initial)],'입식 일정 회사')
    localStorage.setItem('strata.last',save.id)
  })
  await page.reload()
  await page.getByRole('button',{name:'메뉴 열기'}).click()
  await page.getByRole('navigation').getByRole('button',{name:'시설 및 자산'}).click()
  await expect(page.getByRole('heading',{name:'시설 계획과 확인 현황'})).toBeVisible()
  await expect(page.getByRole('row').filter({hasText:'21번지'})).toContainText('1동')
  await page.getByRole('button',{name:'메뉴 열기'}).click()
  await page.getByRole('navigation').getByRole('button',{name:'사업부',exact:true}).click()
  await page.getByRole('button',{name:'왕관 앵무 입식 안건 열기'}).click()
  const agenda = page.locator('.agenda').filter({has:page.getByRole('heading',{name:'왕관 앵무 입식'})})
  await expect(agenda).toBeFocused()
  await agenda.getByRole('button',{name:/실제 입식 수량 확인/}).click()
  const count = agenda.getByRole('spinbutton',{name:'실제 확인 수량 (마리)'})
  await count.fill('')
  const submit = page.getByRole('button',{name:'선택한 1건 일괄 결재'})
  await expect(submit).toBeDisabled()
  await count.fill('32')
  await submit.click()
  await expect(agenda).toHaveCount(0)
  await page.getByRole('button',{name:'메뉴 열기'}).click()
  await page.getByRole('navigation').getByRole('button',{name:'사업부',exact:true}).click()
  const result = page.getByRole('row').filter({hasText:'왕관 앵무 입식'})
  await expect(result).toContainText('38마리')
  await expect(result).toContainText('32마리')
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390)
})
