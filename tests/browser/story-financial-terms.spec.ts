import { expect, test } from '@playwright/test'

test('두 대표의 약정, 실제 대출 귀속과 지원금 수령 계좌를 저장하고 다음 사업자에게 이어 준다', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-14T03:00:00Z'))
  await page.goto('/')
  await page.getByRole('button', { name: '새 시나리오', exact: true }).click()
  const studio = page.getByRole('dialog')
  await studio.getByRole('button', { name: /자유 입력/ }).click()
  const story =
    '회사명은 하늘농장, 대표자는 김가람 이여름. 총 2명으로 두 개의 개인사업자로 되어있는 브랜드이며 서로 독립 경영합니다. 자본금은 1억 3천만원이었고 그 중 7천만원은 소모함. 땅 약 1600평 (2억 6천만원에 구입). 현재 10억정도의 부채가 있습니다. 10억 대출은 농신보 대출로 5년거치 20년 균등상환, 1.5% 고정 금리입니다. 내년 2월부터 육성지원자금으로 3년동안 첫 1년은 110씩, 2년차엔 105, 3년차엔 85씩 지급합니다. 솔빛시에서 3년이 지나면 2년동안 매월 100씩 추가로 지원합니다. 이여름 김가람 둘다 각각 받습니다.'
  await studio
    .getByLabel('배경 텍스트 파일 불러오기')
    .setInputFiles({ name: '농장.txt', mimeType: 'text/plain', buffer: Buffer.from(story) })
  await expect(studio.getByLabel('나와 회사의 배경', { exact: true })).toHaveValue(story)
  await studio.getByRole('button', { name: '시나리오 검토', exact: true }).click()
  const terms = studio.getByRole('region', { name: '대출 약정' })
  const grants = studio.getByRole('region', { name: '지원금 지급 일정' })
  await expect(terms.getByLabel('금리 유형')).toHaveValue('fixed')
  await expect(terms.getByLabel('대출 금리')).toHaveValue('1.5')
  await expect(terms.getByLabel('거치기간')).toHaveValue('60')
  await expect(
    terms.getByLabel('상환기간', { exact: false }).filter({ visible: true }).first(),
  ).toBeVisible()
  await expect(terms.getByLabel('상환기간 산정')).toHaveValue('afterGrace')
  await expect(terms.getByRole('spinbutton', { name: /상환기간/ })).toHaveValue('240')
  await expect(grants.locator('details')).toHaveCount(4)
  await expect(grants).toContainText('1,100,000')
  await expect(grants).toContainText('2030-02-01')
  const scope = studio.getByRole('region', { name: '독립 사업자 설정' })
  await scope.getByLabel('경영할 대표자').selectOption('김가람')
  await scope.getByRole('button', { name: '자본금과 남은 현금을 균등 배분' }).click()
  await scope.getByRole('combobox', { name: /사업자 대출 잔액 배분/ }).selectOption('owner:김가람')
  await scope.getByRole('combobox', { name: /토지 금액 배분/ }).selectOption('off')
  await expect(scope.getByRole('textbox', { name: '사업자 가용현금', exact: true })).toHaveValue(
    '30,000,000',
  )
  await expect(scope.getByRole('textbox', { name: '사업자 대출 잔액', exact: true })).toHaveValue(
    '1,000,000,000',
  )
  await studio.getByRole('button', { name: '시뮬레이션 시작' }).click()
  await expect(studio).toContainText('원금균등과 원리금균등')
  await terms.getByLabel('대출 상환 방식').selectOption('annuity')
  await grants.getByLabel('전체 구간 수령 계좌').selectOption('business')
  await studio.getByRole('button', { name: '시뮬레이션 시작' }).click()
  await expect(studio).toHaveCount(0)
  await page.getByRole('navigation').getByRole('button', { name: '재무 및 회계' }).click()
  await page.getByRole('button', { name: '대출·지원금' }).click()
  await expect(page.getByRole('row').filter({ hasText: '농신보 대출' })).toContainText('원리금균등')
  await expect(page.getByRole('row').filter({ hasText: '농신보 대출' })).toContainText(
    '1,000,000,000',
  )
  await page.getByRole('button', { name: '새 시나리오', exact: true }).click()
  await studio.getByRole('button', { name: /자유 입력/ }).click()
  await studio.getByRole('button', { name: /기존 배경 가져오기/ }).click()
  await studio.getByRole('button', { name: '시나리오 검토', exact: true }).click()
  await scope.getByLabel('경영할 대표자').selectOption('이여름')
  await expect(terms.getByLabel('대출 상환 방식')).toHaveValue('annuity')
  await expect(grants.getByLabel('전체 구간 수령 계좌')).toHaveValue('business')
  await expect(scope.getByRole('textbox', { name: '사업자 가용현금', exact: true })).toHaveValue(
    '30,000,000',
  )
  await expect(scope.getByRole('textbox', { name: '사업자 대출 잔액', exact: true })).toHaveValue(
    '0',
  )
  await studio.getByRole('button', { name: '시뮬레이션 시작' }).click()
  await expect(studio).toHaveCount(0)
  await page.getByRole('button', { name: '다음 턴', exact: true }).click()
  await expect(page.locator('.turn-badge')).toContainText('TURN 01')
  await expect(page.locator('.world-details')).toContainText('이여름 사업장')
  const funding = page.getByRole('button', { name: /다음 턴 사업 지원금/ })
  await expect(funding).toContainText('1,100,000')
  await funding.click()
  await expect(page.getByRole('button', { name: '대출·지원금', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByRole('navigation').getByRole('button', { name: '경영 대시보드' }).click()
  await page.getByRole('button', { name: '다음 턴', exact: true }).click()
  await expect(page.locator('.turn-badge')).toContainText('TURN 02')
  await page.reload()
  await page.getByRole('navigation').getByRole('button', { name: '재무 및 회계' }).click()
  await page.getByRole('button', { name: '대출·지원금' }).click()
  const receipts = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: '지원금 수령 내역', exact: true }) })
    .last()
  await expect(receipts.getByRole('row').filter({ hasText: '2027-02-01' })).toContainText('이여름')
  await expect(receipts).toContainText('1,100,000')
  await expect(receipts).not.toContainText('김가람')
  await expect(page.getByText('농신보 대출', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: '거래 원장', exact: true }).click()
  await expect(page.getByRole('row').filter({ hasText: '사업 지원금 수령' })).toContainText(
    '1,100,000',
  )
})

test('합산 대출에서 한 사업자의 부담액을 입력하면 나머지 금액과 각 사업 계좌의 지급 약정을 이어받는다', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-14T03:00:00Z'))
  await page.goto('/')
  await page.getByRole('button', { name: '새 시나리오', exact: true }).click()
  const studio = page.getByRole('dialog')
  const scope = studio.getByRole('region', { name: '독립 사업자 설정' })
  const shares = studio.getByRole('region', { name: '사업자별 대출 배분 내역' })
  const share = scope.getByRole('textbox', { name: '사업자 대출 잔액', exact: true })
  const review = studio.getByRole('button', { name: '시나리오 검토', exact: true })
  const start = studio.getByRole('button', { name: '시뮬레이션 시작' })
  await studio.getByRole('button', { name: /자유 입력/ }).click()
  await studio
    .getByLabel('나와 회사의 배경', { exact: true })
    .fill(
      '회사명은 맑은들, 대표자는 이단비 오가람. 두 개의 개인사업자가 독립 경영합니다. 농신보 대출 잔액은 두 사업자 합계 10억 원입니다. 내년 2월부터 육성지원금은 3년동안 첫 1년은 110씩, 2년차엔 105, 3년차엔 85씩 지급합니다. 솔빛시에서 3년이 지나면 2년동안 100씩 또 줍니다. 두 지원금은 두 사업자가 매월 각각 각자의 사업자 계좌로 받습니다.',
    )
  await review.click()
  await scope.getByLabel('경영할 대표자').selectOption('이단비')
  await expect(shares).toContainText('약정 합계1,000,000,000')
  await expect(share).toHaveValue('')
  await expect(
    scope.getByRole('combobox', { name: /사업자 대출 잔액 배분/ }).locator('option[value="each"]'),
  ).toHaveCount(0)
  await share.fill('1000000001')
  await expect(share).toHaveAttribute('aria-invalid', 'true')
  await share.fill('300000001')
  await expect(shares).toContainText('오가람699,999,999')
  await scope.getByLabel('경영할 대표자').selectOption('오가람')
  await expect(share).toHaveValue('699,999,999')
  await share.fill('')
  await expect(shares).toContainText('이단비배분 전')
  await share.fill('699999999')
  await expect(shares).toContainText('이단비300,000,001')
  const grants = studio.getByRole('region', { name: '지원금 지급 일정' })
  await expect(grants.locator('details')).toHaveCount(4)
  await expect(grants.getByLabel('전체 구간 수령 계좌')).toHaveValue('business')
  await scope.getByRole('textbox', { name: '사업자 가용현금', exact: true }).fill('50000000')
  await scope.getByRole('textbox', { name: '사업자 자본금', exact: true }).fill('50000000')
  await scope.getByRole('textbox', { name: '장부에 반영할 토지 금액', exact: true }).fill('0')
  await start.click()
  await expect(studio).toHaveCount(0)
  await page.getByRole('button', { name: '새 시나리오', exact: true }).click()
  await studio.getByRole('button', { name: /자유 입력/ }).click()
  await studio.getByRole('button', { name: /기존 배경 가져오기/ }).click()
  await review.click()
  await scope.getByLabel('경영할 대표자').selectOption('이단비')
  await expect(share).toHaveValue('300,000,001')
  await expect(share).toHaveJSProperty('readOnly', true)
  await expect(grants.getByLabel('전체 구간 수령 계좌')).toHaveValue('business')
})

test('지급 구간 추가 후 금액을 연속 입력하고 접힌 오류 위치로 돌아온다', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '새 시나리오', exact: true }).click()
  const studio = page.getByRole('dialog')
  await studio.getByRole('button', { name: /자유 입력/ }).click()
  await studio
    .getByLabel('나와 회사의 배경')
    .fill('회사명은 새봄, 대표자는 윤봄입니다. 자본금 3억원으로 소프트웨어 회사를 운영합니다.')
  await studio.getByRole('button', { name: '시나리오 검토', exact: true }).click()
  await studio
    .getByRole('group', { name: '검토 항목 바로가기' })
    .getByRole('button', { name: '재무 조건', exact: true })
    .click()
  const finance = studio.locator('#studio-group-4')
  await finance.getByRole('button', { name: '지급 구간 추가' }).click()
  const amount = finance.getByLabel('월 지급액 1구간', { exact: true })
  await amount.fill('')
  await amount.pressSequentially('1234567')
  await expect(amount).toHaveValue('1,234,567')
  await expect(amount).toBeFocused()
  await amount.fill('0')
  await finance.locator('.studio-schedule > summary').click()
  await finance.locator(':scope > summary').click()
  await studio.getByRole('button', { name: '시뮬레이션 시작', exact: true }).click()
  await expect(amount).toBeFocused()
  await expect(amount).toBeInViewport()
  await amount.fill('1200000')
  await expect(amount).toHaveValue('1,200,000')
})
