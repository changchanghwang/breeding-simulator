import { z } from 'zod'
import type { Scenario } from './schema'

const taxRule = z
  .object({
    basis: z.enum(['income', 'turnover', 'payroll']).default('income'),
    id: z.string().trim().min(1).max(80),
    name: z.string().trim().min(1).max(100),
    country: z.string().trim().min(1).max(100),
    legalForm: z.string().trim().min(1).max(100),
    effectiveFrom: z.iso.date(),
    rate: z.number().min(0).max(100),
    source: z.string().trim().max(600),
    estimated: z.boolean(),
  })
  .refine((rule) => rule.estimated || rule.source.length > 0, '확인한 세율에는 출처를 입력해 주세요.')

export const TaxScheduleSchema = z
  .array(taxRule)
  .max(80)
  .superRefine((rules, ctx) => {
    const dates = new Set<string>(),
      ids = new Set<string>()
    rules.forEach((rule, index) => {
      const key = JSON.stringify([rule.country, rule.legalForm, rule.basis, rule.effectiveFrom])
      if (dates.has(key) || ids.has(rule.id))
        ctx.addIssue({
          code: 'custom',
          path: [index],
          message: '같은 국가·법인 형태·세목·시행일에는 하나의 세율만 등록할 수 있습니다.',
        })
      dates.add(key)
      ids.add(rule.id)
    })
  })

export class CorporateTax {
  static accrue(
    scenario: Scenario,
    taxBase: number,
    start: string,
    end: string,
    basis: Scenario['taxRules'][number]['basis'] = 'income',
  ) {
    if (taxBase <= 0 || start >= end) return []
    const applicable = scenario.taxRules
      .filter(
        (rule) =>
          rule.basis === basis &&
          rule.country === scenario.country &&
          rule.legalForm === scenario.legalForm &&
          rule.effectiveFrom < end,
      )
      .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
    const active = applicable.filter((rule) => rule.effectiveFrom <= start).at(-1)
    const pieces = [
      {
        from: start,
        id: active?.id ?? 'tax-office',
        name: active?.name ?? '기본 세율',
        rate: active?.rate ?? (basis === 'income' ? scenario.taxRate : 0),
      },
      ...applicable
        .filter((rule) => rule.effectiveFrom > start)
        .map((rule) => ({ from: rule.effectiveFrom, id: rule.id, name: rule.name, rate: rule.rate })),
    ]
    // Without daily profit data, allocate this period's taxable profit by calendar days.
    // Round cumulative liability to avoid rounding the total differently on either side of a rate change.
    let accumulated = 0,
      posted = 0
    return pieces.map((piece, index) => {
      const until = pieces[index + 1]?.from ?? end
      const fraction =
        (Date.parse(until) - Date.parse(piece.from)) / (Date.parse(end) - Date.parse(start))
      accumulated += (taxBase * fraction * piece.rate) / 100
      const amount = Math.round(accumulated) - posted
      posted += amount
      return { ...piece, amount }
    })
  }
}
