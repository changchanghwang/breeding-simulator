import { z } from 'zod'
import { GeneralLedger } from './ledger'
import type { GameState } from './schema'

const title = z.string().trim().min(1).max(180)
const money = z.number().int().min(0).max(1e15)
export const OpeningContractSchema = z
  .object({
    name: title,
    counterparty: title,
    kind: z.enum(['customer', 'supplier', 'lease']),
    start: z.iso.date(),
    end: z.iso.date(),
    amount: money.positive(),
    remaining: money.positive(),
    advance: money.default(0),
    leaseAsset: money.default(0),
  })
  .strict()
  .superRefine((terms, context) => {
    if (terms.end <= terms.start)
      context.addIssue({
        code: 'custom',
        path: ['end'],
        message: '계약 만기는 개시일보다 뒤여야 합니다.',
      })
    if (terms.remaining > terms.amount)
      context.addIssue({
        code: 'custom',
        path: ['remaining'],
        message: '남은 계약액이 원계약액을 초과합니다.',
      })
    if (terms.advance > terms.remaining || (terms.kind !== 'customer' && terms.advance > 0))
      context.addIssue({
        code: 'custom',
        path: ['advance'],
        message: '미이행 선수금은 고객 계약의 남은 계약액 이내여야 합니다.',
      })
    if (terms.kind !== 'lease' && terms.leaseAsset > 0)
      context.addIssue({
        code: 'custom',
        path: ['leaseAsset'],
        message: '사용권자산은 리스 계약에만 등록할 수 있습니다.',
      })
  })
export type OpeningContract = z.infer<typeof OpeningContractSchema>

export class OpeningContracts {
  static register(state: GameState) {
    const journal = new GeneralLedger(state, 0, state.date)
    state.scenario.openingContracts.forEach((terms, index) => {
      if (terms.start > state.date || terms.end <= state.date)
        throw new Error(terms.name + ' 계약 기간에 시뮬레이션 시작일이 포함되어야 합니다.')
      const id = 'opening-term-' + (index + 1)
      const start = Date.parse(terms.start),
        end = Date.parse(terms.end),
        opening = Date.parse(state.date)
      const averageMonth = (86400000 * 365.2425) / 12
      state.contracts.push({
        id,
        kind: terms.kind,
        name: terms.name,
        counterparty: terms.counterparty,
        start: terms.start,
        end: terms.end,
        amount: terms.amount,
        remaining: terms.remaining,
        status: 'active',
        rate: 0,
        grace: 0,
        method: 'equalPrincipal',
        interval: 1,
        months: (end - start) / averageMonth,
        elapsed: (opening - start) / averageMonth,
        lastPaid: 0,
        schedule: { date: state.date, amount: terms.remaining },
      })
      // These are balances carried into the game. Any advance already received is part of opening cash.
      journal.post(
        '기초 고객 미이행 선수금',
        'openingEarnings',
        'deferredRevenue',
        terms.advance,
        id,
        'opening',
      )
      if (terms.kind === 'lease') {
        journal.post(
          '기초 리스 사용권자산',
          'equipment',
          'openingEarnings',
          terms.leaseAsset,
          id,
          'opening',
        )
        journal.post('기초 리스 원금 잔액', 'openingEarnings', 'leases', terms.remaining, id, 'opening')
      }
    })
  }

  static due(contract: GameState['contracts'][number], date: string) {
    const schedule = contract.schedule
    if (!schedule) return undefined
    if (date >= contract.end) return contract.remaining
    const duration = Date.parse(contract.end) - Date.parse(schedule.date)
    const elapsed = Math.max(0, Date.parse(date) - Date.parse(schedule.date))
    const cumulative = Math.round((schedule.amount * elapsed) / duration)
    const honored = schedule.amount - contract.remaining
    return Math.max(0, Math.min(contract.remaining, cumulative - honored))
  }
}
